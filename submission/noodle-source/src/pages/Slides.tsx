import { ArrowLeft, CheckCircle, FilePdf, NotePencil, PencilSimpleLine } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import type { AnnotateDetail, AnnotateLevel, SlideNotes } from '../../shared/types'
import { Button, ButtonLink } from '../components/Button'
import { ChipGroup } from '../components/Chip'
import { Meter } from '../components/Meter'
import { Noodly } from '../components/Noodly'
import { INKS, Paper, SlideSheet } from '../components/Printout'
import { RamenScene } from '../components/RamenScene'
import { SourceFiles } from '../components/SourceFiles'
import { toast } from '../components/Toaster'
import { adminPages } from '../lib/adminSlides'
import { annotateSlides } from '../lib/api'
import { annotationsMarkdown, downloadBlob, exportPdf, fileSafe, settle } from '../lib/exportSheets'
import { setFiles } from '../lib/accountSync'
import { isSlideFile, type SetFile } from '../lib/files'
import { parsePageRange, sourceFinder } from '../lib/relevance'
import { MAX_SLIDES, renderSlides, type RenderedSlide } from '../lib/slideRender'
import { levelFromXp } from '../lib/progress'
import { useApp } from '../store/app'

/** XP for each slide annotated for the first time, and the most one run can give. */
const XP_PER_SLIDE = 2
const XP_MAX_PER_RUN = 100

const DETAIL: { value: AnnotateDetail; label: string; hint: string }[] = [
  { value: 'brief', label: 'Brief', hint: '2 short points per slide' },
  { value: 'standard', label: 'Standard', hint: '2 to 4 points per slide' },
  { value: 'thorough', label: 'Thorough', hint: '4 to 6 fuller points, with examples where the sources have them' },
]
const LEVEL: { value: AnnotateLevel; label: string; hint: string }[] = [
  { value: 'simple', label: 'Simple terms', hint: 'Plain words, jargon explained' },
  { value: 'standard', label: 'Standard', hint: 'How a good student writes their notes' },
  { value: 'advanced', label: 'Advanced terminology', hint: 'Precise technical language' },
]

const SETTINGS_KEY = 'noodle:annotate'

function loadSettings(): { detail: AnnotateDetail; level: AnnotateLevel } {
  try {
    const s = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')
    return {
      detail: DETAIL.some((d) => d.value === s.detail) ? s.detail : 'standard',
      level: LEVEL.some((l) => l.value === s.level) ? s.level : 'standard',
    }
  } catch {
    return { detail: 'standard', level: 'standard' }
  }
}

export function Slides() {
  const { setId = '' } = useParams()
  const award = useApp((s) => s.award)
  const [file, setFile] = useState<SetFile | null | undefined>(undefined)
  const [slides, setSlides] = useState<RenderedSlide[]>([])
  const [total, setTotal] = useState(0)
  const [notes, setNotes] = useState<SlideNotes[]>([])
  const [skipped, setSkipped] = useState<number[]>([])
  const [busy, setBusy] = useState<{ done: number; total: number; wait?: number } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const stop = useRef<AbortController | null>(null)
  const [settings, setSettings] = useState(loadSettings)
  // Fuller notes take longer to write, so thorough runs send fewer slides at a time.
  const BATCH = settings.detail === 'thorough' ? 8 : 12
  const [textbook, setTextbook] = useState<SetFile['textbook']>()
  const [transcript, setTranscript] = useState<SetFile['transcript']>()
  const paperRef = useRef<HTMLDivElement>(null)
  // While exporting, every note is drawn fully instead of animating in on scroll.
  const [still, setStill] = useState(false)
  const [exporting, setExporting] = useState<{ done: number; total: number } | null>(null)

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    } catch {
      // Private window: the choice just is not remembered.
    }
  }, [settings])

  async function changeTextbook(next: SetFile['textbook']) {
    setTextbook(next)
    await setFiles.patch(setId, { textbook: next })
  }

  async function changeTranscript(next: SetFile['transcript']) {
    setTranscript(next)
    await setFiles.patch(setId, { transcript: next })
  }

  async function downloadPdf() {
    const paper = paperRef.current
    if (!paper || exporting || !file) return
    setExporting({ done: 0, total: 0 })
    setStill(true)
    try {
      await settle()
      const sheets = Array.from(paper.querySelectorAll<HTMLElement>('figure'))
      if (!sheets.length) throw new Error('There is nothing to download yet.')
      const pdf = await exportPdf(sheets, (done, total) => setExporting({ done, total }))
      downloadBlob(pdf, `${fileSafe(file.name.replace(/\.[^.]+$/, ''))}-annotated.pdf`)
    } catch (err) {
      toast((err as Error).message || 'Could not make the PDF.', 'bad')
    } finally {
      setStill(false)
      setExporting(null)
    }
  }

  function downloadNotes() {
    if (!file) return
    const text = annotationsMarkdown({ title: file.name.replace(/\.[^.]+$/, ''), pages: file.pages, notes: notes.filter((n) => !admin.has(n.slide - 1)) })
    downloadBlob(new Blob([text], { type: 'text/markdown;charset=utf-8' }), `${fileSafe(file.name.replace(/\.[^.]+$/, ''))}-notes.md`)
  }

  useEffect(() => {
    const ctrl = new AbortController()
    const urls: string[] = []
    setFiles.get(setId).then((f) => {
      if (ctrl.signal.aborted) return
      setFile(f ?? null)
      if (!f || !isSlideFile(f)) return
      setNotes(f.annotations ?? [])
      setSkipped(f.skipped ?? [])
      setTextbook(f.textbook)
      setTranscript(f.transcript)
      renderSlides(
        f,
        (slide, i, n) => {
          if (slide.image) urls.push(slide.image)
          setTotal(n)
          setSlides((prev) => {
            const next = [...prev]
            next[i] = slide
            return next
          })
        },
        ctrl.signal,
      ).catch(() => setError('Could not open that file to print the slides.'))
    })
    return () => {
      ctrl.abort()
      stop.current?.abort()
      urls.forEach(URL.revokeObjectURL)
    }
  }, [setId])

  // Slides that are not study content stay unannotated, so "Finish the last N" never chases them. Obvious
  // housekeeping is caught here before any AI call; the AI judges the rest and says which ones it skipped.
  const obvious = useMemo(() => (file ? adminPages(file.pages.slice(0, MAX_SLIDES)) : new Set<number>()), [file])
  const admin = useMemo(() => new Set([...obvious, ...skipped.map((n) => n - 1)]), [obvious, skipped])

  async function annotate(onlyMissing: boolean) {
    if (!file) return
    const have = new Set(notes.map((n) => n.slide))
    // A fresh run lets the AI judge every slide again.
    const leaveOut = onlyMissing ? admin : obvious
    const parsed = parsePageRange(textbook?.range ?? '', textbook?.pages.length ?? 0)
    if ('error' in parsed) return setError(parsed.error)
    const find = sourceFinder({ textbookPages: textbook?.pages, textbookRange: parsed.pages, transcript: transcript?.text })
    const todo = file.pages
      .slice(0, MAX_SLIDES)
      .map((text, i) => ({ index: i + 1, text: text.trim() }))
      .filter((s) => s.text && !leaveOut.has(s.index - 1) && (!onlyMissing || !have.has(s.index)))
      .map((s) => {
        const found = find(s.text)
        return { ...s, textbook: found.textbook, transcript: found.transcript }
      })
    if (!todo.length) return
    stop.current = new AbortController()
    const signal = stop.current.signal
    let merged = onlyMissing ? notes : []
    let mergedSkipped = onlyMissing ? skipped : []
    if (!onlyMissing) {
      setNotes([])
      setSkipped([])
    }
    setError(null)
    try {
      for (let b = 0; b < todo.length; b += BATCH) {
        setBusy({ done: b, total: todo.length })
        const batch = todo.slice(b, b + BATCH)
        const res = await annotateSlides({ options: settings, slides: batch }, signal)
        const batchIds = new Set(batch.map((s) => s.index))
        merged = [...merged.filter((n) => !batchIds.has(n.slide)), ...res.slides].sort((x, y) => x.slide - y.slide)
        mergedSkipped = [...mergedSkipped.filter((n) => !batchIds.has(n)), ...(res.skipped ?? [])]
        setNotes(merged)
        setSkipped(mergedSkipped)
        await setFiles.saveAnnotations(file.setId, merged, mergedSkipped)
        // The free keyless AI allows about one request every 15 seconds.
        if (b + BATCH < todo.length && res.provider === 'pollinations') {
          for (let s = 15; s > 0; s--) {
            setBusy({ done: b + batch.length, total: todo.length, wait: s })
            await new Promise((r) => setTimeout(r, 1000))
            if (signal.aborted) return
          }
        }
      }
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message)
    } finally {
      setBusy(null)
      // Annotating earns XP, once for each slide: one that already had notes before this run earns nothing again,
      // so re-running it cannot be farmed. Slides finished before a stop or an error still count.
      const fresh = merged.filter((n) => !have.has(n.slide)).length
      const xp = Math.min(XP_MAX_PER_RUN, fresh * XP_PER_SLIDE)
      if (xp > 0) {
        try {
          const result = await award(xp, 'annotate', setId)
          const level = result ? levelFromXp(result.after.xp) : 0
          const levelled = !!result && level > levelFromXp(result.before.xp)
          toast(`+${xp} XP for annotating ${fresh} ${fresh === 1 ? 'slide' : 'slides'}${levelled ? `. Level ${level}!` : ''}`, 'good')
        } catch {
          // The notes are saved either way; only the XP missed out.
        }
      }
    }
  }

  if (file === undefined) return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading slides" />
  if (!file || !isSlideFile(file)) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Noodly mood="sad" size={72} />
        <p className="max-w-md text-lg font-bold">This set has no PDF or PowerPoint saved. Upload slides in a new study set to annotate them.</p>
        <ButtonLink to={`/app/set/${setId}`}>Back to the set</ButtonLink>
      </div>
    )
  }

  const allPrinted = total > 0 && slides.filter(Boolean).length >= total
  // Notes an earlier run wrote on slides now judged not study content are not shown.
  const bySlide = new Map(notes.filter((n) => !admin.has(n.slide - 1)).map((n) => [n.slide, n]))
  const eligible = file.pages.slice(0, MAX_SLIDES).filter((p, i) => p.trim() && !admin.has(i)).length
  const missing = file.pages.slice(0, MAX_SLIDES).filter((p, i) => p.trim() && !admin.has(i) && !bySlide.has(i + 1)).length
  const showFinish = !busy && notes.length > 0 && missing > 0

  return (
    <div className={`flex flex-col gap-6 ${showFinish ? 'pb-28' : ''}`}>
      <div>
        <Link to={`/app/set/${setId}`} className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Back to the set
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl md:text-5xl">Annotated slides</h1>
            <p className="mt-1 text-soft">
              {file.name}
              {file.pages.length > MAX_SLIDES ? `. Showing the first ${MAX_SLIDES} slides.` : ''}
            </p>
          </div>
          {!busy && (
            <div className="flex flex-wrap gap-2">
              {showFinish && (
                <Button variant="sky" onClick={() => annotate(true)}>
                  Finish the last {missing}
                </Button>
              )}
              <Button icon={<PencilSimpleLine weight="bold" />} variant={notes.length ? 'plain' : 'primary'} onClick={() => annotate(false)}>
                {notes.length ? 'Annotate again' : 'Annotate with Noodle'}
              </Button>
            </div>
          )}
        </div>
      </div>

      {!busy && (
        <section className="panel flex flex-col gap-5 p-5 md:p-6" aria-label="How Noodle annotates">
          <div className="grid gap-5 md:grid-cols-2">
            <ChipGroup label="Level of detail" value={settings.detail} options={DETAIL} onChange={(detail) => setSettings((s) => ({ ...s, detail }))} />
            <ChipGroup label="Language" value={settings.level} options={LEVEL} onChange={(level) => setSettings((s) => ({ ...s, level }))} />
            <p className="text-sm text-soft md:col-span-1">{DETAIL.find((d) => d.value === settings.detail)!.hint}.</p>
            <p className="text-sm text-soft md:col-span-1">{LEVEL.find((l) => l.value === settings.level)!.hint}.</p>
          </div>
          <SourceFiles textbook={textbook} transcript={transcript} onTextbook={changeTextbook} onTranscript={changeTranscript} />
        </section>
      )}

      {!busy && notes.length > 0 && (
        <section className="panel flex flex-wrap items-center gap-3 p-4" aria-label="Save and download">
          <span className="inline-flex items-center gap-2 text-sm text-soft">
            <CheckCircle weight="fill" className="shrink-0 text-good" size={20} aria-hidden />
            Saved with this set. Come back any time, on any device you sign in on, and they are here.
          </span>
          <div className="ml-auto flex flex-wrap gap-2">
            <Button variant="sky" size="sm" icon={<FilePdf weight="bold" />} onClick={downloadPdf} disabled={!!exporting || allPrinted === false}>
              {exporting ? (exporting.total ? `Making PDF ${exporting.done} of ${exporting.total}...` : 'Making PDF...') : allPrinted === false ? 'Printing slides...' : 'Download PDF'}
            </Button>
            <Button variant="plain" size="sm" icon={<NotePencil weight="bold" />} onClick={downloadNotes}>
              Download notes
            </Button>
          </div>
        </section>
      )}

      {busy && (
        <div className="panel flex items-center gap-4 p-4" role="status">
          <RamenScene size={96} />
          <div className="flex flex-1 flex-col gap-2">
            <p className="font-bold">{busy.wait ? `Letting the free AI cool down, next batch in ${busy.wait}s` : `Inking slides ${busy.done + 1} to ${Math.min(busy.total, busy.done + BATCH)} of ${busy.total}`}</p>
            <Meter value={busy.done / busy.total} tone="sakura" label="Slides annotated" />
          </div>
          <Button variant="plain" size="sm" onClick={() => stop.current?.abort()}>
            Stop
          </Button>
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-control border-(length:--bw) border-line bg-bad-soft px-4 py-3 font-bold">
          {error}
        </p>
      )}

      {showFinish && (
        <div
          role="status"
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl flex-wrap items-center gap-3 rounded-panel border-(length:--bw) border-line bg-surface p-3 pl-4 shadow-(--sh-offset-l) md:bottom-6"
        >
          <div className="flex min-w-48 flex-1 flex-col gap-1.5">
            <p className="font-extrabold">
              {eligible - missing} of {eligible} slides annotated
            </p>
            <Meter value={(eligible - missing) / eligible} tone="sakura" label="Slides annotated so far" />
          </div>
          <Button variant="sky" onClick={() => annotate(true)}>
            Finish the last {missing}
          </Button>
        </div>
      )}

      <Paper innerRef={paperRef}>
          {slides.map((s, i) => {
            if (!s) return null
            const n = bySlide.get(i + 1)
            return (
              <SlideSheet
                key={i}
                index={i}
                still={still}
                slide={s}
                gist={n?.gist}
                notes={(n?.points ?? []).map((p, j) => ({
                  key: `${i}-${j}`,
                  text: p.text,
                  quote: p.quote,
                  color: INKS[j % INKS.length],
                  meta: p.source ? <span className="mt-0.5 inline-block rounded-full bg-[#f1f5f9] px-2 py-0.5 font-sans text-xs font-bold text-[#475569]">{p.source}</span> : undefined,
                }))}
              />
            )
          })}
          {slides.filter(Boolean).length < total && <p className="font-hand text-2xl text-[#475569]">Printing slide {slides.filter(Boolean).length + 1} of {total}...</p>}
          {total === 0 && !error && <p className="font-hand text-2xl text-[#475569]">Printing your slides...</p>}
      </Paper>
    </div>
  )
}
