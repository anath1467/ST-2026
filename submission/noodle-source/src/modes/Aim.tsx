import { Check, Crosshair, X } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { QuizQuestion } from '../../shared/types'
import { Button } from '../components/Button'
import { FitText } from '../components/FitText'
import { Meter } from '../components/Meter'
import { Noodly } from '../components/Noodly'
import { sfx } from '../lib/sound'
import { shuffle, useKeys } from '../lib/util'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

const ROUND_SECONDS = 60
/** How long a question's targets stay up before they get away. */
const QUESTION_SECONDS = 10
const POINTS = { hit: 10, speedMax: 5, comboStep: 2, comboCap: 5, wrong: 8, escape: 3 }
const PACE = { easy: 70, medium: 110, hard: 160 }

interface Target {
  label: string
  correct: boolean
}

interface Body {
  x: number
  y: number
  vx: number
  vy: number
}

interface Pop {
  id: number
  x: number
  y: number
  text: string
  good: boolean
}

/** A question that was shot wrong, or got away. `shot` is the label of the wrong target, or null if it escaped. */
interface Missed {
  question: QuizQuestion
  shot: string | null
}

interface Hud {
  score: number
  combo: number
  best: number
  hits: number
  wrong: number
  escaped: number
  stray: number
}

const EMPTY: Hud = { score: 0, combo: 0, best: 0, hits: 0, wrong: 0, escaped: 0, stray: 0 }

/** Four targets for a question: the right answer and up to three wrong ones, in a random order. */
function targetsFor(q: QuizQuestion): Target[] {
  const all = q.options.map<Target>((label, i) => ({ label, correct: i === q.answerIndex }))
  const right = all.find((t) => t.correct)!
  const rest = shuffle(all.filter((t) => !t.correct)).slice(0, 3)
  return shuffle([right, ...rest])
}

// Target Practice: the answers are moving targets. Hit the right one to score, hit a wrong one and lose points.
export default function Aim({ content, generation, earn, finish }: ModeProps<'aim'>) {
  const reduce = useReducedMotionConfig()
  const pace = PACE[generation.options.difficulty ?? 'easy']

  const [phase, setPhase] = useState<'ready' | 'countdown' | 'playing' | 'review'>('ready')
  const [count, setCount] = useState(3)
  const [deck, setDeck] = useState<QuizQuestion[]>(() => shuffle(content.questions))
  const [index, setIndex] = useState(0)
  // Counts every new board, so a deck of one question still gets fresh targets.
  const [turn, setTurn] = useState(0)
  const [diam, setDiam] = useState(120)
  const [hud, setHud] = useState<Hud>(EMPTY)
  const [left, setLeft] = useState(ROUND_SECONDS)
  const [qLeft, setQLeft] = useState(QUESTION_SECONDS)
  const [missed, setMissed] = useState<Missed[]>([])
  // Once a shot lands the targets freeze, the right one lights up, and the next question follows.
  const [shot, setShot] = useState<{ at: number | null; right: boolean } | null>(null)
  const [pops, setPops] = useState<Pop[]>([])

  const hudRef = useRef(hud)
  const lockedRef = useRef(false)
  const arena = useRef<HTMLDivElement>(null)
  const nodes = useRef<(HTMLButtonElement | null)[]>([])
  const bodies = useRef<Body[]>([])
  const size = useRef({ w: 0, h: 0, d: 120 })
  const questionStart = useRef(0)
  const countdownTimer = useRef<number | undefined>(undefined)
  const nextTimer = useRef<number | undefined>(undefined)
  const finished = useRef(false)
  const act = useRef({ shoot: (_: number) => {}, escape: () => {}, stray: () => {} })

  const q = deck[index]
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const targets = useMemo(() => targetsFor(q), [q, turn])

  useEffect(
    () => () => {
      window.clearInterval(countdownTimer.current)
      window.clearTimeout(nextTimer.current)
    },
    [],
  )

  function bump(change: (h: Hud) => Hud) {
    hudRef.current = change(hudRef.current)
    setHud(hudRef.current)
  }

  function pop(i: number, text: string, good: boolean) {
    const b = bodies.current[i]
    const id = Date.now() + Math.random()
    const d = size.current.d
    setPops((p) => [...p, { id, x: (b?.x ?? 0) + d / 2, y: (b?.y ?? 0) + d / 2, text, good }])
    window.setTimeout(() => setPops((p) => p.filter((x) => x.id !== id)), 800)
  }

  function advance(delay: number) {
    lockedRef.current = true
    window.clearTimeout(nextTimer.current)
    nextTimer.current = window.setTimeout(() => {
      setShot(null)
      setTurn((t) => t + 1)
      if (index + 1 >= deck.length) {
        setDeck(shuffle(content.questions))
        setIndex(0)
      } else setIndex(index + 1)
    }, delay)
  }

  function shoot(i: number) {
    if (lockedRef.current || phase !== 'playing') return
    const t = targets[i]
    if (!t) return
    if (t.correct) {
      const h = hudRef.current
      const combo = h.combo + 1
      const speed = Math.max(0, POINTS.speedMax - Math.floor((performance.now() - questionStart.current) / 1000))
      const gained = POINTS.hit + speed + Math.min(h.combo, POINTS.comboCap) * POINTS.comboStep
      bump((x) => ({ ...x, score: x.score + gained, combo, best: Math.max(x.best, combo), hits: x.hits + 1 }))
      sfx.combo(combo)
      pop(i, `+${gained}`, true)
      setShot({ at: i, right: true })
      advance(320)
    } else {
      const lost = Math.min(POINTS.wrong, hudRef.current.score)
      bump((x) => ({ ...x, score: Math.max(0, x.score - POINTS.wrong), combo: 0, wrong: x.wrong + 1 }))
      sfx.wrong()
      pop(i, `-${lost || POINTS.wrong}`, false)
      setMissed((m) => [...m, { question: q, shot: t.label }])
      setShot({ at: i, right: false })
      advance(950)
    }
  }

  /** The targets got away before anything was shot. */
  function escape() {
    if (lockedRef.current || phase !== 'playing') return
    bump((x) => ({ ...x, score: Math.max(0, x.score - POINTS.escape), combo: 0, escaped: x.escaped + 1 }))
    sfx.wrong()
    setMissed((m) => [...m, { question: q, shot: null }])
    setShot({ at: null, right: false })
    advance(950)
  }

  /** A shot at empty space. */
  function stray() {
    if (lockedRef.current || phase !== 'playing') return
    bump((x) => ({ ...x, combo: 0, stray: x.stray + 1 }))
    sfx.tap()
  }

  act.current = { shoot, escape, stray }

  function begin() {
    setPhase('countdown')
    let n = 3
    setCount(n)
    sfx.countdown()
    countdownTimer.current = window.setInterval(() => {
      n--
      if (n === 0) {
        window.clearInterval(countdownTimer.current)
        setPhase('playing')
        return
      }
      setCount(n)
      sfx.countdown()
    }, 700)
  }

  function finishRound() {
    if (finished.current) return
    finished.current = true
    const h = hudRef.current
    const shots = h.hits + h.wrong + h.stray
    // Wrong shots cost score, so the XP follows the final score rather than each hit.
    earn(Math.round(h.score / 4))
    finish({
      headline: `${h.score} points, ${h.hits} bullseye${h.hits === 1 ? '' : 's'}`,
      detail: `${shots ? Math.round((h.hits / shots) * 100) : 0}% accuracy. Best streak: ${h.best} in a row.${h.wrong ? ` ${h.wrong} wrong shot${h.wrong === 1 ? '' : 's'} cost you points.` : ' Not one wrong shot.'}`,
    })
  }

  // Round clock, and the clock for the question on the board.
  useEffect(() => {
    if (phase !== 'playing') return
    const start = performance.now()
    const t = window.setInterval(() => {
      const now = performance.now()
      const remaining = ROUND_SECONDS - (now - start) / 1000
      setLeft(Math.max(0, remaining))
      if (!lockedRef.current) {
        const ql = QUESTION_SECONDS - (now - questionStart.current) / 1000
        setQLeft(Math.max(0, ql))
        if (ql <= 0) act.current.escape()
      }
      if (remaining <= 0) {
        window.clearInterval(t)
        window.clearTimeout(nextTimer.current)
        lockedRef.current = true
        const h = hudRef.current
        if (h.wrong + h.escaped > 0) setPhase('review')
        else finishRound()
      }
    }, 100)
    return () => window.clearInterval(t)
    // finishRound only reads refs and props that do not change during a round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  // Put the new question's targets on the board, clear of each other.
  useLayoutEffect(() => {
    if (phase !== 'playing') return
    const el = arena.current
    if (!el) return
    const w = el.clientWidth
    const h = el.clientHeight
    const d = w < 520 ? 104 : 128
    size.current = { w, h, d }
    setDiam(d)
    const speed = pace * (1 + Math.min(hudRef.current.combo, 6) * 0.08)
    const placed: Body[] = []
    targets.forEach((_, n) => {
      let body: Body = { x: 0, y: 0, vx: 0, vy: 0 }
      for (let tries = 0; tries < 60; tries++) {
        const a = Math.random() * Math.PI * 2
        body = { x: Math.random() * Math.max(1, w - d), y: Math.random() * Math.max(1, h - d), vx: Math.cos(a) * speed, vy: Math.sin(a) * speed }
        if (placed.every((o) => Math.hypot(o.x - body.x, o.y - body.y) > d * 1.05)) break
      }
      // Someone who has switched animations off gets a still board in a tidy grid.
      if (reduce) body = { x: (n % 2 ? 0.7 : 0.12) * Math.max(0, w - d), y: (n < 2 ? 0.1 : 0.62) * Math.max(0, h - d), vx: 0, vy: 0 }
      placed.push(body)
    })
    bodies.current = placed
    placed.forEach((b, n) => {
      const node = nodes.current[n]
      if (node) node.style.transform = `translate(${b.x}px, ${b.y}px)`
    })
    questionStart.current = performance.now()
    lockedRef.current = false
    setQLeft(QUESTION_SECONDS)
  }, [phase, targets, pace, reduce])

  // Move the targets. Positions go straight to the elements, so React is not re-rendering every frame.
  useEffect(() => {
    if (phase !== 'playing' || reduce) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!lockedRef.current) {
        const { w, h, d } = size.current
        const list = bodies.current
        for (const b of list) {
          b.x += b.vx * dt
          b.y += b.vy * dt
          if (b.x < 0 || b.x > w - d) {
            b.x = Math.max(0, Math.min(w - d, b.x))
            b.vx = -b.vx
          }
          if (b.y < 0 || b.y > h - d) {
            b.y = Math.max(0, Math.min(h - d, b.y))
            b.vy = -b.vy
          }
        }
        // Targets bounce off each other so a label is never hidden behind another.
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i]
            const b = list[j]
            const dx = b.x - a.x
            const dy = b.y - a.y
            const dist = Math.hypot(dx, dy) || 0.001
            if (dist >= d) continue
            const nx = dx / dist
            const ny = dy / dist
            const push = (d - dist) / 2
            a.x -= nx * push
            a.y -= ny * push
            b.x += nx * push
            b.y += ny * push
            const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
            if (rel < 0) {
              a.vx += rel * nx
              a.vy += rel * ny
              b.vx -= rel * nx
              b.vy -= rel * ny
            }
          }
        }
        list.forEach((b, n) => {
          const node = nodes.current[n]
          if (node) node.style.transform = `translate(${b.x}px, ${b.y}px)`
        })
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [phase, reduce])

  useKeys((key) => {
    const n = Number(key)
    if (phase === 'playing' && n >= 1 && n <= targets.length) act.current.shoot(n - 1)
    if (phase === 'ready' && key === 'Enter') begin()
    if (phase === 'review' && key === 'Enter') finishRound()
  })

  if (phase === 'ready') {
    return (
      <div className="panel flex flex-col items-center gap-5 px-6 py-12 text-center">
        <Noodly mood="happy" size={80} />
        <h2 className="font-display text-4xl md:text-5xl">Shoot the right answer.</h2>
        <ul className="max-w-md space-y-1 text-lg font-semibold">
          <li>
            Right target: <span className="text-good">+{POINTS.hit}</span>, plus a bonus for speed and streaks.
          </li>
          <li>
            Wrong target: <span className="text-bad">-{POINTS.wrong}</span> and your streak is gone.
          </li>
          <li>
            Let the targets get away: <span className="text-bad">-{POINTS.escape}</span>.
          </li>
        </ul>
        <p className="text-sm font-bold text-soft">{ROUND_SECONDS} seconds. You can also press keys 1 to 4.</p>
        <Button size="lg" onClick={begin} icon={<Crosshair weight="bold" aria-hidden />}>
          Start
        </Button>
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

  if (phase === 'review') {
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <div className="panel flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h2 className="font-display text-3xl md:text-4xl">Time's up. Here is what you missed.</h2>
            <p className="mt-1 text-soft">
              {hud.score} points, {hud.hits} right, {missed.length} missed. Your XP is next.
            </p>
          </div>
          <Button size="lg" onClick={finishRound}>
            See my XP
          </Button>
        </div>
        <ol className="flex flex-col gap-3">
          {missed.map((m, n) => (
            <li key={n} className="flex flex-col gap-2 rounded-control border-(length:--bw) border-line bg-bad-soft p-4">
              <p className="flex items-start gap-2 font-display text-xl leading-snug">
                <X size={24} weight="bold" className="mt-0.5 shrink-0 text-bad" aria-label="Missed" />
                <span>{m.question.question}</span>
              </p>
              <p className="font-bold">
                <span className="text-soft">{m.shot ? 'You shot: ' : 'They got away. '}</span>
                {m.shot}
              </p>
              <p className="flex items-center gap-2 font-bold">
                <Check size={20} weight="bold" className="shrink-0 text-good" aria-hidden />
                <span className="text-soft">Answer: </span>
                {m.question.options[m.question.answerIndex]}
              </p>
              {m.question.explanation && <p className="text-soft">{m.question.explanation}</p>}
              <SourceRefs text={`${m.question.question} ${m.question.options[m.question.answerIndex]} ${m.question.explanation}`} />
            </li>
          ))}
        </ol>
        <div className="flex justify-end">
          <Button size="lg" onClick={finishRound}>
            See my XP
          </Button>
        </div>
      </div>
    )
  }

  const shots = hud.hits + hud.wrong + hud.stray
  const d = diam

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <Meter value={left / ROUND_SECONDS} tone={left < 10 ? 'bad' : 'broth'} label="Time left" />
        </div>
        <span className={`w-16 text-right font-display text-2xl tabular ${left < 10 ? 'text-bad' : ''}`}>
          {Math.floor(left / 60)}:{String(Math.floor(left % 60)).padStart(2, '0')}
        </span>
      </div>

      <div className="flex items-center justify-between gap-3 font-display text-xl">
        <span className="tabular" aria-live="polite">
          {hud.score} points
        </span>
        {hud.combo >= 2 && (
          <motion.span key={hud.combo} initial={{ scale: 1.5, rotate: -6 }} animate={{ scale: 1, rotate: 0 }} className="rounded-full border-(length:--bw) border-line bg-lantern px-3 text-on-accent">
            {hud.combo} streak
          </motion.span>
        )}
        <span className="tabular text-soft">{shots ? Math.round((hud.hits / shots) * 100) : 100}% accuracy</span>
      </div>

      <div className="panel flex flex-col gap-3 p-4 md:p-5">
        <h2 className="font-display text-2xl leading-tight md:text-3xl">{q.question}</h2>
        <Meter value={qLeft / QUESTION_SECONDS} tone={qLeft < 3 ? 'bad' : 'sky'} label="Time before the targets get away" />
      </div>

      <div
        ref={arena}
        onPointerDown={() => act.current.stray()}
        className="inset relative h-[23rem] cursor-crosshair touch-manipulation select-none overflow-hidden sm:h-[29rem]"
        style={{ backgroundImage: 'radial-gradient(color-mix(in srgb, var(--text-soft) 22%, transparent) 1.5px, transparent 1.5px)', backgroundSize: '26px 26px' }}
      >
        {targets.map((t, i) => {
          const state = !shot ? 'idle' : t.correct ? 'right' : shot.at === i ? 'wrong' : 'dim'
          return (
            <button
              key={`${turn}-${i}`}
              ref={(el) => {
                nodes.current[i] = el
              }}
              type="button"
              aria-label={`Target ${i + 1}: ${t.label}`}
              onPointerDown={(e) => {
                e.stopPropagation()
                act.current.shoot(i)
              }}
              // Keyboard users activate with Enter or Space, which arrives as a click with no pointer.
              onClick={(e) => e.detail === 0 && act.current.shoot(i)}
              className="absolute left-0 top-0 cursor-crosshair rounded-full focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-sky"
              style={{ width: d, height: d, willChange: 'transform' }}
            >
              <motion.span
                initial={reduce ? false : { scale: 0.4, opacity: 0 }}
                animate={{ scale: state === 'right' ? 1.12 : state === 'wrong' ? [1, 1.1, 0.94, 1] : 1, opacity: state === 'dim' ? 0.4 : 1 }}
                transition={{ type: 'spring', stiffness: 420, damping: 20 }}
                className="grid size-full place-items-center rounded-full border-(length:--bw) border-line p-[22%] text-center font-display text-sm leading-tight text-text shadow-(--sh-lift-m)"
                style={{
                  background:
                    state === 'right'
                      ? 'var(--good)'
                      : state === 'wrong'
                        ? 'var(--bad)'
                        : 'radial-gradient(circle, var(--surface) 0 66%, var(--sakura) 67% 80%, var(--surface) 81% 90%, var(--sakura) 91%)',
                  color: state === 'right' || state === 'wrong' ? 'var(--on-accent)' : undefined,
                }}
              >
                <FitText min={0.55}>{t.label}</FitText>
              </motion.span>
              <span aria-hidden className="absolute -right-1 -top-1 grid size-6 place-items-center rounded-full border-2 border-line bg-broth text-xs font-extrabold text-on-accent">
                {i + 1}
              </span>
            </button>
          )
        })}

        <AnimatePresence>
          {pops.map((p) => (
            <motion.span
              key={p.id}
              aria-hidden
              className={`pointer-events-none absolute z-10 -translate-x-1/2 font-display text-3xl [text-shadow:2px_2px_0_var(--line)] ${p.good ? 'text-good' : 'text-bad'}`}
              style={{ left: p.x, top: p.y }}
              initial={{ opacity: 0, y: 0, scale: 0.6 }}
              animate={{ opacity: 1, y: -46, scale: 1.1 }}
              exit={{ opacity: 0, y: -64 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
            >
              {p.text}
            </motion.span>
          ))}
        </AnimatePresence>

        {shot && !shot.right && shot.at === null && (
          <p className="pointer-events-none absolute inset-x-0 top-3 text-center font-display text-2xl text-bad [text-shadow:2px_2px_0_var(--line)]" aria-live="assertive">
            They got away! -{POINTS.escape}
          </p>
        )}
      </div>
    </div>
  )
}
