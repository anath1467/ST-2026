// Cheat sheets are made here, not inside the cheat sheet page, so leaving the page does not stop them. A job keeps
// running in the background of the app, saves each batch as it arrives (see files.ts), and the page, the set page
// and a notification all read its progress from this store.
//
// A job lives in the open tab. Closing the tab stops it, and the saved batches let "Carry on" pick up from there.
import { create } from 'zustand'
import { toast } from '../components/Toaster'
import { ApiError, cheatExtract, cheatLatex, cheatOrganize } from './api'
import { proofreadSheet } from './cheatFormat'
import { arrange, batchSlides, collectTopics, READING_VERSION, sourceKey } from './cheatsheet'
import { cheatsheets } from './accountSync'
import type { CheatsheetRecord } from './files'
import { supabase } from './supabase'

export interface JobState {
  busy: { label: string; done: number; total: number; wait?: number } | null
  error: string | null
  /** The record as it stands while the job runs and after it finishes. */
  record: CheatsheetRecord | null
}

const EMPTY: JobState = { busy: null, error: null, record: null }

export const useCheatJobs = create<{ jobs: Record<string, JobState> }>(() => ({ jobs: {} }))

function patch(setId: string, p: Partial<JobState>) {
  useCheatJobs.setState((s) => ({ jobs: { ...s.jobs, [setId]: { ...(s.jobs[setId] ?? EMPTY), ...p } } }))
}

const controllers = new Map<string, AbortController>()

export const isCheatJobRunning = (setId: string) => controllers.has(setId)
export const stopCheatJob = (setId: string) => controllers.get(setId)?.abort()

// Leaving the tab (not the page) stops a job, so say so before it happens.
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (e) => {
    if (controllers.size) {
      e.preventDefault()
      e.returnValue = ''
    }
  })
}

// ---------------------------------------------------------------- how many sheets today

const DAY_MS = 24 * 3_600_000
/** A run is good for 48 hours on the server; this stays inside that so a resume never lands just past it. */
const RUN_REUSE_MS = 47 * 3_600_000
/** When this browser started its sheets, so the warning works without a database and before the server knows. */
const STARTS_KEY = 'noodle:cheatsheet-starts'

/** Is this saved sheet still covered by the run that was claimed for it? Resuming it costs no new sheet. */
export function runIsLive(record: CheatsheetRecord | null | undefined): boolean {
  return !!record?.runId && !!record.runStartedAt && Date.now() - record.runStartedAt < RUN_REUSE_MS
}

function localStarts(now = Date.now()): number[] {
  try {
    const list = JSON.parse(localStorage.getItem(STARTS_KEY) ?? '[]') as unknown
    return Array.isArray(list) ? list.filter((t): t is number => typeof t === 'number' && now - t < DAY_MS) : []
  } catch {
    return []
  }
}

function noteStart() {
  try {
    localStorage.setItem(STARTS_KEY, JSON.stringify([...localStarts(), Date.now()]))
  } catch {
    // Not remembered in a private window. The account's own count still applies.
  }
}

/** How many new cheat sheets this person started in the last 24 hours. Never throws: a failed look-up counts as none. */
export async function sheetsToday(): Promise<number> {
  const here = localStarts().length
  if (!supabase) return here
  try {
    const { data, error } = await supabase.rpc('cheatsheets_today')
    // Another device's sheets count too. The local list covers a database that has not been updated yet.
    return Math.max(here, !error && typeof data === 'number' ? data : 0)
  } catch {
    return here
  }
}

type Claim = { ok: true; runId?: string } | { ok: false; error: string }

/** Starts a new sheet. The server hands back the run id every cheat sheet request has to carry. */
async function claimRun(): Promise<Claim> {
  if (!supabase) {
    noteStart()
    return { ok: true }
  }
  const { data, error } = await supabase.rpc('start_cheatsheet_run')
  if (error || !data) return { ok: false, error: 'Could not start your cheat sheet. Try again in a moment.' }
  const r = data as { allowed?: boolean; run_id?: string; next_at?: string }
  // A database that still has the old one-a-day rule says no, with the time the next one opens.
  if (!r.allowed) return { ok: false, error: `Cheat sheets cannot be started again just yet. The next one opens in ${timeUntil(r.next_at ? Date.parse(r.next_at) : Date.now() + DAY_MS)}.` }
  noteStart()
  return { ok: true, runId: r.run_id }
}

/** "5 hours 12 minutes", for telling someone when their next sheet opens. */
export function timeUntil(at: number): string {
  const mins = Math.max(1, Math.round((at - Date.now()) / 60_000))
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h === 0) return `${m} minute${m === 1 ? '' : 's'}`
  return m === 0 ? `${h} hour${h === 1 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'} ${m} minute${m === 1 ? '' : 's'}`
}

// ---------------------------------------------------------------- the job

/** Waits a second at a time so a countdown can show, and stops early when the job is stopped. */
async function countdown(seconds: number, signal: AbortSignal, tick: (left: number) => void) {
  for (let s = seconds; s > 0; s--) {
    tick(s)
    await new Promise((r) => setTimeout(r, 1000))
    if (signal.aborted) throw new DOMException('Stopped', 'AbortError')
  }
}

export interface CheatJobInput {
  setId: string
  title: string
  /** Every page or slide of the course, as text. */
  pages: string[]
  /** True when the pages are slides, for wording. */
  slides: boolean
  /** The most sections the AI may group topics into, for the chosen length. */
  maxSections: number
  /** Read everything again, replacing what was saved. Counts as a new sheet. */
  fresh: boolean
  saved: CheatsheetRecord | null
}

/** Starts a job in the background. Does nothing if one is already running for this set. */
export function startCheatJob(input: CheatJobInput): void {
  if (controllers.has(input.setId)) return
  const controller = new AbortController()
  controllers.set(input.setId, controller)
  void run(input, controller.signal).finally(() => controllers.delete(input.setId))
}

const viewing = (setId: string) => typeof window !== 'undefined' && window.location.pathname.includes(`/set/${setId}/cheatsheet`)

async function run(input: CheatJobInput, signal: AbortSignal) {
  const { setId, title, pages, slides, maxSections, fresh, saved } = input
  patch(setId, { error: null, busy: { label: 'Getting ready', done: 0, total: 1 } })
  try {
    const plan = batchSlides(pages)
    if (!plan.batches.length) throw new Error('These notes have no slides with course content to read.')
    const key = sourceKey(pages)
    const reuse = !fresh && !!saved && saved.source === key && saved.v === READING_VERSION
    let rec: CheatsheetRecord = reuse ? { ...saved!, sheet: undefined } : { setId, v: READING_VERSION, source: key, batches: {}, updatedAt: Date.now() }

    // A new sheet, or one whose run has lapsed, starts a new run. Picking up a live one does not.
    if (!reuse || !runIsLive(rec)) {
      const claim = await claimRun()
      if (!claim.ok) {
        patch(setId, { busy: null, error: claim.error })
        return
      }
      rec = { ...rec, runId: claim.runId, runStartedAt: Date.now() }
      await cheatsheets.put(rec)
    }
    patch(setId, { record: rec })

    const total = plan.batches.length
    const unit = slides ? 'slides' : 'pages'
    const label = (done: number) => {
      const b = plan.batches[Math.min(done, total - 1)]
      const [from, to] = [b.slides[0].page, b.slides[b.slides.length - 1].page]
      return from === to ? `Reading ${unit.slice(0, -1)} ${from}` : `Reading ${unit} ${from} to ${to}`
    }

    // The server says how fast it can go. A "slow down" answer is waited out rather than ending the run.
    const ask = async <T,>(call: () => Promise<T>, what: string, done: number, steps: number): Promise<T> => {
      for (let attempt = 0; ; attempt++) {
        try {
          return await call()
        } catch (err) {
          if (!(err instanceof ApiError) || err.status !== 429 || attempt >= 5) throw err
          await countdown(60, signal, (left) => patch(setId, { busy: { label: `${what}. Noodle is at its request limit, carrying on in ${left}s`, done, total: steps, wait: left } }))
        }
      }
    }

    for (let i = 0; i < total; i++) {
      const batch = plan.batches[i]
      if (rec.batches[batch.key]) continue
      const done = plan.batches.filter((b) => rec.batches[b.key]).length
      patch(setId, { busy: { label: label(i), done, total: total + 1 } })
      // A batch the AI keeps failing on (a reply cut short, say) is read again in two halves, so one hard
      // stretch of slides cannot stall a long course. Results from the halves are kept under the batch.
      const read = async (part: typeof batch.slides): Promise<Awaited<ReturnType<typeof cheatExtract>>> => {
        try {
          return await ask(() => cheatExtract({ slides: part.map(({ index, text }) => ({ index, text })), runId: rec.runId }, signal), label(i), done, total + 1)
        } catch (err) {
          const split = err instanceof ApiError && (err.status >= 500 || err.status === 413) && part.length >= 4
          if (!split) throw err
          const mid = Math.ceil(part.length / 2)
          const a = await read(part.slice(0, mid))
          const b = await read(part.slice(mid))
          return { title: a.title || b.title, sections: [...a.sections, ...b.sections], provider: b.provider }
        }
      }
      const res = await read(batch.slides)
      rec = { ...rec, batches: { ...rec.batches, [batch.key]: { title: res.title, sections: res.sections } }, updatedAt: Date.now() }
      patch(setId, { record: rec })
      await cheatsheets.put(rec)
      // The free keyless AI allows about one request every 15 seconds.
      if (res.provider === 'pollinations' && plan.batches.slice(i + 1).some((b) => !rec.batches[b.key])) {
        await countdown(15, signal, (left) => patch(setId, { busy: { label: `Letting the free AI cool down, next batch in ${left}s`, done: done + 1, total: total + 1, wait: left } }))
      }
    }

    const { topics, dropped } = collectTopics(plan.batches.map((b) => ({ batch: b, sections: rec.batches[b.key]?.sections ?? [] })))
    if (!topics.length) throw new Error('Nothing on these slides looked like course content to put on a cheat sheet.')
    let grouping: { sections: { title: string; topics: string[] }[] } | null = null
    if (topics.length > maxSections) {
      patch(setId, { busy: { label: 'Sorting it into sections', done: total, total: total + 1 } })
      try {
        grouping = await ask(
          () => cheatOrganize({ topics: topics.slice(0, 400).map((t) => ({ title: t.title, count: t.items.length, firstSlide: t.firstSlide })), maxSections, runId: rec.runId }, signal),
          'Sorting it into sections',
          total,
          total + 1,
        )
      } catch (err) {
        if ((err as Error).name === 'AbortError') throw err
        // Grouping is a nicety. Without it every topic keeps its own heading.
        grouping = null
      }
    }
    rec = { ...rec, sheet: { title, sections: arrange(topics, grouping), dropped }, updatedAt: Date.now() }
    patch(setId, { record: rec })
    await cheatsheets.put(rec)
    if (!viewing(setId)) toast(`Your cheat sheet for ${title} is ready. Open the set to see it.`, 'good')
  } catch (err) {
    if ((err as Error).name !== 'AbortError') {
      const message = (err as Error).message || 'Could not make the cheat sheet.'
      patch(setId, { error: message })
      if (!viewing(setId)) toast(`The cheat sheet for ${title} stopped: ${message}`, 'bad')
    }
  } finally {
    patch(setId, { busy: null })
  }
}

/**
 * Proofreads a sheet that is already finished, for one made before the check existed or one whose check did not get through. It uses the
 * sheet's own run, so it only works while that is live, and it costs nothing against the AI allowance since the model is free.
 */
export function startFormatCheck(setId: string, saved: CheatsheetRecord): void {
  if (controllers.has(setId) || !saved.sheet) return
  if (!runIsLive(saved) && supabase) {
    patch(setId, { error: 'This sheet is too old to check. Start it again to have it checked.' })
    return
  }
  const controller = new AbortController()
  controllers.set(setId, controller)
  const { sheet } = saved
  void (async () => {
    patch(setId, { error: null, record: saved, busy: { label: 'Checking the formatting', done: 0, total: 1 } })
    try {
      const checked = await proofreadSheet(
        sheet.sections,
        async (texts) => (await cheatLatex({ texts, runId: saved.runId }, controller.signal)).texts,
        (done, of) => patch(setId, { busy: { label: of ? `Checking the formatting, ${done} of ${of}` : 'Checking the formatting', done, total: Math.max(1, of) } }),
      )
      if (checked.requests > 0 && checked.failed === checked.requests) throw new Error('The formatting check could not reach the AI. Try again in a moment.')
      const rec: CheatsheetRecord = { ...saved, sheet: { ...sheet, sections: checked.sections, format: { fixed: checked.fixed, left: checked.left } }, updatedAt: Date.now() }
      patch(setId, { record: rec })
      await cheatsheets.put(rec)
    } catch (err) {
      if ((err as Error).name !== 'AbortError') patch(setId, { error: (err as Error).message || 'Could not check the formatting.' })
    } finally {
      patch(setId, { busy: null })
      controllers.delete(setId)
    }
  })()
}
