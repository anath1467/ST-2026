import { ArrowLeft, FileText, FloppyDisk, PencilSimpleLine, UploadSimple, X } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { GenerateOptions, ModeId } from '../../shared/types'
import { Button } from '../components/Button'
import { CookingLoader } from '../components/CookingLoader'
import { ModeOptions } from '../components/ModeOptions'
import { SourceFiles, type Textbook, type Transcript } from '../components/SourceFiles'
import { SubjectInput } from '../components/SubjectField'
import { toast } from '../components/Toaster'
import { cookNewSet } from '../lib/cook'
import { bySubject } from '../lib/fusion'
import { adminPages } from '../lib/adminSlides'
import { ACCEPTED_FILES, extractPages, pagesToNotes } from '../lib/extract'
import { ACCEPTED_WITH_PICTURES, canReadPictures, describeReading, isImageFile, readFileWithPictures, readingCostNote } from '../lib/readPictures'
import { MAX_PICTURE_PAGES } from '../../shared/pictures'
import { setFiles } from '../lib/accountSync'
import { isSlideFile } from '../lib/files'
import { chunkNotes } from '../lib/rooms'
import { SAMPLE_NOTES } from '../lib/sample'
import { markTemporary, setDeviceOnly } from '../lib/temporary'
import { MODES } from '../modes/registry'
import { useApp } from '../store/app'

const PICKABLE: ModeId[] = ['flashcards', 'layered', 'quiz', 'speed', 'aim', 'match', 'fillblanks', 'errors', 'jeopardy', 'summary', 'mindmap', 'podcast', 'cram']
const MIN = 50
/** The most a set stores as notes. Games use these; the cheat sheet maker uses the full text kept beside them. */
const NOTES_LIMIT = 60_000

/** A name for a set that was saved without generating anything: the file's name, or the start of the notes. */
function titleFor(fileName: string | undefined, text: string): string {
  const fromFile = fileName?.replace(/\.[^.]+$/, '').trim()
  if (fromFile) return fromFile.slice(0, 60)
  const first = text.split('\n').map((l) => l.trim()).find(Boolean) ?? ''
  return (first.length > 60 ? `${first.slice(0, 57)}...` : first) || 'Untitled notes'
}

export function NewSet() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [notes, setNotes] = useState(params.get('sample') ? SAMPLE_NOTES : '')
  const [file, setFile] = useState<{ name: string; status: string } | null>(null)
  const [fileText, setFileText] = useState('')
  // Reading the pictures in a file costs AI allowance, so it is opt-in for each upload.
  const [readPics, setReadPics] = useState(false)
  const upload = useRef<{ file: File; pages: string[] } | null>(null)
  const [instructions, setInstructions] = useState('')
  const [subject, setSubject] = useState('')
  const [subjects, setSubjects] = useState<string[]>([])
  // The course textbook and lecture transcript, kept with the set so every activity can cite them.
  const [textbook, setTextbook] = useState<Textbook>()
  const [transcript, setTranscript] = useState<Transcript>()
  const [mode, setMode] = useState<ModeId | 'slides' | 'save'>('flashcards')
  // Whether the person has picked a start themselves, so uploading a file does not override them.
  const picked = useRef(false)
  // Where an uploaded file is kept: on the account and the device, on the device only, or only until the tab is closed.
  const [keep, setKeep] = useState<'account' | 'device' | 'temporary'>('account')
  const [options, setOptions] = useState<GenerateOptions>({})
  const [cooking, setCooking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const repo = useApp((s) => s.repo)

  // Offer the subjects already in use, so one subject is not spelled two ways.
  useEffect(() => {
    let alive = true
    repo.listSets().then((sets) => alive && setSubjects(bySubject(sets).map((g) => g.subject)), () => {})
    return () => {
      alive = false
    }
  }, [repo])

  // Uploaded file text stays out of the textarea, which is only for extra notes.
  const source = [fileText, notes.trim()].filter(Boolean).join('\n\n')
  // Annotated slides only make sense for an uploaded PDF or PowerPoint.
  const hasSlides = !!file && isSlideFile(file)
  const chosen: ModeId | 'slides' | 'save' = mode === 'slides' && !hasSlides ? 'flashcards' : mode
  const length = source.replace(/\s+/g, ' ').trim().length

  const choose = (next: ModeId | 'slides' | 'save') => {
    picked.current = true
    setMode(next)
  }

  async function onFile(f: File | undefined) {
    if (!f) return
    setFile({ name: f.name, status: 'Reading file...' })
    try {
      let pages: string[]
      let reading = ''
      if (readPics && canReadPictures(f)) {
        const result = await readFileWithPictures(f, { onProgress: (done, total) => setFile({ name: f.name, status: `Reading pictures, page ${Math.min(done + 1, total)} of ${total}...` }) })
        pages = result.pages
        reading = `${describeReading(result)}. `
      } else if (isImageFile(f)) {
        throw new Error('That is a picture. Tick "Read pictures and diagrams too" and choose it again.')
      } else {
        pages = await extractPages(f)
      }
      const text = pagesToNotes(pages)
      upload.current = { file: f, pages }
      setFileText(text)
      const skipped = adminPages(pages).size
      setFile({ name: f.name, status: `${reading}${text.length.toLocaleString()} characters ready${skipped ? `, ${skipped} admin ${skipped === 1 ? 'slide' : 'slides'} skipped` : ''}` })
      // An upload does not have to be generated from. Unless they chose, start from just saving it.
      if (!picked.current) setMode('save')
    } catch (err) {
      setFile(null)
      setFileText('')
      upload.current = null
      toast((err as Error).message || 'Could not read that file.', 'bad')
    }
  }

  /** Keeps the uploaded file, textbook and transcript with the set, and marks them temporary if that was chosen. */
  async function attachUpload(setId: string) {
    // Marked first: material kept off the account is never sent to it, and saving it would start sending it.
    if (keep === 'temporary') markTemporary(setId)
    else if (keep === 'device') setDeviceOnly(setId, true)
    const extras = { textbook, transcript }
    const failed = () => toast('Could not keep a copy of the files on this device.', 'bad')
    if (upload.current) {
      const { file: f, pages } = upload.current
      await setFiles.put({ setId, name: f.name, type: f.type, blob: f, pages, ...extras }).catch(failed)
    } else if (source.length > NOTES_LIMIT || textbook || transcript) {
      // A set's notes stop at 60,000 characters, which is all the games use. The cheat sheet maker reads the whole
      // course, so when pasted notes are longer than that, the full text is kept alongside, split into pages. Notes
      // that only have a textbook or transcript with them are kept as a small file so those have somewhere to live.
      const full = source.trim()
      const long = full.length > NOTES_LIMIT
      await setFiles
        .put({ setId, name: long ? 'Full notes.txt' : 'Notes.txt', type: 'text/plain', blob: new Blob([full], { type: 'text/plain' }), pages: long ? chunkNotes(full, 6000) : [], ...extras })
        .catch(() => toast(long ? 'Could not keep the full text on this device, so cheat sheets will only see the first 60,000 characters.' : 'Could not keep the textbook and transcript on this device.', 'bad'))
    }
  }

  async function cook() {
    if (chosen === 'save') {
      // Nothing is generated: the set and its file are kept, and games can be made from its page later.
      setError(null)
      setCooking(true)
      try {
        const set = await useApp.getState().repo.createSet({ title: titleFor(upload.current?.file.name, source), notes: source.slice(0, NOTES_LIMIT), instructions: instructions.trim() || undefined, subject: subject.trim() || undefined })
        await attachUpload(set.id)
        toast(keep !== 'temporary' || !upload.current ? 'Study set saved.' : 'Study set saved until you close Noodle.', 'good')
        navigate(`/app/set/${set.id}`, { replace: true })
      } catch (err) {
        setError((err as Error).message)
        setCooking(false)
      }
      return
    }
    if (length < MIN) {
      setError(`Add a bit more. Noodle needs at least ${MIN} characters of notes.`)
      return
    }
    setError(null)
    setCooking(true)
    controller.current = new AbortController()
    try {
      if (chosen === 'slides') {
        // No AI call yet: keep the set and the file, then annotate on the slides page where the style is chosen.
        if (!upload.current) throw new Error('Upload a PDF or PowerPoint first.')
        const { file: f } = upload.current
        const set = await useApp.getState().repo.createSet({ title: f.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Lecture slides', notes: source.slice(0, NOTES_LIMIT), instructions: instructions.trim() || undefined, subject: subject.trim() || undefined })
        await attachUpload(set.id)
        navigate(`/app/set/${set.id}/slides`, { replace: true })
        return
      }
      const { set } = await cookNewSet(source, instructions.trim(), chosen, options, controller.current.signal, subject.trim() || undefined)
      await attachUpload(set.id)
      navigate(`/app/set/${set.id}/play/${chosen}`, { replace: true })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message)
      setCooking(false)
    }
  }

  if (cooking) {
    return (
      <CookingLoader
        what={chosen === 'slides' ? 'your slides' : chosen === 'save' ? 'your study set' : MODES[chosen].name}
        onCancel={() => {
          controller.current?.abort()
          setCooking(false)
        }}
      />
    )
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <div>
        <Link to="/app" className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Home
        </Link>
        <h1 className="mt-3 font-display text-4xl md:text-5xl">New study set</h1>
        <p className="mt-2 text-lg text-soft">Paste your notes or upload a file. Noodle only uses what you give it.</p>
      </div>

      <section className="panel flex flex-col gap-5 p-5 md:p-6" aria-label="Your notes">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="notes" className="font-extrabold">
              {file ? (
                <>
                  Extra notes <span className="font-normal text-soft">(optional)</span>
                </>
              ) : (
                'Notes'
              )}
            </label>
            <div className="flex gap-2">
              {!notes && !file && (
                <Button variant="plain" size="sm" onClick={() => setNotes(SAMPLE_NOTES)}>
                  Use sample notes
                </Button>
              )}
              <Button variant="sky" size="sm" icon={<UploadSimple weight="bold" />} onClick={() => fileInput.current?.click()}>
                Upload file
              </Button>
              <input ref={fileInput} type="file" accept={readPics ? ACCEPTED_WITH_PICTURES : ACCEPTED_FILES} className="hidden" onChange={(e) => onFile(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1 size-4 shrink-0" checked={readPics} onChange={(e) => setReadPics(e.target.checked)} />
            <span>
              <span className="font-bold">Read pictures and diagrams too.</span>{' '}
              <span className="text-soft">
                For scanned notes, photos of pages and PDFs with diagrams. {readingCostNote()} Up to {MAX_PICTURE_PAGES} pages are read. PowerPoint files keep their text only. Tick it before you upload.
              </span>
            </span>
          </label>
          {file && (
            <div className="inset flex items-center gap-3 px-4 py-3">
              <FileText size={28} weight="duotone" className="text-sky" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{file.name}</p>
                <p className="text-sm text-soft">{file.status}</p>
              </div>
              <button
                type="button"
                aria-label="Remove file"
                className="grid size-9 place-items-center rounded-full border-(length:--bw) border-line bg-surface"
                onClick={() => {
                  setFile(null)
                  setFileText('')
                  upload.current = null
                }}
              >
                <X weight="bold" />
              </button>
            </div>
          )}
          <textarea
            id="notes"
            className={`field resize-y ${file ? 'min-h-32' : 'min-h-56'}`}
            placeholder={file ? 'Add anything else Noodle should know, like extra context or what you want to learn from this file...' : 'Paste lecture notes, a textbook section or your own summary...'}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            aria-describedby="notes-help"
          />
          <p id="notes-help" className={`text-sm ${length > 0 && length < MIN ? 'text-bad' : 'text-soft'}`}>
            {length === 0 ? 'Supports .txt, .md, .csv, PowerPoint (.pptx) and PDF with selectable text.' : length < MIN ? `${MIN - length} more characters needed.` : `${length.toLocaleString()} characters${length > NOTES_LIMIT ? '. Games use the first 60,000; cheat sheets read all of it.' : ''}`}
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="instructions" className="font-extrabold">
            Anything to focus on? <span className="font-normal text-soft">(optional)</span>
          </label>
          <input id="instructions" className="field" placeholder="For example: focus on the Calvin cycle, explain it like I'm new" value={instructions} onChange={(e) => setInstructions(e.target.value)} />
        </div>

        <div className="flex flex-col gap-2">
          <label htmlFor="subject" className="font-extrabold">
            Subject <span className="font-normal text-soft">(optional)</span>
          </label>
          <SubjectInput id="subject" value={subject} onChange={setSubject} suggestions={subjects} />
          <p className="text-sm text-soft">Sets with the same subject can be fused into questions that mix their topics.</p>
        </div>
      </section>

      <section className="panel flex flex-col gap-4 p-5 md:p-6" aria-labelledby="sources-title">
        <div>
          <h2 id="sources-title" className="font-display text-2xl">
            Textbook and lecture <span className="font-sans text-base font-normal text-soft">(optional)</span>
          </h2>
          <p className="mt-1 text-soft">Add the course textbook and a lecture transcript and Noodle cites where each answer is covered, like Slide 12, Textbook p. 42 or Lecture 23:10, in every game and summary.</p>
        </div>
        <SourceFiles textbook={textbook} transcript={transcript} onTextbook={setTextbook} onTranscript={setTranscript} />
      </section>

      <section className="flex flex-col gap-4" aria-labelledby="first-title">
        <h2 id="first-title" className="font-display text-3xl">
          Start with
        </h2>
        <div role="radiogroup" aria-labelledby="first-title" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <button
            type="button"
            role="radio"
            aria-checked={chosen === 'save'}
            onClick={() => choose('save')}
            className={`relative isolate flex min-h-24 flex-col items-start gap-2 overflow-hidden rounded-control border-(length:--bw) border-line p-3 text-left transition-[transform,box-shadow,background-color] duration-150 ${chosen === 'save' ? 'text-on-accent shadow-(--sh-offset-m) -translate-y-0.5' : 'bg-surface hover:bg-surface-2'}`}
          >
            {chosen === 'save' && <motion.span layoutId="mode-pick" className="absolute inset-0 -z-10 bg-broth" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <FloppyDisk size={26} weight={chosen === 'save' ? 'fill' : 'bold'} aria-hidden />
            <span className="font-extrabold leading-tight">Just save it</span>
          </button>
          {hasSlides && (
            <button
              type="button"
              role="radio"
              aria-checked={chosen === 'slides'}
              onClick={() => choose('slides')}
              className={`relative isolate flex min-h-24 flex-col items-start gap-2 overflow-hidden rounded-control border-(length:--bw) border-line p-3 text-left transition-[transform,box-shadow,background-color] duration-150 ${chosen === 'slides' ? 'text-on-accent shadow-(--sh-offset-m) -translate-y-0.5' : 'bg-surface hover:bg-surface-2'}`}
            >
              {chosen === 'slides' && <motion.span layoutId="mode-pick" className="absolute inset-0 -z-10 bg-broth" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <PencilSimpleLine size={26} weight={chosen === 'slides' ? 'fill' : 'bold'} aria-hidden />
              <span className="font-extrabold leading-tight">Annotated slides</span>
            </button>
          )}
          {PICKABLE.map((id) => {
            const m = MODES[id]
            const on = id === chosen
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  choose(id)
                  setOptions({})
                }}
                className={`relative isolate flex min-h-24 flex-col items-start gap-2 overflow-hidden rounded-control border-(length:--bw) border-line p-3 text-left transition-[transform,box-shadow,background-color] duration-150 ${on ? 'text-on-accent shadow-(--sh-offset-m) -translate-y-0.5' : 'bg-surface hover:bg-surface-2'}`}
              >
                {on && <motion.span layoutId="mode-pick" className="absolute inset-0 -z-10 bg-broth" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <m.icon size={26} weight={on ? 'fill' : 'bold'} aria-hidden />
                <span className="font-extrabold leading-tight">{m.name}</span>
              </button>
            )
          })}
        </div>
        <p className="text-soft">
          {chosen === 'save'
            ? 'Keeps your notes and file as a study set without generating anything. Open it later and pick a game, summary or anything else from its page.'
            : chosen === 'slides'
              ? 'Every slide as a printout with key points inked around it. You pick the detail on the next screen. A textbook or lecture transcript added above is cited on each slide.'
              : MODES[chosen].blurb}
        </p>
        {chosen !== 'slides' && chosen !== 'save' && <ModeOptions mode={chosen} value={options} onChange={setOptions} />}
      </section>

      {(file || textbook || transcript) && (
        <section className="flex flex-col gap-3" aria-labelledby="keep-title">
          <h2 id="keep-title" className="font-display text-3xl">
            Your upload
          </h2>
          <div role="radiogroup" aria-labelledby="keep-title" className="grid gap-3 sm:grid-cols-3">
            {([
              { value: 'account', title: 'Keep it for later', text: 'The study set and your files stay until you delete them, and open on every device you sign in on.' },
              { value: 'device', title: 'Keep it on this device only', text: 'Your file, annotations, textbook, transcript, cheat sheet and exam papers are never sent to your account. The notes and activities still are.' },
              { value: 'temporary', title: 'Delete when I leave', text: 'The set, its files and anything made from it are removed once you close Noodle. You can keep it from the set page first.' },
            ] as const).map((o) => (
              <button
                key={o.title}
                type="button"
                role="radio"
                aria-checked={keep === o.value}
                onClick={() => setKeep(o.value)}
                className={`flex flex-col items-start gap-1 rounded-control border-(length:--bw) border-line p-4 text-left transition-colors ${keep === o.value ? 'bg-good-soft shadow-(--sh-offset-m)' : 'bg-surface hover:bg-surface-2'}`}
              >
                <span className="font-extrabold">{o.title}</span>
                <span className="text-sm text-soft">{o.text}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {error && (
        <p role="alert" className="rounded-control border-(length:--bw) border-line bg-bad-soft px-4 py-3 font-bold">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <Button size="lg" onClick={cook} disabled={length === 0}>
          {chosen === 'slides' ? 'Open my slides' : chosen === 'save' ? 'Save study set' : 'Cook it'}
        </Button>
      </div>
    </div>
  )
}
