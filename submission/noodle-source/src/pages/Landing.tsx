import { ArrowsClockwise } from '@phosphor-icons/react'
import { motion, useInView, useReducedMotionConfig } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { MindNode } from '../../shared/types'
import { Bowl } from '../components/Bowl'
import { ButtonLink } from '../components/Button'
import { SkipLink } from '../components/SkipLink'
import { Wordmark } from '../components/Logo'
import { Noodly } from '../components/Noodly'
import { SiteStats } from '../components/SiteStats'
import { flattenTree, UntangleBoard } from '../components/UntangleBoard'
import type { IngredientId } from '../lib/progress'
import { MODES } from '../modes/registry'

const DEMO: MindNode = {
  label: 'Photosynthesis',
  children: [
    { label: 'Light reactions', children: [{ label: 'Photosystem II', children: [] }, { label: 'Water splitting', children: [] }, { label: 'ATP synthase', children: [] }] },
    { label: 'Calvin cycle', children: [{ label: 'RuBisCO', children: [] }, { label: 'G3P', children: [] }, { label: 'RuBP', children: [] }] },
    { label: 'Limiting factors', children: [{ label: 'Light', children: [] }, { label: 'CO2', children: [] }, { label: 'Temperature', children: [] }] },
    { label: 'Chloroplast', children: [{ label: 'Chlorophyll', children: [] }, { label: 'Thylakoid', children: [] }] },
  ],
}

const ALL_TOPPINGS: IngredientId[] = ['nori', 'chashu', 'egg', 'naruto', 'corn', 'menma', 'scallions', 'chili', 'sesame']

/** The hero plays the real Untangle canvas like a screen recording, once, when it is on screen. */
function HeroDemo() {
  const nodes = useMemo(() => flattenTree(DEMO), [])
  const order = useMemo(() => nodes.filter((n) => n.depth > 0).map((n) => n.id), [nodes])
  const reduce = useReducedMotionConfig()
  const ref = useRef<HTMLDivElement>(null)
  const inView = useInView(ref, { amount: 0.4 })
  const [count, setCount] = useState(reduce ? order.length : 0)
  const [run, setRun] = useState(0)

  useEffect(() => {
    if (reduce || !inView || count >= order.length) return
    const t = window.setTimeout(() => setCount((c) => c + 1), count === 0 ? 1200 : 420)
    return () => window.clearTimeout(t)
  }, [inView, count, order.length, reduce, run])

  const mastered = new Set(order.slice(0, count))
  const done = count >= order.length

  return (
    <div ref={ref} className="flex flex-col gap-3">
      <UntangleBoard nodes={nodes} mastered={mastered} drift={count / order.length} />
      <div className="flex min-h-9 items-center justify-between gap-2">
        <span className="rounded-full border-(length:--bw) border-line bg-surface px-3 py-1 text-sm font-extrabold tabular">
          {done ? 'Unravelled' : `${count} of ${order.length} concepts mastered`}
        </span>
        {done && !reduce && (
          <button
            type="button"
            onClick={() => {
              setCount(0)
              setRun((r) => r + 1)
            }}
            className="inline-flex items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 py-1 text-sm font-extrabold hover:bg-surface-2"
          >
            <ArrowsClockwise weight="bold" aria-hidden /> Tangle it again
          </button>
        )}
      </div>
    </div>
  )
}

function KineticHeadline({ text }: { text: string }) {
  const reduce = useReducedMotionConfig()
  return (
    <h1 className="font-display text-[clamp(3rem,7.5vw,5.75rem)] leading-[0.98] [text-shadow:4px_4px_0_var(--line)]" aria-label={text}>
      {text.split(' ').map((word, w) => (
        <span key={w} className="inline-block whitespace-nowrap" aria-hidden>
          {word.split('').map((ch, i) => (
            <motion.span
              key={i}
              className="inline-block"
              initial={reduce ? false : { y: 40, rotate: (i % 2 ? 1 : -1) * 14, opacity: 0 }}
              animate={{ y: 0, rotate: 0, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 260, damping: 14, delay: 0.15 + (w * 6 + i) * 0.035 }}
            >
              {ch}
            </motion.span>
          ))}
          {w < text.split(' ').length - 1 && ' '}
        </span>
      ))}
    </h1>
  )
}

const RUN = ['match', 'fillblanks', 'speed', 'quiz', 'errors', 'cram'] as const

export function Landing() {
  return (
    <div className="min-h-dvh">
      <SkipLink />
      <header className="mx-auto flex h-18 max-w-6xl items-center justify-between px-4 py-4">
        <Wordmark />
        <ButtonLink to="/app" size="sm">
          Start studying
        </ButtonLink>
      </header>

      <main id="main" tabIndex={-1} className="outline-none">
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 pb-20 pt-8 md:pt-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className="flex flex-col gap-6">
            <KineticHeadline text="Notes, unravelled." />
            <p className="max-w-[34ch] text-xl leading-relaxed text-soft">Paste lecture notes or a PDF. Noodle cooks them into flashcards, quizzes and mini-games, and keeps your daily streak warm.</p>
            <div className="flex flex-wrap gap-3">
              <ButtonLink to="/app" size="lg">
                Start studying
              </ButtonLink>
              <ButtonLink to="/app/new?sample=1" variant="plain" size="lg">
                Try sample notes
              </ButtonLink>
            </div>
          </div>
          <HeroDemo />
        </section>

        <section className="border-y-[2.5px] border-line bg-bg-deep py-16" aria-labelledby="run-title">
          <div className="mx-auto max-w-6xl px-4">
            <h2 id="run-title" className="max-w-2xl font-display text-4xl md:text-5xl">
              Ramen Run: six games that make recall stick
            </h2>
            <p className="mt-3 max-w-[60ch] text-lg text-soft">Rereading feels productive. Pulling answers out of your own head is what actually works, so every game makes you do that.</p>
          </div>
          <ul className="mx-auto mt-8 flex max-w-6xl snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4">
            {RUN.map((id) => {
              const m = MODES[id]
              return (
                <li key={id} className="panel flex min-h-56 w-64 shrink-0 snap-start flex-col justify-between gap-6 bg-surface p-5 text-text">
                  <m.icon size={36} weight="fill" aria-hidden />
                  <div>
                    <h3 className="font-display text-2xl leading-tight">{m.name}</h3>
                    <p className="mt-1 font-semibold">{m.blurb}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-20 md:grid-cols-2" aria-labelledby="bowl-title">
          <Bowl level={1} toppings={ALL_TOPPINGS} size={380} steaming className="mx-auto w-full max-w-sm" />
          <div className="flex flex-col gap-4">
            <h2 id="bowl-title" className="font-display text-4xl md:text-5xl">
              Every day you study, your bowl gets better
            </h2>
            <p className="max-w-[55ch] text-lg text-soft">Earn XP in any activity to fill today's broth. Keep your streak and hit your goals to unlock toppings, from scallions on day one to chashu after a week. Then share your bowl.</p>
            <p className="max-w-[55ch] text-lg text-soft">Stuck on a concept? Tap Still tangled and Noodly explains it through football, gaming, music or whatever you are into.</p>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-20" aria-labelledby="showdown-title">
          <div className="panel grid items-center gap-6 bg-sakura p-8 text-on-accent md:grid-cols-[1fr_auto] md:p-12">
            <div>
              <h2 id="showdown-title" className="font-display text-4xl md:text-5xl">
                Race your class in Showdown
              </h2>
              <p className="mt-3 max-w-[50ch] text-lg font-semibold">Turn tonight's notes into a live quiz. Classmates join from their phones with a 4-letter code and fight for the top of the leaderboard.</p>
            </div>
            <ButtonLink to="/app/showdown" variant="plain" size="lg">
              Host a Showdown
            </ButtonLink>
          </div>
        </section>

        <div className="mx-auto max-w-6xl px-4 pb-20">
          <SiteStats />
        </div>

        <section className="mx-auto flex max-w-6xl flex-col items-center gap-5 px-4 pb-24 text-center">
          <Noodly mood="cheer" size={96} />
          <h2 className="font-display text-4xl md:text-5xl">Your notes are waiting.</h2>
          <ButtonLink to="/app" size="lg">
            Start studying
          </ButtonLink>
        </section>
      </main>

      <footer className="border-t-(length:--bw) border-line py-8 text-center text-sm text-soft">Noodle. Made for students who would rather play than reread.</footer>
    </div>
  )
}
