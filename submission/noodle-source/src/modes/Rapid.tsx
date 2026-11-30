import { Check, X } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { QuizQuestion } from '../../shared/types'
import { FitText } from '../components/FitText'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { Meter } from '../components/Meter'
import { Noodly } from '../components/Noodly'
import { sfx, startCramMusic } from '../lib/sound'
import { shuffle, useKeys } from '../lib/util'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

/** One question the player answered during the round, kept for the review afterwards. */
interface Answered {
  question: QuizQuestion
  choice: number
}

// Speed Slurp (60 s) and Instant Ramen (3 min, music, double XP) share this rapid-fire round.
export default function Rapid({ content, generation, earn, finish }: ModeProps<'speed' | 'cram'>) {
  const cram = generation.mode === 'cram'
  const total = cram ? 180 : 60
  const multiplier = cram ? 2 : 1
  const reduce = useReducedMotionConfig()

  const [phase, setPhase] = useState<'ready' | 'countdown' | 'playing' | 'review'>('ready')
  const [count, setCount] = useState(3)
  const [deck, setDeck] = useState<QuizQuestion[]>(() => shuffle(content.questions))
  const [index, setIndex] = useState(0)
  const [flash, setFlash] = useState<{ choice: number; right: boolean } | null>(null)
  const [left, setLeft] = useState(total)
  const [stats, setStats] = useState({ right: 0, answered: 0, combo: 0, best: 0 })
  const [log, setLog] = useState<Answered[]>([])
  const [onlyMissed, setOnlyMissed] = useState(false)
  const statsRef = useRef(stats)
  statsRef.current = stats
  const stopMusic = useRef<() => void>(() => {})
  const countdownTimer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      window.clearInterval(countdownTimer.current)
      stopMusic.current()
    },
    [],
  )

  function begin() {
    setPhase('countdown')
    let n = 3
    setCount(n)
    sfx.countdown()
    countdownTimer.current = window.setInterval(() => {
      n--
      if (n === 0) {
        window.clearInterval(countdownTimer.current)
        if (cram) stopMusic.current = startCramMusic()
        setPhase('playing')
        return
      }
      setCount(n)
      sfx.countdown()
    }, 700)
  }

  useEffect(() => {
    if (phase !== 'playing') return
    const start = performance.now()
    const t = window.setInterval(() => {
      const remaining = total - (performance.now() - start) / 1000
      setLeft(Math.max(0, remaining))
      if (remaining <= 0) {
        window.clearInterval(t)
        stopMusic.current()
        // Answers come before the XP screen, so they can be checked while they are fresh.
        if (statsRef.current.answered) setPhase('review')
        else finishRound()
      }
    }, 100)
    return () => window.clearInterval(t)
    // finishRound only reads refs, so it is not a dependency.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, total, cram])

  function finishRound() {
    const s = statsRef.current
    finish({
      headline: `${s.right} slurped in ${cram ? '3 minutes' : '60 seconds'}`,
      detail: `${s.answered ? Math.round((s.right / s.answered) * 100) : 0}% accuracy. Best combo: ${s.best} in a row.${cram ? ' Double XP applied.' : ''}`,
    })
  }

  const q = deck[index]

  function answer(i: number) {
    if (flash || phase !== 'playing') return
    const right = i === q.answerIndex
    setFlash({ choice: i, right })
    setLog((l) => [...l, { question: q, choice: i }])
    setStats((s) => {
      const combo = right ? s.combo + 1 : 0
      return { right: s.right + (right ? 1 : 0), answered: s.answered + 1, combo, best: Math.max(s.best, combo) }
    })
    if (right) {
      sfx.combo(stats.combo + 1)
      earn((4 + Math.min(Math.floor((stats.combo + 1) / 3), 3)) * multiplier)
    } else sfx.wrong()
    window.setTimeout(
      () => {
        setFlash(null)
        if (index + 1 >= deck.length) {
          setDeck(shuffle(content.questions))
          setIndex(0)
        } else setIndex(index + 1)
      },
      right ? 280 : 700,
    )
  }

  useKeys((key) => {
    const n = Number(key)
    if (phase === 'playing' && n >= 1 && n <= q.options.length) answer(n - 1)
    if (phase === 'ready' && key === 'Enter') begin()
    if (phase === 'review' && key === 'Enter') finishRound()
  })

  if (phase === 'ready') {
    return (
      <div className={`panel flex flex-col items-center gap-5 px-6 py-12 text-center ${cram ? 'bg-lantern text-on-accent' : ''}`}>
        <Noodly mood="happy" size={80} />
        <h2 className="font-display text-4xl md:text-5xl">{cram ? '3 minutes. High-yield only.' : '60 seconds on the clock.'}</h2>
        <p className="max-w-md text-lg font-semibold">
          {cram ? 'Every correct answer earns double XP. The music speeds you up. There is no pause button.' : 'Answer as many as you can. Streaks of 3 or more earn bonus XP.'}
        </p>
        <p className="text-sm font-bold opacity-80">Tip: use keys 1 to 5 to answer.</p>
        <Button size="lg" variant={cram ? 'plain' : 'primary'} onClick={begin}>
          Start
        </Button>
      </div>
    )
  }

  if (phase === 'review') {
    const missed = log.filter((a) => a.choice !== a.question.answerIndex)
    const shown = onlyMissed ? missed : log
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <div className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="font-display text-3xl md:text-4xl">Time's up. Check your answers.</h2>
            <p className="mt-1 text-soft">
              You got {stats.right} of {stats.answered} right. Your XP is next.
            </p>
          </div>
          <Button size="lg" onClick={finishRound}>
            See my XP
          </Button>
        </div>

        {missed.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Which answers to show">
            <Chip selected={!onlyMissed} onClick={() => setOnlyMissed(false)}>
              All {log.length}
            </Chip>
            <Chip selected={onlyMissed} onClick={() => setOnlyMissed(true)}>
              Missed {missed.length}
            </Chip>
          </div>
        )}

        <ol className="flex flex-col gap-3">
          {shown.map((a, n) => {
            const right = a.choice === a.question.answerIndex
            return (
              <li key={n} className={`flex flex-col gap-2 rounded-control border-(length:--bw) border-line p-4 ${right ? 'bg-good-soft' : 'bg-bad-soft'}`}>
                <p className="flex items-start gap-2 font-display text-xl leading-snug">
                  {right ? <Check size={24} weight="bold" className="mt-0.5 shrink-0 text-good" aria-label="Correct" /> : <X size={24} weight="bold" className="mt-0.5 shrink-0 text-bad" aria-label="Wrong" />}
                  <span>{a.question.question}</span>
                </p>
                {!right && (
                  <p className="font-bold">
                    <span className="text-soft">You said: </span>
                    {a.question.options[a.choice]}
                  </p>
                )}
                <p className="font-bold">
                  <span className="text-soft">Answer: </span>
                  {a.question.options[a.question.answerIndex]}
                </p>
                {a.question.explanation && <p className="text-soft">{a.question.explanation}</p>}
                <SourceRefs text={`${a.question.question} ${a.question.options[a.question.answerIndex]} ${a.question.explanation}`} />
              </li>
            )
          })}
        </ol>

        <div className="flex justify-end">
          <Button size="lg" onClick={finishRound}>
            See my XP
          </Button>
        </div>
      </div>
    )
  }

  if (phase === 'countdown') {
    return (
      <div className="grid h-80 place-items-center" aria-live="assertive">
        <AnimatePresence mode="popLayout">
          <motion.span
            key={count}
            initial={reduce ? { opacity: 0 } : { scale: 2.4, opacity: 0, rotate: -8 }}
            animate={{ scale: 1, opacity: 1, rotate: 0 }}
            exit={reduce ? { opacity: 0 } : { scale: 0.4, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 18 }}
            className="font-display text-[10rem] leading-none text-broth [text-shadow:6px_6px_0_var(--line)]"
          >
            {count}
          </motion.span>
        </AnimatePresence>
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <Meter value={left / total} tone={left < 10 ? 'bad' : cram ? 'lantern' : 'broth'} label="Time left" />
        </div>
        <span className={`w-16 text-right font-display text-2xl tabular ${left < 10 ? 'text-bad' : ''}`}>
          {Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, '0')}
        </span>
      </div>

      <div className="flex items-center justify-between font-display text-xl">
        <span className="tabular">{stats.right} correct</span>
        {stats.combo >= 2 && (
          <motion.span key={stats.combo} initial={{ scale: 1.5, rotate: -6 }} animate={{ scale: 1, rotate: 0 }} className="rounded-full border-(length:--bw) border-line bg-lantern px-3 text-on-accent">
            {stats.combo} combo
          </motion.span>
        )}
        {cram && <span className="rounded-full border-(length:--bw) border-line bg-broth px-3 text-on-accent">2x XP</span>}
      </div>

      <AnimatePresence mode="wait">
        <motion.div key={`${index}-${q.question}`} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24, transition: { duration: 0.1 } }} transition={{ duration: 0.18 }} className="flex flex-col gap-4">
          <h2 className="font-display text-3xl leading-tight md:text-4xl">{q.question}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {q.options.map((opt, i) => {
              const state = !flash ? 'idle' : i === q.answerIndex ? 'right' : i === flash.choice ? 'wrong' : 'dim'
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => answer(i)}
                  className={[
                    'flex min-h-16 items-center gap-3 rounded-control border-(length:--bw) border-line px-4 py-3 text-left text-lg font-bold transition-colors duration-100',
                    i === q.options.length - 1 && q.options.length % 2 === 1 && 'sm:col-span-2',
                    state === 'idle' && 'bg-surface shadow-(--sh-lift-m) hover:bg-surface-2 active:translate-y-[3px] active:shadow-none',
                    state === 'right' && 'bg-good text-on-accent',
                    state === 'wrong' && 'bg-bad text-on-accent',
                    state === 'dim' && 'bg-surface opacity-50',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-full border-(length:--bw) border-line bg-surface-2 font-display text-base text-text">{i + 1}</span>
                  <FitText className="flex-1">{opt}</FitText>
                </button>
              )
            })}
          </div>
        </motion.div>
      </AnimatePresence>
    </div>
  )
}
