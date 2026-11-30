// Study sets whose uploaded material should not outlive the visit. Marking a set temporary adds it
// to a small list on this device. Everything in the list is deleted, with its file and any lecture
// room made from it, once the tab that made it has been closed.
//
// A tab is "gone" when it said so on its way out, or when it stopped refreshing its heartbeat (a
// crash or a killed browser). Reloading keeps the same session, so a refresh never deletes anything.
import { examPapers, setFiles } from './files'
import type { Repo } from './repo/types'
import { rooms } from './rooms'
import { supabase } from './supabase'

const KEY = 'noodle:temp-sets'
const SESSION_KEY = 'noodle:session'
/** How often a tab with temporary sets says it is still here. */
export const BEAT_MS = 15_000
/** How long without a heartbeat before another tab may clean up after it. */
export const STALE_MS = 60_000

export interface TempEntry {
  session: string
  beat: number
}
export type TempRegistry = Record<string, TempEntry>

/** The sets to delete: those owned by another session that is gone. Pure, so it can be tested. */
export function staleIds(registry: TempRegistry, session: string, now: number): string[] {
  return Object.entries(registry)
    .filter(([, e]) => e.session !== session && now - e.beat > STALE_MS)
    .map(([id]) => id)
}

let memorySession: string | null = null

/** One id per tab, kept across reloads and forgotten when the tab closes. */
export function sessionId(): string {
  try {
    let id = sessionStorage.getItem(SESSION_KEY)
    if (!id) {
      id = crypto.randomUUID()
      sessionStorage.setItem(SESSION_KEY, id)
    }
    return id
  } catch {
    // No session storage: this tab still behaves, it just cannot survive a reload.
    memorySession ??= crypto.randomUUID()
    return memorySession
  }
}

function read(): TempRegistry {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    if (!raw || typeof raw !== 'object') return {}
    const out: TempRegistry = {}
    for (const [id, e] of Object.entries(raw as Record<string, Partial<TempEntry>>)) {
      if (typeof e?.session === 'string' && typeof e.beat === 'number') out[id] = { session: e.session, beat: e.beat }
    }
    return out
  } catch {
    return {}
  }
}

function write(registry: TempRegistry) {
  try {
    localStorage.setItem(KEY, JSON.stringify(registry))
  } catch {
    // Without storage the set simply stays, which is the safe way to fail.
  }
}

export const isTemporary = (setId: string) => setId in read()

export function markTemporary(setId: string) {
  write({ ...read(), [setId]: { session: sessionId(), beat: Date.now() } })
}

const DEVICE_KEY = 'noodle:device-only-sets'

/** Sets whose files the person chose to keep on this device only, never on their account. */
const deviceOnlyIds = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(DEVICE_KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter((id): id is string => typeof id === 'string') : []
  } catch {
    return []
  }
}

export const isDeviceOnly = (setId: string) => deviceOnlyIds().includes(setId)

export function setDeviceOnly(setId: string, on: boolean) {
  const rest = deviceOnlyIds().filter((id) => id !== setId)
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify(on ? [...rest, setId] : rest))
  } catch {
    // Without storage the choice is lost, so the set syncs like any other. accountSync cannot see it either way.
  }
}

/** Material that must not leave this device: a temporary set's, and a set chosen to stay here. */
export const staysOnDevice = (setId: string) => isTemporary(setId) || isDeviceOnly(setId)

/** Keep a set after all. */
export function keepSet(setId: string) {
  const registry = read()
  delete registry[setId]
  write(registry)
}

function beat(at: number) {
  const registry = read()
  let changed = false
  const session = sessionId()
  for (const e of Object.values(registry)) {
    if (e.session === session) {
      e.beat = at
      changed = true
    }
  }
  if (changed) write(registry)
}

/** Deletes sets, their files and their rooms. Anything that fails stays listed, to be tried again next time. */
export async function purgeSets(repo: Pick<Repo, 'kind' | 'deleteSet'>, ids: string[]) {
  for (const id of ids) {
    try {
      if (supabase && repo.kind === 'supabase') {
        const room = await rooms.forSet(id)
        if (room) await rooms.remove(room)
      }
      await setFiles.remove(id)
      await examPapers.remove(id)
      await repo.deleteSet(id)
      setDeviceOnly(id, false)
      keepSet(id)
    } catch {
      // Still listed, so the next visit tries again.
    }
  }
}

/**
 * Starts looking after temporary sets for this tab: cleans up after tabs that are gone and keeps
 * this tab's heartbeat going. When the tab closes it marks its sets as left behind, and the next
 * tab to be open, or the next visit, deletes them. (A page cannot tell closing from reloading as
 * it unloads, so it never deletes anything itself.) Returns a function to stop.
 */
export function watchTemporarySets(repo: Pick<Repo, 'kind' | 'deleteSet'>): () => void {
  const sweep = () => void purgeSets(repo, staleIds(read(), sessionId(), Date.now()))
  sweep()
  beat(Date.now())
  const timer = window.setInterval(() => {
    beat(Date.now())
    sweep()
  }, BEAT_MS)

  const leaving = (e: PageTransitionEvent) => {
    // Going into the back-forward cache is not leaving: the page may come back.
    if (!e.persisted) beat(0)
  }
  const returning = (e: PageTransitionEvent) => {
    if (e.persisted) beat(Date.now())
  }
  window.addEventListener('pagehide', leaving)
  window.addEventListener('pageshow', returning)
  return () => {
    window.clearInterval(timer)
    window.removeEventListener('pagehide', leaving)
    window.removeEventListener('pageshow', returning)
  }
}
