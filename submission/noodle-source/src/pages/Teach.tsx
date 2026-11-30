import { ArrowLeft, Check, PaperPlaneRight, Warning } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { Content, TeachReply, TeachTurn } from '../../shared/types'
import { Button, ButtonLink } from '../components/Button'
import { Chip } from '../components/Chip'
import { Meter } from '../components/Meter'
import { Noodly, type NoodlyMood } from '../components/Noodly'
import { SessionComplete } from '../components/SessionComplete'
import { toast } from '../components/Toaster'
import { teachNoodly } from '../lib/api'
import type { StudySet } from '../lib/repo/types'
import { sfx } from '../lib/sound'
import { shuffle } from '../lib/util'
import { useApp, type AwardResult } from '../store/app'

/** How many times the student explains before Noodly gives a verdict. Each one is a request, and those are rationed. */
const MAX_ROUNDS = 5

const greeting = (concept: string) => `Hi! I'm Noodly. I have never heard of "${concept}" before. Can you explain it to me like I'm brand new?`

function moodFor(understanding: number, busy: boolean): NoodlyMood {
  if (busy) return 'think'
  if (understanding >= 85) return 'cheer'
  if (understanding >= 60) return 'happy'
  if (understanding >= 30) return 'think'
  return 'sad'
}

/** Terms from whatever has already been cooked for this set, to offer as things to teach. */
function conceptsFrom(generations: { mode: string; content: unknown }[]): string[] {
  const found: string[] = []
  for (const g of generations) {
    if (g.mode === 'flashcards') found.push(...(g.content as Content<'flashcards'>).cards.map((c) => c.front))
    else if (g.mode === 'layered') found.push(...(g.content as Content<'layered'>).cards.map((c) => c.term))
    else if (g.mode === 'match') found.push(...(g.content as Content<'match'>).pairs.map((p) => p.term))
    else if (g.mode === 'summary') found.push(...(g.content as Content<'summary'>).keyTerms.map((p) => p.term))
  }
  const seen = new Set<string>()
  return found.filter((t) => {
    const key = t.trim().toLowerCase()
    if (!key || key.length > 60 || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function xpFor(reply: TeachReply) {
  return Math.round(reply.understanding * 0.6) + (reply.understanding >= 80 ? 10 : 0)
}

function Bubble({ turn, mood }: { turn: TeachTurn; mood?: NoodlyMood }) {
  const mine = turn.role === 'you'
  return (
    <motion.li initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 380, damping: 28 }} className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
      {!mine && (
        <span className="shrink-0">
          <Noodly mood={mood ?? 'idle'} size={44} />
        </span>
      )}
      <p
        className={`max-w-[85%] whitespace-pre-line rounded-[20px] border-(length:--bw) border-line px-4 py-3 text-lg leading-snug font-semibold ${mine ? 'rounded-br-md bg-sky text-on-accent' : 'rounded-bl-md bg-surface'}`}
      >
        <span className="sr-only">{mine ? 'You: ' : 'Noodly: '}</span>
        {turn.text}
      </p>
    </motion.li>
  )
}

function Recap({ reply, xp, onCollect, busy }: { reply: TeachReply; xp: number; onCollect: () => void; busy: boolean }) {
  return (
    <motion.section initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }} className="panel flex flex-col gap-5 p-6" aria-label="How your explanation went">
      <div className="flex flex-wrap items-center gap-4">
        <span className="font-display text-6xl leading-none tabular">{reply.understanding}%</span>
        <div className="min-w-48 flex-1">
          <h2 className="font-display text-3xl">{reply.understanding >= 80 ? 'Noodly gets it!' : reply.understanding >= 50 ? 'Noodly mostly gets it' : 'Noodly is still lost'}</h2>
          <p className="text-soft">That is how much of the idea in your notes came across.</p>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {reply.strengths.length > 0 && (
          <div className="inset flex flex-col gap-2 p-4">
            <h3 className="font-display text-xl">You explained well</h3>
            <ul className="flex flex-col gap-1.5">
              {reply.strengths.map((s, i) => (
                <li key={i} className="flex items-start gap-2 font-semibold">
                  <Check size={20} weight="bold" className="mt-0.5 shrink-0 text-good" aria-hidden />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
        {reply.gaps.length > 0 && (
          <div className="inset flex flex-col gap-2 p-4">
            <h3 className="font-display text-xl">Still missing</h3>
            <ul className="flex flex-col gap-1.5">
              {reply.gaps.map((s, i) => (
                <li key={i} className="flex items-start gap-2 font-semibold">
                  <Warning size={20} weight="bold" className="mt-0.5 shrink-0 text-broth" aria-hidden />
                  {s}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {reply.mistakes.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="font-display text-xl">Check these against your notes</h3>
          <ul className="flex flex-col gap-2">
            {reply.mistakes.map((m, i) => (
              <li key={i} className="rounded-control border-(length:--bw) border-line bg-bad-soft p-3">
                <p className="font-semibold">
                  <span className="text-soft">You said: </span>
                  {m.said}
                </p>
                <p className="font-bold">
                  <span className="text-soft">The notes say: </span>
                  {m.fix}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={onCollect} disabled={busy}>
          {xp > 0 ? `Collect ${xp} XP` : 'Finish'}
        </Button>
      </div>
    </motion.section>
  )
}

export function Teach() {
  const { setId = '' } = useParams()
  const navigate = useNavigate()
  const repo = useApp((s) => s.repo)
  const award = useApp((s) => s.award)
  const reduce = useReducedMotionConfig()

  const [set, setSet] = useState<StudySet | null | undefined>(undefined)
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [concept, setConcept] = useState('')
  const [started, setStarted] = useState(false)
  const [turns, setTurns] = useState<TeachTurn[]>([])
  const [draft, setDraft] = useState('')
  const [latest, setLatest] = useState<TeachReply | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [collecting, setCollecting] = useState(false)
  const [complete, setComplete] = useState<{ xp: number; result: AwardResult | null; understanding: number } | null>(null)
  const controller = useRef<AbortController | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    Promise.all([repo.getSet(setId), repo.listGenerations(setId)])
      .then(([s, g]) => {
        if (!alive) return
        setSet(s)
        setSuggestions(shuffle(conceptsFrom(g)).slice(0, 8))
      })
      .catch(() => alive && setSet(null))
    return () => {
      alive = false
      controller.current?.abort()
    }
  }, [repo, setId])

  const rounds = useMemo(() => turns.filter((t) => t.role === 'you').length, [turns])
  const understanding = latest?.understanding ?? 0

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'end' })
  }, [turns.length, busy, latest, reduce])

  function start(chosen: string) {
    const c = chosen.trim()
    if (!c) return
    setConcept(c)
    setTurns([{ role: 'noodly', text: greeting(c) }])
    setLatest(null)
    setDraft('')
    setError(null)
    setStarted(true)
  }

  async function send(wrapUp = false) {
    const text = draft.trim()
    if (busy || !set) return
    // Every reply already carries the feedback so far, so stopping with nothing new to say needs no request.
    if (!text && wrapUp && latest) {
      setLatest({ ...latest, done: true })
      return
    }
    if (!text) return
    const next: TeachTurn[] = [...turns, { role: 'you', text }]
    setBusy(true)
    setError(null)
    controller.current?.abort()
    controller.current = new AbortController()
    try {
      const last = next.filter((t) => t.role === 'you').length >= MAX_ROUNDS
      const reply = await teachNoodly({ concept, notes: set.notes, turns: next, wrapUp: wrapUp || last }, controller.current.signal)
      sfx.tap()
      setTurns([...next, { role: 'noodly', text: reply.reply }])
      setDraft('')
      setLatest({ ...reply, done: reply.done || last })
    } catch (err) {
      if ((err as Error).name === 'AbortError') return
      // The student's words stay in the box so nothing they wrote is lost.
      setError((err as Error).message || 'Noodly could not answer. Try again.')
    } finally {
      setBusy(false)
    }
  }

  async function collect() {
    if (!latest) return
    setCollecting(true)
    const xp = xpFor(latest)
    try {
      const result = xp > 0 ? await award(xp, 'teach', setId) : null
      setComplete({ xp, result, understanding: latest.understanding })
    } catch (err) {
      toast((err as Error).message || 'Could not save your XP.', 'bad')
    } finally {
      setCollecting(false)
    }
  }

  function again() {
    setStarted(false)
    setTurns([])
    setLatest(null)
    setComplete(null)
    setConcept('')
    setDraft('')
  }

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

  if (complete) {
    return (
      <SessionComplete
        headline={`Noodly understood ${complete.understanding}% of "${concept}"`}
        detail={complete.understanding >= 80 ? 'If you can teach it, you know it.' : 'Read the notes on the parts you missed, then teach it again.'}
        xp={complete.xp}
        result={complete.result}
        onAgain={again}
        onDone={() => navigate(`/app/set/${setId}`)}
      />
    )
  }

  const back = (
    <Link to={`/app/set/${setId}`} className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
      <ArrowLeft weight="bold" /> {set.title}
    </Link>
  )

  if (!started) {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6">
        {back}
        <div className="panel flex flex-col gap-6 p-6 md:p-8">
          <div className="flex items-center gap-4">
            <Noodly mood="think" size={88} />
            <div>
              <h1 className="font-display text-4xl md:text-5xl">Teach Noodly</h1>
              <p className="mt-1 text-lg text-soft">Explain a concept in your own words. Noodly plays a confused student and keeps asking until it makes sense.</p>
            </div>
          </div>

          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              start(concept)
            }}
          >
            <label htmlFor="concept" className="font-bold">
              What will you teach?
            </label>
            <input id="concept" className="field" value={concept} maxLength={120} placeholder="A concept from your notes, like photosynthesis" onChange={(e) => setConcept(e.target.value)} autoFocus />
            {suggestions.length > 0 && (
              <div className="flex flex-col gap-2">
                <p className="text-sm font-bold text-soft">From this set</p>
                <div className="flex flex-wrap gap-2">
                  {suggestions.map((s) => (
                    <Chip key={s} selected={concept.trim().toLowerCase() === s.toLowerCase()} onClick={() => setConcept(s)}>
                      {s}
                    </Chip>
                  ))}
                </div>
              </div>
            )}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" size="lg" disabled={!concept.trim()}>
                Start teaching
              </Button>
              {suggestions.length > 0 && (
                <Button variant="plain" size="lg" onClick={() => start(suggestions[Math.floor(Math.random() * suggestions.length)])}>
                  Pick one for me
                </Button>
              )}
            </div>
          </form>
        </div>
      </div>
    )
  }

  const finished = !!latest?.done
  const lastNoodly = turns.length - 1

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      {back}
      <div className="panel flex flex-wrap items-center gap-x-5 gap-y-3 p-4">
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-display text-2xl md:text-3xl">Teaching: {concept}</h1>
          <p className="text-sm font-bold text-soft">
            Explanation {Math.min(rounds + (finished ? 0 : 1), MAX_ROUNDS)} of {MAX_ROUNDS}
          </p>
        </div>
        <div className="w-full sm:w-56">
          <p className="mb-1 flex justify-between text-sm font-bold">
            <span className="text-soft">Noodly understands</span>
            <span className="tabular">{latest ? `${understanding}%` : '0%'}</span>
          </p>
          <Meter value={understanding / 100} tone={understanding >= 80 ? 'good' : 'sky'} label="How much Noodly understands" />
        </div>
      </div>

      <ol className="flex flex-col gap-3" aria-live="polite">
        {turns.map((t, i) => (
          <Bubble key={i} turn={t} mood={i === lastNoodly ? moodFor(understanding, false) : 'idle'} />
        ))}
        <AnimatePresence>
          {busy && (
            <motion.li key="thinking" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex items-end gap-2" role="status">
              <Noodly mood="think" size={44} />
              <p className="rounded-[20px] rounded-bl-md border-(length:--bw) border-line bg-surface px-4 py-3 font-bold text-soft">Noodly is thinking...</p>
            </motion.li>
          )}
        </AnimatePresence>
      </ol>

      {finished && latest ? (
        <Recap reply={latest} xp={xpFor(latest)} onCollect={collect} busy={collecting} />
      ) : (
        <form
          className="panel flex flex-col gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <label htmlFor="explain" className="font-bold">
            {rounds === 0 ? `Explain "${concept}" in your own words` : 'Answer Noodly'}
          </label>
          <textarea
            id="explain"
            className="field min-h-28 resize-y"
            value={draft}
            maxLength={1500}
            disabled={busy}
            placeholder={rounds === 0 ? 'Pretend you are talking to a friend who has never heard of it. No copying from the notes.' : 'Keep going in your own words...'}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault()
                void send()
              }
            }}
          />
          {error && (
            <p role="alert" className="font-bold text-bad">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={busy || !draft.trim()} icon={<PaperPlaneRight weight="fill" aria-hidden />}>
              {busy ? 'Sending...' : rounds + 1 >= MAX_ROUNDS ? 'Send my last answer' : 'Send'}
            </Button>
            {rounds > 0 && (
              <Button variant="plain" disabled={busy} onClick={() => void send(true)}>
                {draft.trim() ? 'Send and finish' : "I'm done"}
              </Button>
            )}
            <span className="text-sm font-bold text-soft">Ctrl+Enter to send</span>
          </div>
        </form>
      )}
      <div ref={endRef} />
    </div>
  )
}
