import { ArrowLeft, CheckCircle, Copy, FilePdf, FileText, Info } from '@phosphor-icons/react'
import 'katex/dist/katex.min.css'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { ChipGroup } from '../components/Chip'
import { confirmDialog, copyDialog } from '../components/Dialog'
import { Meter } from '../components/Meter'
import { Noodly } from '../components/Noodly'
import { RamenScene } from '../components/RamenScene'
import { toast } from '../components/Toaster'
import { batchSlides, itemCount, READING_VERSION, sheetHtml, sourceKey, toLatex, type Layout } from '../lib/cheatsheet'
import { estimateSheetGbp, formatGbp } from '../lib/cheatCost'
import { runIsLive, sheetsToday, startCheatJob, startFormatCheck, stopCheatJob, useCheatJobs } from '../lib/cheatJobs'
import { fetchAllowance } from '../lib/allowanceApi'
import { fitSheet, pageShift, stripStyle, type Fit } from '../lib/cheatsheetFit'
import { downloadBlob, exportPdf, fileSafe, settle, SHEET_STYLE_PROPERTIES } from '../lib/exportSheets'
import { cheatsheets, setFiles } from '../lib/accountSync'
import { isSlideFile, type CheatsheetRecord } from '../lib/files'
import { chunkNotes } from '../lib/rooms'
import { useApp } from '../store/app'

const SETTINGS_KEY = 'noodle:cheatsheet'

type Options = Pick<Layout, 'pages' | 'columns'>

function loadOptions(): Options {
  try {
    const o = JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}')
    return { pages: o.pages === 1 ? 1 : 2, columns: [3, 4, 5].includes(o.columns) ? o.columns : 4 }
  } catch {
    return { pages: 2, columns: 4 }
  }
}

/** Sections the AI groups topics into, at most. More pages can carry more headings. */
const maxSections = (pages: 1 | 2) => (pages === 1 ? 10 : 18)

/** Styles for the sheet itself. It is printed black on white whatever the app theme. */
const SHEET_CSS = `
.cs-strip { font-family: "Helvetica Neue", Helvetica, Arial, "Nimbus Sans", "Liberation Sans", sans-serif; color: #000; overflow: visible; }
.cs-strip .cs-title { font-weight: 700; font-size: 1.12em; }
.cs-strip .cs-sec { font-weight: 700; font-size: 1.12em; text-transform: uppercase; margin: 0.8pt 0 0.2pt; break-after: avoid; }
.cs-strip .cs-comm { color: #404040; font-style: italic; }
.cs-strip .cs-keep { break-inside: avoid; }
.cs-strip .cs-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.cs-strip .cs-table th, .cs-strip .cs-table td { padding: 0 1.5pt 0 0; text-align: left; vertical-align: top; font-weight: 400; overflow-wrap: anywhere; }
.cs-strip .cs-table th { font-weight: 700; }
.cs-strip b { font-weight: 700; }
.cs-strip .katex { font-size: 1em; line-height: inherit; }
`

const PAGE_STYLE = { width: '297mm', height: '210mm', padding: '1.2mm', overflow: 'hidden', background: '#fff' } as const

export function Cheatsheet() {
  const { setId = '' } = useParams()
  const repo = useApp((s) => s.repo)
  const [source, setSource] = useState<{ title: string; pages: string[]; slides: boolean } | null | undefined>(undefined)
  // What is saved on this device. While a job runs, or after one has run in this tab, the job's own copy is newer.
  const [saved, setSaved] = useState<CheatsheetRecord | null>(null)
  const job = useCheatJobs((s) => s.jobs[setId])
  const record = job?.record ?? saved
  const busy = job?.busy ?? null
  const error = job?.error ?? null
  // How many new sheets were started in the last 24 hours, and what is left of the AI allowance (pounds).
  const [today, setToday] = useState(0)
  const [left, setLeft] = useState<number | null>(null)
  const [options, setOptions] = useState(loadOptions)
  const [fit, setFit] = useState<Fit | null>(null)
  const [exporting, setExporting] = useState(false)
  const scratch = useRef<HTMLDivElement>(null)
  const previewBox = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(0.5)
  const [fontsLoaded, setFontsLoaded] = useState(0)

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(options))
    } catch {
      // Not remembered in a private window. Nothing else changes.
    }
  }, [options])

  useEffect(() => {
    let alive = true
    Promise.all([repo.getSet(setId), setFiles.get(setId), cheatsheets.get(setId)]).then(([set, file, onDisk]) => {
      if (!alive) return
      if (!set) return setSource(null)
      // The set's own notes stop at 60,000 characters. The file kept with the set has the whole course.
      const whole = !!file?.pages.some((p) => p.trim())
      setSource({ title: set.title, pages: whole ? file!.pages : chunkNotes(set.notes, 1200), slides: !!file && whole && isSlideFile(file) })
      setSaved(onDisk ?? null)
    })
    // Leaving the page does not stop a job: it carries on in the background (see lib/cheatJobs.ts).
    return () => {
      alive = false
    }
  }, [repo, setId])

  // Asked again when a job starts or ends, since it changes both numbers.
  const working = !!busy
  useEffect(() => {
    let alive = true
    void sheetsToday().then((n) => alive && setToday(n))
    void fetchAllowance().then((a) => alive && setLeft(a?.enabled && !a.unlimited ? a.remainingGbp : null))
    return () => {
      alive = false
    }
  }, [working, job?.record?.runId])

  const plan = useMemo(() => (source ? batchSlides(source.pages) : null), [source])
  const key = useMemo(() => (source ? sourceKey(source.pages) : ''), [source])
  // Saved work only counts if it was made from these exact slides.
  const current = record && record.source === key && record.v === READING_VERSION ? record : null
  const doneBatches = plan && current ? plan.batches.filter((b) => current.batches[b.key]).length : 0
  const format = current?.sheet?.format
  const sheet = current?.sheet ? { title: current.sheet.title, sections: current.sheet.sections } : null

  // Lay the sheet out for the chosen pages and columns. No AI involved, so it reruns instantly on any change.
  useLayoutEffect(() => {
    if (!sheet || !scratch.current) return setFit(null)
    setFit(fitSheet(scratch.current, sheet, options))
    // Maths fonts start loading on the first layout. Measure again once they arrive, or the fit would be
    // worked out with stand-in fonts of a different width.
    if (document.fonts.status === 'loading') {
      let alive = true
      void document.fonts.ready.then(() => alive && setFontsLoaded((n) => n + 1))
      return () => {
        alive = false
      }
    }
    // The sheet object is rebuilt each render; the record is what changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.sheet, options, fontsLoaded])

  // The preview pages are real A4 size, scaled down to fit the screen.
  useLayoutEffect(() => {
    const el = previewBox.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1, e.contentRect.width / ((297 * 96) / 25.4))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [fit])

  /** Hands the work to the background job, which carries on if this page is left. */
  function make(fresh: boolean) {
    if (!source) return
    startCheatJob({ setId, title: source.title, pages: source.pages, slides: source.slides, maxSections: maxSections(options.pages), fresh, saved: record })
  }

  /** What another sheet takes from the AI allowance, in words. A rough figure, since it depends on the model. */
  const cost = plan ? `about ${formatGbp(estimateSheetGbp(plan.chars))}` : 'some'
  const moreSheets = (n: number) => (n === 1 ? 'a cheat sheet' : `${n} cheat sheets`)

  /** Another sheet in the same day is allowed, but it is paid for from the AI allowance, so say how much first. */
  async function startNew() {
    if (today > 0) {
      const ok = await confirmDialog({
        title: 'Make another cheat sheet today?',
        message: `You have already made ${moreSheets(today)} in the last 24 hours. Another one reads these slides again and uses ${cost} of your AI allowance${left !== null ? `, which has ${formatGbp(left)} left` : ''}. Games and annotated slides come out of the same allowance.`,
        confirm: 'Make it anyway',
      })
      if (!ok) return
    }
    make(false)
  }

  async function remake() {
    const ok = await confirmDialog({
      title: 'Make it again from scratch?',
      message: `Noodle reads every slide again, which takes a while on a long course, and the sheet you have now is replaced. It uses ${cost} of your AI allowance${left !== null ? `, which has ${formatGbp(left)} left` : ''}${today > 0 ? `, and you have already made ${moreSheets(today)} in the last 24 hours` : ''}.`,
      confirm: 'Start again',
    })
    if (ok) make(true)
  }

  const layout: Layout | null = fit ? { ...options, fontPt: fit.fontPt } : null
  const latex = fit && layout ? toLatex(fit.sheet, layout) : ''
  const html = fit ? sheetHtml(fit.sheet) : ''
  const name = fileSafe(`${source?.title ?? 'cheatsheet'}-cheatsheet`)

  async function downloadPdf() {
    const pages = Array.from(previewBox.current?.querySelectorAll<HTMLElement>('[data-cs-page]') ?? [])
    if (!pages.length) return
    setExporting(true)
    try {
      await settle()
      // About 290 dots per inch: sharp enough to print tiny text. A browser that cannot draw a page that large is asked again smaller.
      let pdf: Blob | null = null
      for (const pixelRatio of [3, 2, 1.5]) {
        try {
          pdf = await exportPdf(pages, undefined, { pixelRatio, background: '#ffffff', pageWidth: 842, quality: 0.92, styleProperties: SHEET_STYLE_PROPERTIES })
          break
        } catch (err) {
          if (pixelRatio === 1.5) throw err
        }
      }
      if (pdf) downloadBlob(pdf, `${name}.pdf`)
    } catch (err) {
      toast((err as Error).message || 'Could not make the PDF.', 'bad')
    } finally {
      setExporting(false)
    }
  }

  async function copyLatex() {
    try {
      await navigator.clipboard.writeText(latex)
      toast('LaTeX copied. Paste it into Overleaf or any LaTeX editor.', 'good')
    } catch {
      await copyDialog('Copy the LaTeX', latex)
    }
  }

  if (source === undefined) return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />
  if (source === null) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Noodly mood="sad" size={72} />
        <p className="text-lg font-bold">That study set is not here. It may have been deleted.</p>
        <ButtonLink to="/app">Go home</ButtonLink>
      </div>
    )
  }

  const noun = source.slides ? 'slides' : 'pages'
  const reading = plan ? plan.batches.reduce((n, b) => n + b.slides.length, 0) : 0
  const partial = !sheet && doneBatches > 0 && plan && doneBatches < plan.batches.length
  // A sheet in progress whose run is still live carries on without using another of the day's.
  const covered = runIsLive(current)

  return (
    <div className="flex flex-col gap-6">
      <style>{SHEET_CSS}</style>
      {/* Scratch space for measuring layouts. Off screen, but laid out for real. */}
      <div ref={scratch} aria-hidden className="pointer-events-none fixed top-0 -left-[10000px] opacity-0" />

      <div>
        <Link to={`/app/set/${setId}`} className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Back to the set
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl md:text-5xl">Cheat sheet</h1>
            <p className="mt-1 max-w-2xl text-soft">
              A dense {options.pages === 1 ? 'one-page' : 'two-page'} sheet in LaTeX and PDF, written only from {source.slides ? 'your slides' : 'your notes'}. {source.pages.length.toLocaleString()} {noun}, {plan ? plan.chars.toLocaleString() : 0} characters
              {plan && plan.skipped + plan.empty > 0 ? `, ${plan.skipped + plan.empty} of the ${noun} admin or blank and left out` : ''}.
              {plan && plan.cut > 0 ? ` That is more than one sheet can read, so the last ${plan.cut} ${noun} are left out.` : ''}
            </p>
          </div>
          {!busy && (
            <div className="flex flex-wrap gap-2">
              {sheet ? (
                <Button variant="plain" onClick={remake}>
                  Make it again
                </Button>
              ) : (
                <Button onClick={() => (covered ? make(false) : void startNew())} disabled={!reading}>
                  {partial ? `Carry on (${doneBatches} of ${plan!.batches.length} read)` : 'Make my cheat sheet'}
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {!busy && (
        <p role="status" className="flex items-start gap-2 text-sm text-soft">
          <Info size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden />
          {covered && !sheet
            ? 'This sheet was already started, so carrying on does not count as another.'
            : today > 0
              ? `You have made ${moreSheets(today)} in the last 24 hours. You can make another, but it uses ${cost} of your AI allowance, so Noodle asks first.`
              : 'Once it starts it keeps going in the background, so you can leave this page and come back to it from the set.'}
        </p>
      )}

      {!busy && (
        <section className="panel grid gap-5 p-5 md:grid-cols-2 md:p-6" aria-label="Sheet layout">
          <ChipGroup
            label="Length (A4 landscape)"
            value={options.pages}
            options={[
              { value: 1, label: '1 page' },
              { value: 2, label: '2 pages' },
            ]}
            onChange={(v) => setOptions((o) => ({ ...o, pages: v === 1 ? 1 : 2 }))}
          />
          <ChipGroup label="Columns" value={options.columns} options={[3, 4, 5].map((n) => ({ value: n, label: String(n) }))} onChange={(v) => setOptions((o) => ({ ...o, columns: v }))} />
          <p className="flex items-start gap-2 text-sm text-soft md:col-span-2">
            <Info size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden />
            Long courses are read in batches of about 25 slides, and each batch is saved as it finishes, so you can stop and carry on later. Changing the length or columns re-fits the sheet straight away without reading again.
          </p>
        </section>
      )}

      {busy && (
        <div className="panel flex items-center gap-4 p-4" role="status">
          <RamenScene size={96} />
          <div className="flex flex-1 flex-col gap-2">
            <p className="font-bold">{busy.label}</p>
            <Meter value={busy.done / busy.total} tone="sakura" label="Cheat sheet progress" />
            <p className="text-sm text-soft">
              Step {Math.min(busy.done + 1, busy.total)} of {busy.total}. It carries on in the background if you leave this page, and you can open it again from the set. Keep this tab open.
            </p>
          </div>
          <Button variant="plain" size="sm" onClick={() => stopCheatJob(setId)}>
            Stop
          </Button>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded-control border-(length:--bw) border-line bg-bad-soft px-4 py-3 font-bold">
          {error}
        </p>
      )}

      {fit && layout && !busy && (
        <section className="panel flex flex-wrap items-center gap-3 p-4" aria-label="Download">
          <span className="inline-flex min-w-60 flex-1 items-start gap-2 text-sm text-soft">
            <CheckCircle weight="fill" className="mt-0.5 shrink-0 text-good" size={20} aria-hidden />
            <span>
              {fit.pages} {fit.pages === 1 ? 'page' : 'pages'} at {fit.fontPt}pt, {itemCount(fit.sheet.sections)} points in {fit.sheet.sections.length} sections.
              {fit.pages < options.pages ? ` That is all the material there is: it only fills ${fit.pages} ${fit.pages === 1 ? 'page' : 'pages'} even at the largest text size, because the sheet uses nothing that is not in your ${noun}.` : ''}
              {fit.trimmed > 0 ? ` ${fit.trimmed} lower-priority points left out to fit; try 2 pages or 5 columns to bring them back.` : ''}
              {current?.sheet?.dropped ? ` ${current.sheet.dropped} points the AI wrote that were not on the slides were removed.` : ''}
            </span>
          </span>
          <div className="flex flex-wrap gap-2">
            {current?.sheet && (!format || format.left > 0) && (
              <Button variant="plain" size="sm" icon={<CheckCircle weight="bold" />} onClick={() => startFormatCheck(setId, current)}>
                Check formatting
              </Button>
            )}
            <Button variant="sky" size="sm" icon={<FilePdf weight="bold" />} onClick={downloadPdf} disabled={exporting}>
              {exporting ? 'Making PDF...' : 'Download PDF'}
            </Button>
            <Button variant="plain" size="sm" icon={<FileText weight="bold" />} onClick={() => downloadBlob(new Blob([latex], { type: 'application/x-tex;charset=utf-8' }), `${name}.tex`)}>
              Download .tex
            </Button>
            <Button variant="plain" size="sm" icon={<Copy weight="bold" />} onClick={copyLatex}>
              Copy LaTeX
            </Button>
          </div>
        </section>
      )}

      {fit && layout && (
        <div ref={previewBox} className="flex flex-col gap-4">
          {Array.from({ length: fit.pages }, (_, p) => (
            <div key={p} className="overflow-hidden rounded-[8px] border-(length:--bw) border-line shadow-(--sh-offset-m)" style={{ width: `calc(297mm * ${scale})`, height: `calc(210mm * ${scale})` }}>
              <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
                <div data-cs-page style={PAGE_STYLE} aria-label={`Cheat sheet page ${p + 1}`}>
                  <div className="cs-strip" style={{ ...(stripStyle(layout) as React.CSSProperties), transform: `translateX(-${p * pageShift}mm)` }} dangerouslySetInnerHTML={{ __html: html }} />
                </div>
              </div>
            </div>
          ))}
          <details className="panel p-4">
            <summary className="cursor-pointer font-bold">Show the LaTeX</summary>
            <textarea readOnly value={latex} className="field mt-3 h-80 w-full font-mono text-xs" aria-label="LaTeX source" />
          </details>
        </div>
      )}

      {!fit && !busy && !partial && (
        <div className="flex flex-col items-center gap-3 py-10 text-center text-soft">
          <Noodly mood="think" size={64} />
          <p className="max-w-md">Noodle reads every slide, keeps only what is on them, and packs it into columns as tight as an exam sheet allows.</p>
        </div>
      )}
    </div>
  )
}
