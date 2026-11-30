import { ArrowLeft, Check, CheckCircle, Copy, FilePdf, FileText, Info, UploadSimple, X } from '@phosphor-icons/react'
import 'katex/dist/katex.min.css'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams } from 'react-router'
import { Button, ButtonLink } from '../components/Button'
import { Chip, ChipGroup } from '../components/Chip'
import { confirmDialog, copyDialog } from '../components/Dialog'
import { Noodly } from '../components/Noodly'
import { RamenScene } from '../components/RamenScene'
import { toast } from '../components/Toaster'
import { ApiError } from '../lib/api'
import { BudgetError, writePaper, type WriteProgress } from '../lib/examWriter'
import { Meter } from '../components/Meter'
import { A4, bodyHeightMm, bodyWidthMm, EXAM_CSS, EXAM_DOCUMENT_CHARS, earlierQuestions, estimatePaperGbp, formatDuration, paginate, paperBlocks, paperToLatex, SCHEME_DISCLAIMER, type PaperView } from '../lib/examPaper'
import { formatGbp } from '../lib/cheatCost'
import { downloadBlob, exportPdf, fileSafe, settle } from '../lib/exportSheets'
import { ACCEPTED_FILES, extractPages } from '../lib/extract'
import { ACCEPTED_WITH_PICTURES, canReadPictures, describeReading, isImageFile, readFileWithPictures, readingCostNote } from '../lib/readPictures'
import { MAX_PICTURE_PAGES } from '../../shared/pictures'
import { examPapers } from '../lib/accountSync'
import type { ExamPaperRecord } from '../lib/files'
import { EXAM_SUBJECTS, examSubject, type ExamSubjectId } from '../../shared/examSubjects'
import { EXAM_MAX_DOCUMENTS, PAPER_CEILING_GBP, paperMarks, paperQuestions } from '../../shared/exam'
import type { ExamDocKind, ExamDocument, ExamPaper as ExamPaperData } from '../../shared/types'
import { useApp } from '../store/app'

const MM = 96 / 25.4
const MAX_DOCS = EXAM_MAX_DOCUMENTS
const MIN_DOC_CHARS = 100

const KINDS: { value: ExamDocKind; label: string }[] = [
  { value: 'past', label: 'A past paper' },
  { value: 'spec', label: 'The course specification' },
  { value: 'notes', label: 'Notes' },
]

export function ExamPaper() {
  const { setId = '' } = useParams()
  const repo = useApp((s) => s.repo)
  const [set, setSet] = useState<{ title: string; notes: string } | null | undefined>(undefined)
  const [record, setRecord] = useState<ExamPaperRecord | null>(null)
  const [reading, setReading] = useState(false)
  // Reading pictures is a choice, so it starts off, the same as when a study set is made. It has to be ticked before the files are added.
  const [readPics, setReadPics] = useState(false)
  const [readStatus, setReadStatus] = useState('')
  const [note, setNote] = useState('')
  const readAbort = useRef<AbortController | null>(null)
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [progress, setProgress] = useState<WriteProgress | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const abort = useRef<AbortController | null>(null)

  useEffect(() => {
    let alive = true
    Promise.all([repo.getSet(setId), examPapers.get(setId)]).then(([found, saved]) => {
      if (!alive) return
      setSet(found ? { title: found.title, notes: found.notes } : null)
      setRecord(saved ?? null)
    })
    return () => {
      alive = false
      abort.current?.abort()
    }
  }, [repo, setId])

  const documents = record?.documents ?? []
  const focus = record?.focus ?? ''
  const subject: ExamSubjectId = record?.subject ?? 'general'
  const papers = record?.papers ?? []
  const hasPapers = papers.length > 0
  const many = papers.length > 1
  const missing = (record?.count ?? 0) > papers.length
  const documentChars = documents.reduce((n, d) => n + d.text.length, 0)

  /** Keeps the documents and options as they change: on this device, and on your account when you are signed in. */
  async function save(changes: Partial<Omit<ExamPaperRecord, 'setId' | 'updatedAt'>>) {
    const next: ExamPaperRecord = { setId, documents: [], focus: '', ...record, ...changes, updatedAt: Date.now() }
    setRecord(next)
    try {
      await examPapers.put(next)
    } catch {
      toast('Could not save that on this device. It still works for now.', 'bad')
    }
  }

  /** Reads every file chosen, one after another, and adds the ones that worked in one go. The others are named in the error. */
  async function addFiles(chosen: File[]) {
    const room = MAX_DOCS - documents.length
    if (room <= 0) return setError(`You can add up to ${MAX_DOCS} documents.`)
    const files = chosen.slice(0, room)
    const controller = new AbortController()
    readAbort.current = controller
    setReading(true)
    setError('')
    setNote('')
    const added: ExamDocument[] = []
    const notes: string[] = []
    const problems: string[] = chosen.length > room ? [`Only the first ${room} could be added, since a set holds up to ${MAX_DOCS} documents.`] : []
    for (const file of files) {
      try {
        let text: string
        if (readPics && canReadPictures(file)) {
          // Drawn, read by an AI that can see, and added to the page's own text, so diagrams count.
          setReadStatus(`${file.name}: reading pictures`)
          const reading = await readFileWithPictures(file, { signal: controller.signal, onProgress: (done, total) => setReadStatus(`${file.name}: reading pictures, page ${Math.min(done + 1, total)} of ${total}`) })
          text = reading.pages.join('\n\n').trim()
          notes.push(`${file.name}: ${describeReading(reading)}.`)
        } else if (isImageFile(file)) {
          throw new Error('It is a picture. Tick "Read pictures and diagrams too" and add it again.')
        } else {
          setReadStatus(`${file.name}: reading`)
          text = (await extractPages(file)).join('\n\n').trim()
        }
        if (text.length < MIN_DOC_CHARS) throw new Error(readPics && canReadPictures(file) ? 'Noodle read its pictures but found very little in it. Paste the text if you have it.' : `It has hardly any text.${readPics ? '' : ' If it is a scan, tick "Read pictures and diagrams too" and add it again.'} Otherwise paste the text.`)
        added.push({ name: file.name, kind: 'past', text })
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') break
        const message = (err as Error).message
        // A scan has no text to read, and what to do about it is to read its pictures.
        const hint = !readPics && /selectable text|scan/i.test(message) && !/Tick/.test(message) ? ' Tick "Read pictures and diagrams too" and add it again.' : ''
        problems.push(`${file.name}: ${message}${hint}`)
      }
    }
    if (added.length) await save({ documents: [...documents, ...added] })
    setError(problems.join(' '))
    setNote(notes.join(' '))
    setReadStatus('')
    setReading(false)
  }

  async function addPasted() {
    const text = pasted.trim()
    if (text.length < MIN_DOC_CHARS) return setError('Paste a bit more, at least a few lines.')
    if (documents.length >= MAX_DOCS) return setError(`You can add up to ${MAX_DOCS} documents.`)
    setError('')
    await save({ documents: [...documents, { name: `Pasted document ${documents.length + 1}`, kind: 'past', text }] })
    setPasted('')
    setPasting(false)
  }

  /**
   * Writes the paper, or every paper when the exam has more than one (Paper 1 and Paper 2). The first request finds out
   * how many there are, and each paper is saved as soon as it is written, so a failure partway keeps the ones before it.
   * `resume` carries on from the papers already written instead of starting again.
   */
  async function make(resume = false) {
    if (!set || busy) return
    if (!resume && hasPapers && !(await confirmDialog({ title: 'Make a new paper?', message: 'This writes different papers and replaces the ones you have now. It uses some of your AI allowance.', confirm: 'Make a new paper' }))) return
    const controller = new AbortController()
    abort.current = controller
    setBusy(true)
    setError('')
    const written: ExamPaperData[] = resume ? [...papers] : []
    let count = resume ? record?.count ?? written.length : 0
    let reused = resume ? record?.reused ?? 0 : 0
    let spent = resume ? record?.spentGbp ?? 0 : 0
    try {
      if (!resume) await save({ papers: [], count: undefined, reused: 0, spentGbp: 0 })
      for (let part = written.length + 1; part === 1 || part <= count; part++) {
        const result = await writePaper({
          notes: set.notes,
          documents,
          focus: focus.trim() || undefined,
          subject,
          part,
          count: part > 1 ? count : undefined,
          earlier: earlierQuestions(written),
          signal: controller.signal,
          onProgress: setProgress,
        })
        if (part === 1) count = result.count
        written.push(result.paper)
        reused += result.reused
        spent += result.spentGbp
        await save({ papers: [...written], count, reused, spentGbp: spent, madeAt: Date.now() })
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return
      const which = written.length ? `Paper ${written.length + 1} could not be written. ` : ''
      setError(`${which}${err instanceof BudgetError || err instanceof ApiError || err instanceof Error ? err.message : 'Try again.'}`)
    } finally {
      setBusy(false)
      setProgress(null)
    }
  }

  const cost = formatGbp(estimatePaperGbp(set?.notes.length ?? 0, documentChars) * (record?.count ?? 1))

  if (set === undefined) return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />
  if (set === null) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Noodly mood="sad" size={72} />
        <p className="text-lg font-bold">That study set is not here. It may have been deleted.</p>
        <ButtonLink to="/app">Go home</ButtonLink>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <style>{EXAM_CSS}</style>

      <div>
        <Link to={`/app/set/${setId}`} className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Back to the set
        </Link>
        <h1 className="mt-3 font-display text-4xl md:text-5xl">Practice paper</h1>
        <p className="mt-1 max-w-2xl text-soft">
          Add your past papers, the course specification or more notes, and Noodle writes a brand new paper with new questions from your notes and a mark scheme. It copies the format of any past papers. You get it as LaTeX and as a PDF.
        </p>
      </div>

      <section className="panel flex flex-col gap-4 p-5 md:p-6" aria-labelledby="documents">
        <div>
          <h2 id="documents" className="font-display text-2xl">
            Your documents
          </h2>
          <p className="mt-1 text-sm text-soft">
            Add up to {MAX_DOCS} as PDF, PowerPoint or text files, and say what each one is. Past papers show Noodle the format to copy. A course specification shows what is covered and how it is marked. Notes give it more to ask about, on top of this set&apos;s own notes. They are saved with this set, and their text is sent to the AI only when you press the button below.
          </p>
        </div>

        {documents.length > 0 && (
          <ul className="flex flex-col gap-2">
            {documents.map((d, i) => (
              <li key={`${d.name}-${i}`} className="inset flex flex-col gap-3 p-3">
                <div className="flex items-center gap-3">
                  <FileText size={22} weight="bold" className="shrink-0 text-sky" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-bold">{d.name}</span>
                    <span className="text-sm text-soft">{d.text.length.toLocaleString()} characters{d.text.length > EXAM_DOCUMENT_CHARS / Math.max(1, documents.length) ? ', the start is used' : ''}</span>
                  </span>
                  <Button variant="plain" size="sm" icon={<X weight="bold" />} aria-label={`Remove ${d.name}`} onClick={() => void save({ documents: documents.filter((_, n) => n !== i) })}>
                    Remove
                  </Button>
                </div>
                <div role="group" aria-label={`What ${d.name} is`} className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-soft">This is</span>
                  {KINDS.map((k) => (
                    <Chip key={k.value} selected={d.kind === k.value} onClick={() => void save({ documents: documents.map((x, n) => (n === i ? { ...x, kind: k.value } : x)) })}>
                      {k.label}
                    </Chip>
                  ))}
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="sky" size="sm" icon={<UploadSimple weight="bold" />} disabled={reading || busy || documents.length >= MAX_DOCS} onClick={() => input.current?.click()}>
            {reading ? 'Reading...' : documents.length ? 'Add more documents' : 'Add documents'}
          </Button>
          <Button variant="plain" size="sm" disabled={busy || documents.length >= MAX_DOCS} onClick={() => setPasting((p) => !p)}>
            {pasting ? 'Cancel' : 'Paste text instead'}
          </Button>
          {reading && (
            <Button variant="plain" size="sm" onClick={() => readAbort.current?.abort()}>
              Stop reading
            </Button>
          )}
          <input ref={input} type="file" multiple accept={readPics ? ACCEPTED_WITH_PICTURES : ACCEPTED_FILES} className="hidden" onChange={(e) => { const chosen = Array.from(e.target.files ?? []); if (chosen.length) void addFiles(chosen) }} onClick={(e) => ((e.target as HTMLInputElement).value = '')} />
        </div>

        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1 size-4 shrink-0" checked={readPics} disabled={reading} onChange={(e) => setReadPics(e.target.checked)} />
          <span>
            <span className="font-bold">Read pictures and diagrams too.</span>{' '}
            <span className="text-soft">
              Reads scanned pages, photos, and the diagrams, graphs and tables in PDFs, so a past paper that uses them is copied properly. {readingCostNote()} Up to {MAX_PICTURE_PAGES} pages of each PDF are read. PowerPoint files keep their text only. Tick it before you add the files.
            </span>
          </span>
        </label>
        {reading && readStatus && (
          <p role="status" className="text-sm font-bold text-soft">
            {readStatus}...
          </p>
        )}
        {note && !reading && (
          <p role="status" className="text-sm text-soft">
            {note}
          </p>
        )}

        {pasting && (
          <div className="flex flex-col gap-2">
            <label className="flex flex-col gap-2 text-sm font-bold">
              Paste the text of a past paper, the course specification or some notes
              <textarea className="field min-h-40" value={pasted} onChange={(e) => setPasted(e.target.value)} />
            </label>
            <Button size="sm" className="self-start" onClick={() => void addPasted()}>
              Add this document
            </Button>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <ChipGroup label="What subject is it?" value={subject} options={EXAM_SUBJECTS.map((s) => ({ value: s.id, label: s.label }))} onChange={(v) => void save({ subject: v })} />
          <p className="text-sm text-soft" aria-live="polite">
            {(examSubject(subject) ?? EXAM_SUBJECTS[0]).hint} A past paper you add always comes first.
          </p>
        </div>

        <div className="grid gap-5">
          <label className="flex flex-col gap-2 text-sm font-bold text-soft">
            Anything to focus on? (optional)
            <input className="field" value={focus} maxLength={300} disabled={busy} placeholder="For example: mostly chapters 3 and 4" onChange={(e) => void save({ focus: e.target.value })} />
          </label>
        </div>

        <p className="flex items-start gap-2 text-sm text-soft">
          <Info size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden />
          <span>
            Each paper takes about a minute to write and uses roughly {cost} of your AI allowance, and never more than {Math.round(PAPER_CEILING_GBP * 100)}p with its mark scheme. If none of your documents is a past paper or the specification, Noodle uses an ordinary exam layout for the subject.
          </span>
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void make()} disabled={busy || reading || !documents.length}>
            {busy ? `${progressLabel(progress)}...` : hasPapers ? 'Make a new paper' : 'Make my practice paper'}
          </Button>
          {busy && (
            <Button variant="plain" onClick={() => abort.current?.abort()}>
              Cancel
            </Button>
          )}
          {!documents.length && !busy && <span className="text-sm text-soft">Add at least one document first.</span>}
        </div>
      </section>

      {busy && <PaperProgress progress={progress} finished={papers.length} />}

      {error && (
        <p role="alert" className="rounded-control border-(length:--bw) border-line bg-bad-soft px-4 py-3 font-bold">
          {error}
        </p>
      )}

      {hasPapers && (
        <>
          {!busy && (
          <section className="panel flex flex-col gap-2 p-4 text-sm text-soft" aria-label="Summary">
            <span className="flex items-start gap-2">
              <CheckCircle weight="fill" className="mt-0.5 shrink-0 text-good" size={20} aria-hidden />
              <span>
                {many ? `Your ${papers.length} papers and their mark schemes are ready.` : 'Your paper and its mark scheme are ready.'} Each one has its own PDF and LaTeX download below.
                {record?.reused ? ` ${record.reused} ${record.reused === 1 ? 'question follows' : 'questions follow'} a past paper question closely, so ${record.reused === 1 ? 'it' : 'they'} may not be new. Press Make a new paper to try again.` : ''}
              </span>
            </span>
            <ul className="ml-7 list-disc">
              {papers.map((p, i) => {
                const marks = paperMarks(p)
                const short = p.targetMarks && Math.abs(p.targetMarks - marks) / p.targetMarks > 0.05
                return (
                  <li key={i}>
                    <span className="font-bold text-text">{many ? p.title : 'The paper'}</span>: {paperQuestions(p)} questions, {marks} marks, {formatDuration(p.durationMinutes)}.
                    {short ? ` The AI aimed for ${p.targetMarks} marks but its questions add up to ${marks}. Make a new paper if that matters.` : ''}
                  </li>
                )
              })}
            </ul>
            <p className="ml-7">{SCHEME_DISCLAIMER}</p>
            {record?.spentGbp ? <p className="ml-7">It used about {formatGbp(record.spentGbp)} of your AI allowance.</p> : null}
          </section>
          )}
          {!busy && missing && (
            <div className="panel flex flex-wrap items-center gap-3 p-4" role="status">
              <p className="min-w-60 flex-1 font-bold">
                This exam has {record?.count} papers and {papers.length === 1 ? 'only the first is' : `only ${papers.length} are`} written.
              </p>
              <Button size="sm" onClick={() => void make(true)}>
                Write paper {papers.length + 1}
              </Button>
            </div>
          )}
          {papers.map((p, i) => (
            <div key={i} className="flex flex-col gap-6">
              <PaperDocument id={`p${i}-paper`} paper={p} view="paper" fileName={many ? `${set.title}-paper-${i + 1}` : set.title} label={many ? p.title : 'The paper'} />
              <PaperDocument id={`p${i}-scheme`} paper={p} view="scheme" fileName={many ? `${set.title}-paper-${i + 1}` : set.title} label={many ? `${p.title}: mark scheme` : 'Mark scheme'} />
            </div>
          ))}
        </>
      )}

      {!hasPapers && !busy && (
        <div className="flex flex-col items-center gap-3 py-8 text-center text-soft">
          <Noodly mood="think" size={64} />
          <p className="max-w-md">Add a past paper, the course specification or some notes and press the button. You will get a fresh paper to sit under timed conditions, and a mark scheme to check it against. If the exam has a Paper 1 and a Paper 2, you get both.</p>
        </div>
      )}
    </div>
  )
}

/**
 * One finished document, the paper or its mark scheme: its pages as they will print, and its own downloads. Both are
 * shown at once so neither is missed, and each downloads without having to be switched to.
 */
function PaperDocument({ id, paper, view, fileName, label }: { id: string; paper: ExamPaperData; view: PaperView; fileName: string; label: string }) {
  const [exporting, setExporting] = useState(false)
  const [pages, setPages] = useState<number[][]>([])
  const [fontsLoaded, setFontsLoaded] = useState(0)
  const [scale, setScale] = useState(0.6)
  const scratch = useRef<HTMLDivElement>(null)
  const previewBox = useRef<HTMLDivElement>(null)
  const scheme = view === 'scheme'
  const blocks = useMemo(() => paperBlocks(paper, view), [paper, view])

  // Measure every block at the width of the page, then pack them onto pages. No AI is involved, so it reruns at once.
  useLayoutEffect(() => {
    const host = scratch.current
    if (!host || !blocks.length) return setPages([])
    host.innerHTML = ''
    const sheet = document.createElement('div')
    sheet.className = 'ep-sheet'
    sheet.style.width = `${bodyWidthMm}mm`
    host.appendChild(sheet)
    const heights = blocks.map((b) => {
      const el = document.createElement('div')
      el.className = 'ep-block'
      el.style.paddingBottom = '6pt'
      el.innerHTML = b.html
      sheet.appendChild(el)
      return el.offsetHeight
    })
    host.innerHTML = ''
    setPages(paginate(heights, blocks.map((b) => !!b.keepNext), bodyHeightMm * MM))
    // Maths fonts load on first use. Measure again once they arrive, or the pages would be packed with stand-in widths.
    if (document.fonts.status === 'loading') {
      let alive = true
      void document.fonts.ready.then(() => alive && setFontsLoaded((n) => n + 1))
      return () => {
        alive = false
      }
    }
  }, [blocks, fontsLoaded])

  // The preview pages are real A4 size, scaled down to fit the screen.
  useLayoutEffect(() => {
    const el = previewBox.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setScale(Math.min(1, e.contentRect.width / (A4.width * MM))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [pages.length])

  const latex = useMemo(() => paperToLatex(paper, view), [paper, view])
  const name = fileSafe(`${fileName}-${scheme ? 'mark-scheme' : 'practice-paper'}`)

  async function downloadPdf() {
    const sheets = Array.from(previewBox.current?.querySelectorAll<HTMLElement>('[data-ep-page]') ?? [])
    if (!sheets.length) return
    setExporting(true)
    try {
      await settle()
      const pdf = await exportPdf(sheets, undefined, { pixelRatio: 2.5, background: '#ffffff', pageWidth: 595, quality: 0.92 })
      downloadBlob(pdf, `${name}.pdf`)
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

  const title = label
  return (
    <section className="flex flex-col gap-4" aria-labelledby={`ep-${id}`}>
      <div ref={scratch} aria-hidden className="pointer-events-none fixed top-0 -left-[10000px] opacity-0" />
      <div className="panel flex flex-wrap items-center gap-3 p-4">
        <div className="min-w-60 flex-1">
          <h2 id={`ep-${id}`} className="font-display text-2xl">
            {title}
          </h2>
          <p className="text-sm text-soft">
            {scheme ? `The model answer to every question and where each mark is earned. ${SCHEME_DISCLAIMER}` : 'Sit it under timed conditions, then mark yourself with the mark scheme.'} {pages.length} {pages.length === 1 ? 'page' : 'pages'}.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="sky" size="sm" icon={<FilePdf weight="bold" />} onClick={() => void downloadPdf()} disabled={exporting || !pages.length}>
            {exporting ? 'Making PDF...' : `Download ${scheme ? 'mark scheme' : 'paper'} PDF`}
          </Button>
          <Button variant="plain" size="sm" icon={<FileText weight="bold" />} onClick={() => downloadBlob(new Blob([latex], { type: 'application/x-tex;charset=utf-8' }), `${name}.tex`)}>
            Download .tex
          </Button>
          <Button variant="plain" size="sm" icon={<Copy weight="bold" />} onClick={() => void copyLatex()}>
            Copy LaTeX
          </Button>
        </div>
      </div>

      <div ref={previewBox} className="flex flex-col gap-4">
        {pages.map((indexes, p) => (
          <div key={`${id}-${p}`} className="overflow-hidden rounded-[8px] border-(length:--bw) border-line shadow-(--sh-offset-m)" style={{ width: `calc(${A4.width}mm * ${scale})`, height: `calc(${A4.height}mm * ${scale})` }}>
            <div style={{ transform: `scale(${scale})`, transformOrigin: 'top left' }}>
              <div data-ep-page className="ep-sheet" style={{ position: 'relative', width: `${A4.width}mm`, height: `${A4.height}mm`, padding: `${A4.top}mm ${A4.right}mm ${A4.bottom}mm ${A4.left}mm`, overflow: 'hidden', background: '#fff', boxSizing: 'border-box' }} aria-label={`${title}, page ${p + 1} of ${pages.length}`}>
                {indexes.map((i) => (
                  <div key={i} style={{ paddingBottom: '6pt' }} dangerouslySetInnerHTML={{ __html: blocks[i].html }} />
                ))}
                <div style={{ position: 'absolute', left: 0, right: 0, bottom: '10mm', textAlign: 'center', fontSize: '9pt' }}>
                  Page {p + 1} of {pages.length}
                </div>
              </div>
            </div>
          </div>
        ))}
        <details className="panel p-4">
          <summary className="cursor-pointer font-bold">Show the LaTeX for the {scheme ? 'mark scheme' : 'paper'}</summary>
          <textarea readOnly value={latex} className="field mt-3 h-80 w-full font-mono text-xs" aria-label={`LaTeX source of the ${scheme ? 'mark scheme' : 'paper'}`} />
        </details>
      </div>
    </section>
  )
}

const PHASE_LABEL: Record<WriteProgress['phase'], string> = {
  planning: 'Planning the paper',
  writing: 'Writing and checking the questions',
  marking: 'Writing and checking the mark scheme',
  done: 'Finishing up',
}

/** One sentence for the button and the screen reader: which paper, and what is happening to it. */
function progressLabel(p: WriteProgress | null): string {
  if (!p) return 'Writing your paper'
  const which = p.count > 1 ? `Paper ${p.part} of ${p.count}: ` : ''
  return `${which}${PHASE_LABEL[p.phase]}`
}

/**
 * How much of the paper is left to make. Every question of the plan is a block, grouped by section: empty while it waits,
 * pulsing while it is being written, filled once it is written, and ticked once its mark scheme is done. Above them the
 * meter counts the steps, and beside it is what the paper has cost so far against the most it may.
 */
function PaperProgress({ progress, finished }: { progress: WriteProgress | null; finished: number }) {
  const questions = progress?.sections.flatMap((s) => s.questions) ?? []
  const written = questions.filter((q) => q.written).length
  const marked = questions.filter((q) => q.marked).length
  const fraction = progress && progress.total ? progress.done / progress.total : 0
  const papers = progress?.count && progress.count > 1 ? Array.from({ length: progress.count }, (_, i) => i + 1) : []
  return (
    <div className="panel flex flex-col gap-4 p-5" aria-label="Progress">
      <div className="flex items-center gap-4">
        <RamenScene size={84} />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p role="status" className="font-display text-2xl leading-tight">
            {progressLabel(progress)}...
          </p>
          <Meter value={fraction} tone="sakura" label="How much of the paper is made" />
          <p className="text-sm text-soft">
            {questions.length
              ? `${written} of ${questions.length} questions written, ${marked} marked and checked.`
              : 'Reading your documents and your notes to plan the paper.'}{' '}
            About {formatGbp(progress?.spentGbp ?? 0)} used so far. A paper and its mark scheme never use more than {Math.round(PAPER_CEILING_GBP * 100)}p.
          </p>
        </div>
      </div>

      {papers.length > 0 && (
        <ol className="flex flex-wrap gap-2" aria-label="Papers">
          {papers.map((n) => {
            const state = n <= finished ? 'done' : n === progress?.part ? 'now' : 'next'
            return (
              <li key={n} className={`rounded-full border-(length:--bw) border-line px-3 py-1 text-sm font-extrabold ${state === 'done' ? 'bg-good text-on-accent' : state === 'now' ? 'bg-sky text-on-accent' : 'bg-surface-2 text-soft'}`}>
                Paper {n}
                {state === 'done' ? ' (done)' : state === 'now' ? ' (writing)' : ''}
              </li>
            )
          })}
        </ol>
      )}

      {progress && progress.sections.length > 0 ? (
        <div className="flex flex-col gap-3" aria-hidden>
          {progress.sections.map((section, s) => (
            <div key={s} className="flex flex-col gap-1.5">
              <p className="text-xs font-extrabold tracking-wide text-soft uppercase">{section.title}</p>
              <div className="flex flex-wrap gap-1.5">
                {section.questions.map((q, i) => {
                  // Wider for a question worth more, so a long question reads as more of the paper still to come.
                  const width = Math.round(Math.min(96, 28 + q.marks * 4))
                  const tone = q.marked ? 'bg-good border-good' : q.written ? 'bg-broth border-broth' : q.busy ? 'bg-sky border-sky motion-safe:animate-pulse' : 'bg-transparent border-line/50'
                  return (
                    <span key={i} title={`${section.title}, question ${i + 1}, ${q.marks} ${q.marks === 1 ? 'mark' : 'marks'}`} className={`grid h-7 place-items-center rounded-control border-(length:--bw) text-xs font-extrabold text-on-accent ${tone}`} style={{ width }}>
                      {q.marked ? <Check size={14} weight="bold" /> : null}
                    </span>
                  )
                })}
              </div>
            </div>
          ))}
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-soft">
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded border-(length:--bw) border-line/50" /> waiting</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-sky motion-safe:animate-pulse" /> being written</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-broth" /> written</span>
            <span className="inline-flex items-center gap-1.5"><span className="size-3 rounded bg-good" /> mark scheme done</span>
          </p>
        </div>
      ) : (
        <div className="flex flex-wrap gap-1.5 motion-safe:animate-pulse" aria-hidden>
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i} className="h-7 w-14 rounded-control border-(length:--bw) border-line/40" />
          ))}
        </div>
      )}
    </div>
  )
}
