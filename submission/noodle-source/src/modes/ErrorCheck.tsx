import { AnimatePresence, motion } from 'motion/react'
import { useMemo, useState } from 'react'
import type { ClaimSentence } from '../../shared/types'
import { Button } from '../components/Button'
import { StillTangled } from '../components/StillTangled'
import { sfx } from '../lib/sound'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

export default function ErrorCheck({ content, earn, finish }: ModeProps<'errors'>) {
  const total = useMemo(() => content.paragraphs.flat().filter((s) => s.isError).length, [content])
  const [found, setFound] = useState<Set<string>>(new Set())
  const [misses, setMisses] = useState<Set<string>>(new Set())
  const [shaking, setShaking] = useState<string | null>(null)
  const [focus, setFocus] = useState<{ sentence: ClaimSentence; correct: boolean } | null>(null)

  function tap(key: string, s: ClaimSentence) {
    if (found.has(key)) {
      setFocus({ sentence: s, correct: true })
      return
    }
    if (s.isError) {
      const next = new Set(found).add(key)
      setFound(next)
      setFocus({ sentence: s, correct: true })
      sfx.correct()
      earn(misses.size === 0 ? 12 : 8)
      if (next.size === total) {
        window.setTimeout(() => finish({ headline: `All ${total} errors caught`, detail: misses.size ? `${misses.size} false alarms along the way.` : 'Not a single false alarm.' }), 900)
      }
    } else {
      sfx.wrong()
      setMisses((m) => new Set(m).add(key))
      setShaking(key)
      setFocus({ sentence: s, correct: false })
      window.setTimeout(() => setShaking(null), 400)
    }
  }

  function giveUp() {
    finish({ headline: `${found.size} of ${total} errors caught`, detail: 'The rest are marked in the text if you play again.' })
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-lg text-soft">Noodle slipped {total} false sentences into this summary. Tap the ones you think are wrong.</p>
        <span className="rounded-full border-(length:--bw) border-line bg-surface px-4 py-1 font-display text-xl tabular">
          {found.size} / {total} found
        </span>
      </div>

      <article className="panel flex flex-col gap-5 p-6 text-lg leading-[1.9] md:p-8">
        {content.paragraphs.map((paragraph, p) => (
          <p key={p}>
            {paragraph.map((s, i) => {
              const key = `${p}-${i}`
              const isFound = found.has(key)
              const isMiss = misses.has(key)
              return (
                <motion.button
                  key={key}
                  type="button"
                  onClick={() => tap(key, s)}
                  animate={shaking === key ? { x: [0, -5, 5, -3, 3, 0] } : { x: 0 }}
                  transition={{ duration: 0.35 }}
                  className={[
                    'inline rounded-md px-0.5 text-left decoration-[3px] underline-offset-[6px] transition-colors',
                    isFound ? 'bg-good-soft underline decoration-good' : isMiss ? 'text-soft line-through decoration-transparent' : 'hover:bg-surface-2 hover:underline hover:decoration-sky',
                  ].join(' ')}
                >
                  {s.text}{' '}
                </motion.button>
              )
            })}
          </p>
        ))}
      </article>

      <AnimatePresence mode="wait">
        {focus && (
          <motion.div
            key={focus.sentence.text}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            className={`flex flex-col gap-2 rounded-control border-(length:--bw) border-line p-4 ${focus.correct ? 'bg-good-soft' : 'bg-bad-soft'}`}
            role="status"
          >
            {focus.correct ? (
              <>
                <p className="font-display text-2xl">Caught one</p>
                <p>
                  <strong>Actually: </strong>
                  {focus.sentence.correction || 'This contradicts your notes.'}
                </p>
                {focus.sentence.explanation && <p className="text-soft">{focus.sentence.explanation}</p>}
                <SourceRefs text={`${focus.sentence.correction} ${focus.sentence.explanation}`} />
                <div>
                  <StillTangled concept={focus.sentence.correction || focus.sentence.text} explanation={focus.sentence.explanation} />
                </div>
              </>
            ) : (
              <p className="font-bold">That sentence is true according to your notes. Keep looking.</p>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex justify-end">
        <Button variant="plain" onClick={giveUp}>
          I give up
        </Button>
      </div>
    </div>
  )
}
