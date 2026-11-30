import { Brain, Lightbulb } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useState } from 'react'
import { Button } from '../components/Button'
import { Meter } from '../components/Meter'
import { ReviewHeatmap } from '../components/ReviewHeatmap'
import { StillTangled } from '../components/StillTangled'
import { localDate } from '../lib/progress'
import { syncReviewsSoon } from '../lib/accountSync'
import { loadReviews, recordReview } from '../lib/reviewHistory'
import { sfx } from '../lib/sound'
import { useKeys } from '../lib/util'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

function fitText(text: string) {
  if (text.length > 160) return 'text-lg md:text-xl'
  if (text.length > 80) return 'text-xl md:text-2xl'
  if (text.length > 36) return 'text-2xl md:text-3xl'
  return 'text-3xl md:text-4xl'
}

export default function Flashcards({ content, earn, finish }: ModeProps<'flashcards'>) {
  const cards = content.cards
  const [queue, setQueue] = useState(() => cards.map((_, i) => i))
  const [misses, setMisses] = useState<Record<number, number>>({})
  const [flipped, setFlipped] = useState(false)
  const [help, setHelp] = useState<'hint' | 'mnemonic' | null>(null)
  const [reviews, setReviews] = useState(loadReviews)

  const current = queue[0]
  const card = cards[current]
  const done = cards.length - queue.length

  function flip() {
    sfx.flip()
    setFlipped((f) => !f)
  }

  function next(knewIt: boolean) {
    const rest = queue.slice(1)
    // Every answer is a review, whether or not it was known, as in Anki's heatmap.
    setReviews((r) => recordReview(localDate(), r))
    syncReviewsSoon()
    if (knewIt) {
      sfx.correct()
      earn(misses[current] ? 3 : 6)
    } else {
      sfx.wrong()
      setMisses((m) => ({ ...m, [current]: (m[current] ?? 0) + 1 }))
      // Bring it back a few cards later so it is still fresh.
      rest.splice(Math.min(3, rest.length), 0, current)
    }
    setFlipped(false)
    setHelp(null)
    if (!rest.length) {
      const firstTry = cards.length - Object.keys(misses).length - (knewIt ? 0 : 1)
      finish({ headline: 'Deck cleared', detail: `You knew ${Math.max(0, firstTry)} of ${cards.length} on the first try.` })
      return
    }
    setQueue(rest)
  }

  useKeys((key, e) => {
    if (key === ' ' || key === 'Enter') {
      e.preventDefault()
      flip()
    }
    if (flipped && key === '1') next(false)
    if (flipped && key === '2') next(true)
  })

  if (!card) return null

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <Meter value={done / cards.length} label="Cards cleared" />
        </div>
        <span className="font-display text-lg tabular">
          {done}/{cards.length}
        </span>
      </div>

      <div className="[perspective:1400px]">
        <motion.button
          type="button"
          onClick={flip}
          aria-label={flipped ? `Answer: ${card.back}. Press to see the question.` : `Question: ${card.front}. Press to reveal the answer.`}
          className="relative grid h-72 w-full [transform-style:preserve-3d] md:h-80"
          animate={{ rotateY: flipped ? 180 : 0 }}
          transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        >
          <span className="panel absolute inset-0 flex flex-col items-center justify-center gap-4 bg-sky p-8 text-center text-on-accent [backface-visibility:hidden]">
            <span className={`font-display leading-tight ${fitText(card.front)}`}>{card.front}</span>
            <span className="text-sm font-bold opacity-80">Tap or press space to flip</span>
          </span>
          <span className="panel absolute inset-0 flex flex-col items-center justify-center gap-4 p-8 text-center [backface-visibility:hidden] [transform:rotateY(180deg)]">
            <span className={`font-bold leading-snug ${fitText(card.back)}`}>{card.back}</span>
          </span>
        </motion.button>
      </div>

      {flipped && <SourceRefs text={`${card.front} ${card.back}`} className="[&>ul]:justify-center" />}

      {flipped ? (
        <div className="grid grid-cols-2 gap-3">
          <Button variant="plain" size="lg" onClick={() => next(false)} silent>
            Still learning
          </Button>
          <Button variant="good" size="lg" onClick={() => next(true)} silent>
            Got it
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-center gap-3">
          {card.hint && (
            <Button variant="plain" size="sm" icon={<Lightbulb weight="fill" />} onClick={() => setHelp('hint')}>
              Hint
            </Button>
          )}
          {card.mnemonic && (
            <Button variant="plain" size="sm" icon={<Brain weight="fill" />} onClick={() => setHelp('mnemonic')}>
              Memory hook
            </Button>
          )}
          <StillTangled concept={card.front} explanation={card.back} />
        </div>
      )}

      {help && !flipped && (
        <motion.p initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="inset px-4 py-3" role="status">
          <strong>{help === 'hint' ? 'Hint: ' : 'Memory hook: '}</strong>
          {help === 'hint' ? card.hint : card.mnemonic}
        </motion.p>
      )}
      <p className="hidden text-center text-sm text-soft md:block">Space flips. After flipping, 1 means still learning and 2 means got it.</p>

      <ReviewHeatmap counts={reviews} />
    </div>
  )
}
