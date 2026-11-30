import 'katex/dist/katex.min.css'
import { CheckCircle, ClipboardText, GraduationCap, ImageSquare, Lightbulb, Warning, X } from '@phosphor-icons/react'
import { memo, useEffect, useRef, useState } from 'react'
import { TUTOR_HISTORY, TUTOR_SUBJECTS, isTutorSubject } from '../../shared/tutor'
import { tutorHint } from '../lib/api'
import type { Stroke } from '../lib/ink'
import { imageFile, renderWork, shrinkImage } from '../lib/tutorImage'
import { tutorHtml } from '../lib/tutorText'
import { createWorkRenderer } from '../lib/tutorWork'
import { useSettings } from '../store/settings'
import { useTutor } from '../store/tutor'
import { Button } from './Button'
import { toast } from './Toaster'

const PILL =
  'inline-flex min-h-10 items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 text-sm font-extrabold shadow-(--sh-offset-s) hover:bg-surface-2'

/** Everything the tutor says is set the way LaTeX would set it: formulas by KaTeX, words in its serif face. */
const LATEX_FONT = { fontFamily: "'KaTeX_Main', 'Latin Modern Roman', 'Times New Roman', serif" } as const

const Tex = memo(function Tex({ text, className = '' }: { text: string; className?: string }) {
  return <div className={`text-[1.05rem] leading-relaxed ${className}`} style={LATEX_FONT} dangerouslySetInnerHTML={{ __html: tutorHtml(text) }} />
})

/** The board's button that shows and hides the tutor. */
export function TutorToggle() {
  const open = useTutor((s) => s.open)
  const setOpen = useTutor((s) => s.setOpen)
  return (
    <button type="button" aria-pressed={open} onClick={() => setOpen(!open)} className={PILL}>
      <GraduationCap size={18} weight="bold" aria-hidden /> Personal tutor
    </button>
  )
}

// The tutor looks over the student's shoulder: a while after they stop writing, if enough new marks have appeared, and
// never more often than this, so it costs little and does not interrupt a thought.
const WATCH_IDLE_MS = 15_000
const WATCH_GAP_MS = 15_000
const WATCH_BACKOFF_MS = 120_000
const WATCH_MIN_MARKS = 4
const WATCH_MAX_RUNS = 8

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)
}

/**
 * A personal tutor on the whiteboard. Paste a picture of a question, which lands on the board, work it out beside it
 * with the pen, and press Hint when stuck. The tutor sees the question and what the student has drawn, and explains
 * the next move without giving the answer, in the way that suits the subject. `strokes` are the student's own marks.
 */
export function PersonalTutor({ strokes }: { strokes: Stroke[] }) {
  const open = useTutor((s) => s.open)
  const question = useTutor((s) => s.question)
  const hints = useTutor((s) => s.hints)
  const ignore = useTutor((s) => s.ignore)
  const subject = useTutor((s) => s.subject)
  const revision = useTutor((s) => s.revision)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const watchOn = useSettings((s) => s.tutorWatch)
  const scroller = useRef<HTMLDivElement>(null)
  const file = useRef<HTMLInputElement>(null)
  const controller = useRef<AbortController | null>(null)
  const watchController = useRef<AbortController | null>(null)
  const importId = useRef(0)
  const [workImage] = useState(() => createWorkRenderer(renderWork))
  // Which question was looked at, how many marks were seen, when, and how many looks it has had.
  const looked = useRef({ image: '', marks: 0, at: 0, runs: 0 })
  const latest = useRef({ strokes, ignore, busy })
  latest.current = { strokes, ignore, busy }

  /** Takes a pasted or chosen picture as the question. */
  async function take(blob: Blob) {
    const id = ++importId.current
    const revision = useTutor.getState().revision
    controller.current?.abort()
    controller.current = null
    watchController.current?.abort()
    setBusy(false)
    try {
      const { dataUrl, w, h } = await shrinkImage(blob)
      if (id !== importId.current || revision !== useTutor.getState().revision) return
      useTutor.getState().setQuestion(dataUrl, w / h, latest.current.strokes.map((s) => s.id))
      setError(null)
      setNote(null)
      setBusy(false)
    } catch (err) {
      if (id !== importId.current || revision !== useTutor.getState().revision) return
      toast((err as Error).message || 'That picture could not be read.', 'bad')
    }
  }
  const takeRef = useRef(take)
  takeRef.current = take

  // Ctrl+V anywhere on the page, unless the paste is going into a text box.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (isTyping(e.target)) return
      const picture = imageFile(e.clipboardData)
      if (!picture) return
      e.preventDefault()
      void takeRef.current(picture)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  useEffect(
    () => () => {
      importId.current++
      controller.current?.abort()
      watchController.current?.abort()
    },
    [],
  )

  useEffect(() => {
    controller.current?.abort()
    controller.current = null
    watchController.current?.abort()
    watchController.current = null
    looked.current = { image: '', marks: 0, at: 0, runs: 0 }
    setBusy(false)
    setError(null)
    setNote(null)
  }, [revision])

  useEffect(() => {
    if (!open || !watchOn) watchController.current?.abort()
  }, [open, watchOn])

  /** Looks at the working without being asked, and speaks up only if the tutor judges it is heading the wrong way. */
  async function lookOver() {
    const state = useTutor.getState()
    const q = state.question
    const seen = looked.current
    if (!q || controller.current || watchController.current || !state.open || !useSettings.getState().tutorWatch || seen.runs >= WATCH_MAX_RUNS) return
    const skip = new Set(latest.current.ignore)
    const marks = latest.current.strokes.filter((s) => !skip.has(s.id))
    const snapshot = latest.current.strokes
    const work = workImage(snapshot, latest.current.ignore)
    if (!work) return
    Object.assign(seen, { marks: marks.length, at: Date.now(), runs: seen.runs + 1 })
    const watcher = new AbortController()
    watchController.current = watcher
    try {
      const reply = await tutorHint({ subject: state.subject, question: q.image, work, watch: true, hints: state.hints.map((h) => h.hint).slice(-TUTOR_HISTORY) }, watcher.signal)
      if (watcher.signal.aborted || useTutor.getState().revision !== state.revision || latest.current.strokes !== snapshot) return
      if (reply.ok && reply.offTrack && reply.hint) state.addHint(reply, 'unasked', state.revision)
    } catch (err) {
      // Nobody asked, so a failure is not worth showing. Wait a while before trying again.
      if ((err as Error).name !== 'AbortError') seen.at = Date.now() + WATCH_BACKOFF_MS
    } finally {
      if (watchController.current === watcher) watchController.current = null
    }
  }

  // Look over the working once the student has paused and written something new since last time.
  const questionImage = question?.image
  useEffect(() => {
    if (!open || !watchOn || !questionImage || busy) return
    if (looked.current.image !== questionImage) looked.current = { image: questionImage, marks: 0, at: 0, runs: 0 }
    const seen = looked.current
    const skip = new Set(ignore)
    const marks = strokes.filter((s) => !skip.has(s.id)).length
    // Rubbing something out lowers the count, so it is looked at again from there.
    if (marks < seen.marks) seen.marks = marks
    if (marks < seen.marks + WATCH_MIN_MARKS || seen.runs >= WATCH_MAX_RUNS) return
    const wait = Math.max(WATCH_IDLE_MS, seen.at + WATCH_GAP_MS - Date.now())
    const timer = window.setTimeout(() => void lookOver(), wait)
    return () => window.clearTimeout(timer)
    // lookOver reads everything else from refs and the store when it runs.
  }, [strokes, ignore, open, watchOn, questionImage, busy, revision])

  // The newest hint scrolls into view.
  useEffect(() => {
    if (hints.length) scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [hints.length])

  async function fromClipboard() {
    try {
      for (const item of await navigator.clipboard.read()) {
        const type = item.types.find((t) => t.startsWith('image/'))
        if (type) return void (await take(await item.getType(type)))
      }
      toast('There is no picture on the clipboard. Copy the question first.', 'info')
    } catch {
      // Some browsers do not let a page read the clipboard on a button press.
      toast('Your browser would not let Noodle read the clipboard. Press Ctrl+V on the page, or choose a file.', 'info')
    }
  }

  async function askHint(answer = false) {
    const state = useTutor.getState()
    if (!state.question || controller.current) return
    watchController.current?.abort()
    setBusy(true)
    setError(null)
    setNote(null)
    controller.current = new AbortController()
    const { signal } = controller.current
    try {
      // Only what was drawn since this question was pasted counts as working on it.
      const work = workImage(latest.current.strokes, latest.current.ignore)
      const reply = await tutorHint({ subject: state.subject, question: state.question.image, work: work ?? undefined, hints: state.hints.map((h) => h.hint).slice(-TUTOR_HISTORY), answer: answer || undefined }, signal)
      // A new question may have been pasted while the tutor was thinking.
      if (signal.aborted || useTutor.getState().revision !== state.revision) return
      if (reply.ok) state.addHint(reply, answer ? 'answer' : undefined, state.revision)
      else setNote(reply.hint)
    } catch (err) {
      if (signal.aborted || useTutor.getState().revision !== state.revision || (err as Error).name === 'AbortError') return
      setError((err as Error).message || 'The tutor could not answer. Try again.')
    } finally {
      if (controller.current?.signal === signal) {
        controller.current = null
        setBusy(false)
      }
    }
  }

  if (!open) return null

  return (
    <section
      data-board-ui
      aria-label="Personal tutor"
      className="pointer-events-auto absolute right-3 top-16 flex max-h-[calc(100%-5rem)] w-[min(24rem,calc(100%-1.5rem))] flex-col overflow-hidden rounded-[20px] border-(length:--bw) border-line bg-surface shadow-(--sh-offset-m)"
    >
      <div className="flex shrink-0 flex-col gap-3 p-4 pb-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-2xl">Personal tutor</h2>
          <button type="button" aria-label="Hide the personal tutor" className="grid size-9 place-items-center rounded-full hover:bg-surface-2" onClick={() => useTutor.getState().setOpen(false)}>
            <X size={20} weight="bold" aria-hidden />
          </button>
        </div>

        <label className="flex items-center gap-2">
          <span className="text-sm font-bold text-soft">Subject</span>
          <select
            className="field min-h-10 flex-1 py-1 text-sm"
            value={subject}
            onChange={(e) => isTutorSubject(e.target.value) && useTutor.getState().setSubject(e.target.value)}
          >
            {TUTOR_SUBJECTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>

        <div className="flex items-center justify-between gap-3">
          <div id="watch-label" className="min-w-0">
            <p className="text-sm font-bold">Tutor can step in</p>
            <p id="watch-help" className="text-xs text-soft">
              {watchOn ? 'When you pause, it checks your working and speaks up if you head the wrong way.' : 'Off. The tutor only answers when you press a button.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={watchOn}
            aria-labelledby="watch-label"
            aria-describedby="watch-help watch-usage"
            onClick={() => {
              const next = !watchOn
              useSettings.getState().setTutorWatch(next)
              // Turning it off also drops a check that is already on its way.
              if (!next) watchController.current?.abort()
            }}
            className={`relative h-7 w-12 shrink-0 rounded-full border-(length:--bw) border-line transition-colors ${watchOn ? 'bg-good' : 'bg-surface-2'}`}
          >
            <span className={`absolute top-0.5 size-5 rounded-full border-2 border-line bg-surface transition-[left] ${watchOn ? 'left-[1.45rem]' : 'left-0.5'}`} />
          </button>
        </div>

        <p id="watch-usage" className="flex items-start gap-2 rounded-xl border border-lantern p-2 text-xs text-soft">
          <Warning size={18} weight="fill" className="shrink-0 text-lantern" aria-hidden />
          <span><strong className="text-text">High AI usage.</strong> Automatic checks can run every 15 seconds, and possible mistakes need a second check. This can use up your AI allowance quickly. Turn this off to save usage and ask for hints when needed.</span>
        </p>

        <input
          ref={file}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const picked = e.target.files?.[0]
            e.target.value = ''
            if (picked) void take(picked)
          }}
        />

        {question ? (
          <div className="flex flex-wrap gap-2">
            <Button icon={<Lightbulb weight="fill" />} onClick={() => void askHint()} disabled={busy}>
              {busy ? 'Thinking...' : hints.length ? 'Another hint' : 'Hint'}
            </Button>
            {hints.length > 0 && (
              <Button size="sm" variant="plain" onClick={() => void askHint(true)} disabled={busy}>
                Show the answer
              </Button>
            )}
            <Button size="sm" variant="plain" icon={<ImageSquare weight="bold" />} onClick={() => file.current?.click()}>
              New question
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" icon={<ClipboardText weight="bold" />} onClick={() => void fromClipboard()}>
              Paste from clipboard
            </Button>
            <Button size="sm" variant="plain" icon={<ImageSquare weight="bold" />} onClick={() => file.current?.click()}>
              Choose a picture
            </Button>
          </div>
        )}
      </div>

      {/* Only this part scrolls, so the buttons above stay in reach however long the hints get. */}
      <div ref={scroller} data-board-scroll className="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain border-t-2 border-line/30 px-4 py-3">
        {!question ? (
          <p className="text-soft">Copy a question as a picture (a screenshot or a photo works), then press Ctrl+V. It appears on the board. Work it out beside it with the pen, and press Hint when you are stuck. The tutor explains the next move without giving the answer. If your working starts heading the wrong way, it speaks up.</p>
        ) : (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-soft">The question is on the board. Drag its title bar to move it, or the corner to make it bigger.</p>
            {question.read && (
              <div>
                <p className="text-sm font-bold text-soft">Read as</p>
                <Tex text={question.read} />
              </div>
            )}

            {error && (
              <p role="alert" className="rounded-control border-(length:--bw) border-line bg-bad-soft px-3 py-2 text-sm font-bold">
                {error}
              </p>
            )}
            {note && (
              <div role="status" className="rounded-control border-(length:--bw) border-line bg-surface-2 px-3 py-2">
                <Tex text={note} />
              </div>
            )}

            {hints.length > 0 && (
              <ol aria-live="polite" className="flex flex-col gap-2">
                {hints.map((h, i) => (
                  <li key={h.id} className="rounded-small border-2 border-line bg-surface-2 p-3">
                    <p className="font-bold">{h.kind === 'answer' ? 'Answer' : h.kind === 'unasked' ? 'The tutor stepped in' : `Hint ${i + 1}`}</p>
                    {h.offTrack && (
                      <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-bold text-bad">
                        <Warning size={18} weight="fill" aria-hidden /> {h.kind === 'unasked' ? 'Check this step.' : 'Your working is heading the wrong way.'}
                      </p>
                    )}
                    {h.progress && <Tex text={h.progress} className="mt-1 text-soft" />}
                    <Tex text={h.hint} className="mt-1" />
                    {h.solved && (
                      <p className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-good">
                        <CheckCircle size={18} weight="fill" aria-hidden /> Your working looks finished. Check it against the question.
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <p className="text-xs text-soft">Hints look at the question and at what you have drawn on the board since you pasted it. Show the answer works the whole question through when you do not want more hints.</p>
          </div>
        )}
      </div>
    </section>
  )
}
