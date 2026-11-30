import { AnimatePresence, motion } from 'motion/react'
import { useState } from 'react'
import { Button } from '../components/Button'
import { Meter } from '../components/Meter'
import { StillTangled } from '../components/StillTangled'
import { sfx } from '../lib/sound'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

const LAYERS = [
  { at: 20, key: 'hint', label: 'Hint', xp: 6 },
  { at: 55, key: 'definition', label: 'Answer', xp: 3 },
  { at: 85, key: 'mnemonic', label: 'Memory hook', xp: 2 },
] as const

export default function Layered({ content, earn, finish }: ModeProps<'layered'>) {
  const cards = content.cards
  const [index, setIndex] = useState(0)
  const [pull, setPull] = useState(0)
  const [solo, setSolo] = useState(0)
  const card = cards[index]
  const revealed = LAYERS.filter((l) => pull >= l.at)
  const xpNow = revealed.length ? revealed[revealed.length - 1].xp : 10

  function next() {
    sfx.correct()
    earn(xpNow)
    const knewSolo = revealed.length === 0 ? solo + 1 : solo
    setSolo(knewSolo)
    if (index + 1 >= cards.length) {
      finish({ headline: 'Stack complete', detail: `You recalled ${knewSolo} of ${cards.length} with no help at all.` })
      return
    }
    setIndex(index + 1)
    setPull(0)
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <Meter value={index / cards.length} label="Cards done" />

      <AnimatePresence mode="wait">
        <motion.div key={index} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8, transition: { duration: 0.12 } }} className="panel bg-sky px-6 py-10 text-center text-on-accent">
          <p className="text-sm font-bold opacity-80">
            Card {index + 1} of {cards.length}. Try to recall it before you pull.
          </p>
          <h2 className="mt-2 font-display text-4xl leading-tight md:text-5xl">{card.term}</h2>
        </motion.div>
      </AnimatePresence>

      <label className="inset flex items-center gap-4 px-4 py-3">
        <span className="font-extrabold">Pull for help</span>
        <input
          type="range"
          min={0}
          max={100}
          value={pull}
          onChange={(e) => {
            const v = Number(e.target.value)
            if (LAYERS.some((l) => pull < l.at && v >= l.at)) sfx.slurp()
            setPull(v)
          }}
          aria-valuetext={revealed.length ? `${revealed.map((l) => l.label).join(', ')} shown` : 'Nothing shown'}
          className="h-3 flex-1 cursor-grab accent-[var(--broth)]"
        />
      </label>

      <div className="flex flex-col gap-3" aria-live="polite">
        <AnimatePresence initial={false}>
          {revealed.map((layer) => (
            <motion.div
              key={`${index}-${layer.key}`}
              initial={{ opacity: 0, height: 0, filter: 'blur(6px)' }}
              animate={{ opacity: 1, height: 'auto', filter: 'blur(0px)' }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
              className="overflow-hidden"
            >
              <div className={`rounded-control border-(length:--bw) border-line px-5 py-4 ${layer.key === 'definition' ? 'bg-surface text-lg font-bold' : 'bg-surface-2'}`}>
                <p className="mb-1 text-sm font-extrabold text-soft">{layer.label}</p>
                <p className={layer.key === 'mnemonic' ? 'italic' : ''}>{card[layer.key] || 'Nothing extra for this one.'}</p>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {revealed.some((l) => l.key === 'definition') && <SourceRefs text={`${card.term} ${card.definition}`} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <StillTangled concept={card.term} explanation={card.definition} />
        <Button variant="good" size="lg" onClick={next} silent>
          {revealed.length === 0 ? `I knew it (+${xpNow} XP)` : `Next card (+${xpNow} XP)`}
        </Button>
      </div>
    </div>
  )
}
