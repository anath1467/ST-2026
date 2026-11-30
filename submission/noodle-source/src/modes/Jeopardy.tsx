import { motion } from 'motion/react'
import { useMemo, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { HelpLadder, helpSteps, type HelpLevel } from '../components/HelpLadder'
import { Meter } from '../components/Meter'
import { StillTangled } from '../components/StillTangled'
import { clueXp, responseMatches } from '../lib/jeopardy'
import { sfx } from '../lib/sound'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

type Outcome = 'right' | 'wrong' | 'skipped' | 'counted'
type Tile = { c: number; r: number }

const key = (t: Tile) => `${t.c}-${t.r}`
const HELP_COST = 2

export default function Jeopardy({ content, earn, finish }: ModeProps<'jeopardy'>) {
  const categories = content.categories
  const rows = Math.max(...categories.map((c) => c.clues.length))
  const tiles = useMemo(() => categories.flatMap((c, ci) => c.clues.map((_, ri) => ({ c: ci, r: ri }))), [categories])
  // One hidden tile pays double, picked once per round.
  const special = useRef(tiles[Math.floor(Math.random() * tiles.length)]).current

  const [done, setDone] = useState<Record<string, Outcome>>({})
  const [open, setOpen] = useState<Tile | null>(null)
  const [typed, setTyped] = useState('')
  const [help, setHelp] = useState<HelpLevel>(0)
  const [result, setResult] = useState<{ outcome: Outcome; xp: number } | null>(null)

  const clue = open ? categories[open.c].clues[open.r] : null
  const isSpecial = !!open && key(open) === key(special)
  const finished = Object.keys(done).length === tiles.length
  const rightCount = Object.values(done).filter((o) => o === 'right' || o === 'counted').length

  function pick(t: Tile) {
    sfx.slurp()
    setOpen(t)
    setTyped('')
    setHelp(0)
    setResult(null)
  }

  function settle(outcome: Outcome, xp: number) {
    setResult({ outcome, xp })
    setDone((d) => ({ ...d, [key(open!)]: outcome }))
    if (xp > 0) earn(xp)
  }

  const used = (level: HelpLevel) => Math.min(level, helpSteps(clue?.hint ?? '', clue?.analogy ?? ''))

  function submit() {
    if (!open || !clue || result || !typed.trim()) return
    if (responseMatches(typed, clue.response, clue.accepts)) {
      sfx.correct()
      settle('right', clueXp(open.r, used(help), isSpecial))
    } else {
      sfx.wrong()
      settle('wrong', 0)
    }
  }

  // Free text cannot know every right wording, so the player may say they had it. It pays half.
  function count() {
    if (!open || result?.outcome !== 'wrong') return
    sfx.correct()
    const xp = Math.max(1, Math.round(clueXp(open.r, used(help), isSpecial) / 2))
    setResult({ outcome: 'counted', xp })
    setDone((d) => ({ ...d, [key(open)]: 'counted' }))
    earn(xp)
  }

  function back() {
    setOpen(null)
    if (Object.keys(done).length === tiles.length) {
      finish({ headline: `${rightCount} of ${tiles.length} clues`, detail: rightCount === tiles.length ? 'You cleared the whole board.' : 'The ones you missed are worth another round.' })
    }
  }

  if (open && clue) {
    const answered = !!result
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <motion.div key={key(open)} initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="panel bg-sky px-6 py-8 text-center text-on-accent">
          <p className="text-sm font-extrabold uppercase tracking-wide opacity-80">
            {categories[open.c].name} for {(open.r + 1) * 100}
          </p>
          <h2 className="mt-3 font-display text-3xl leading-snug md:text-4xl">{clue.clue}</h2>
          {isSpecial && <p className="mt-4 inline-block rounded-full border-(length:--bw) border-line bg-lantern px-4 py-1 font-display text-lg">Double ramen: twice the XP</p>}
        </motion.div>

        {!answered && (
          <>
            <form
              className="flex flex-col gap-3 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault()
                submit()
              }}
            >
              <label className="flex flex-1 items-center gap-3 rounded-control border-(length:--bw) border-line bg-surface px-4">
                <span className="font-display text-xl text-soft">What is</span>
                <input
                  autoFocus
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                  aria-label="Your answer, as a question"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="..."
                  className="min-h-14 min-w-0 flex-1 bg-transparent text-lg font-bold outline-none"
                />
                <span className="font-display text-xl text-soft">?</span>
              </label>
              <Button type="submit" size="lg" silent disabled={!typed.trim()}>
                Answer
              </Button>
            </form>
            <HelpLadder hint={clue.hint} analogy={clue.analogy} level={help} onLevel={setHelp} cost={HELP_COST} />
            <Button variant="plain" size="sm" className="self-start" onClick={() => settle('skipped', 0)}>
              Give up and show it
            </Button>
          </>
        )}

        {result && (
          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`flex flex-col gap-3 rounded-control border-(length:--bw) border-line p-4 ${result.outcome === 'right' || result.outcome === 'counted' ? 'bg-good-soft' : 'bg-bad-soft'}`} role="status">
            <p className="font-display text-2xl">{result.outcome === 'right' ? 'Correct' : result.outcome === 'counted' ? 'Counted' : result.outcome === 'skipped' ? 'The answer was' : 'Not quite'}</p>
            <p className="text-lg">
              What is <strong>{clue.response}</strong>?
            </p>
            {clue.explanation && <p>{clue.explanation}</p>}
            <SourceRefs text={`${clue.clue} ${clue.response} ${clue.explanation}`} />
            {result.xp > 0 && <p className="font-bold">+{result.xp} XP</p>}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {result.outcome !== 'right' && result.outcome !== 'counted' && <StillTangled concept={clue.response} explanation={`${clue.clue} ${clue.explanation}`} />}
                {result.outcome === 'wrong' && (
                  <Button variant="plain" size="sm" onClick={count}>
                    I meant that, count it
                  </Button>
                )}
              </div>
              <Button onClick={back}>{finished ? 'See results' : 'Back to the board'}</Button>
            </div>
          </motion.div>
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <Meter value={Object.keys(done).length / tiles.length} label="Board cleared" />
        </div>
        <span className="font-display text-lg tabular">
          {Object.keys(done).length}/{tiles.length}
        </span>
      </div>
      <p className="text-soft">Pick a tile. Harder clues pay more XP, and every hint or analogy you open costs {HELP_COST}. One tile hides double ramen.</p>

      <div className="grid gap-2 md:gap-3" style={{ gridTemplateColumns: `repeat(${categories.length}, minmax(0, 1fr))` }}>
        {categories.map((c, ci) => (
          <h2 key={ci} className="flex min-h-14 items-center justify-center rounded-control border-(length:--bw) border-line bg-sakura px-2 text-center font-display text-base leading-tight text-on-accent [overflow-wrap:anywhere] md:text-xl">
            {c.name}
          </h2>
        ))}
        {Array.from({ length: rows }, (_, r) =>
          categories.map((c, ci) => {
            const tile = { c: ci, r }
            if (!c.clues[r]) return <span key={key(tile)} aria-hidden />
            const outcome = done[key(tile)]
            return (
              <motion.button
                key={key(tile)}
                type="button"
                disabled={!!outcome}
                onClick={() => pick(tile)}
                whileTap={{ scale: 0.95 }}
                aria-label={`${c.name} for ${(r + 1) * 100}${outcome ? `, ${outcome === 'right' || outcome === 'counted' ? 'answered' : 'missed'}` : ''}`}
                className={`grid min-h-20 place-items-center rounded-control border-(length:--bw) border-line font-display text-2xl transition-colors md:min-h-24 md:text-4xl ${
                  !outcome ? 'bg-surface shadow-(--sh-lift-m) hover:bg-surface-2' : outcome === 'right' || outcome === 'counted' ? 'bg-good text-on-accent' : 'bg-bad-soft opacity-70'
                }`}
              >
                {outcome ? (outcome === 'right' || outcome === 'counted' ? '✓' : '×') : (r + 1) * 100}
              </motion.button>
            )
          }),
        )}
      </div>

      {finished && (
        <Button size="lg" className="self-center" onClick={back}>
          See results
        </Button>
      )}
    </div>
  )
}
