import { motion } from 'motion/react'
import { useState } from 'react'
import { Button } from '../components/Button'
import { FitText } from '../components/FitText'
import { HelpLadder, helpSteps, type HelpLevel } from '../components/HelpLadder'
import { Meter } from '../components/Meter'
import { StillTangled } from '../components/StillTangled'
import { sfx } from '../lib/sound'
import { useKeys } from '../lib/util'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

const HELP_COST = 3

export default function Fusion({ content, earn, finish }: ModeProps<'fusion'>) {
  const questions = content.questions
  const [index, setIndex] = useState(0)
  const [choice, setChoice] = useState<number | null>(null)
  const [help, setHelp] = useState<HelpLevel>(0)
  const [score, setScore] = useState(0)

  const q = questions[index]
  const answered = choice !== null
  const correct = choice === q.answerIndex
  // No clock here: connecting topics takes thought, so the cost is in the help instead.
  const used = Math.min(help, helpSteps(q.hint, q.analogy))

  function answer(i: number) {
    if (answered) return
    setChoice(i)
    if (i === q.answerIndex) {
      sfx.correct()
      setScore((s) => s + 1)
      earn(Math.max(3, 12 - used * HELP_COST))
    } else sfx.wrong()
  }

  function next() {
    if (index + 1 >= questions.length) {
      finish({ headline: `${score} of ${questions.length} connections made`, detail: score === questions.length ? 'Every topic, fused.' : 'The links you missed are the ones worth another round.' })
      return
    }
    setIndex(index + 1)
    setChoice(null)
    setHelp(0)
  }

  useKeys((key) => {
    const n = Number(key)
    if (!answered && n >= 1 && n <= q.options.length) answer(n - 1)
    if (answered && key === 'Enter') next()
  })

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="font-display text-lg tabular">
          {index + 1}/{questions.length}
        </span>
        <div className="flex-1">
          <Meter value={index / questions.length} label="Questions done" />
        </div>
      </div>

      {q.links.length > 0 && (
        <ul className="flex flex-wrap items-center gap-2" aria-label="Topics this question connects">
          {q.links.map((t, i) => (
            <li key={t} className="flex items-center gap-2">
              {i > 0 && (
                <span className="font-display text-xl text-soft" aria-hidden>
                  +
                </span>
              )}
              <span className="rounded-full border-(length:--bw) border-line bg-sky px-3 py-1 text-sm font-extrabold text-on-accent">{t}</span>
            </li>
          ))}
        </ul>
      )}

      <motion.h2 key={index} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="font-display text-3xl leading-tight md:text-4xl">
        {q.question}
      </motion.h2>

      <div className="grid grid-cols-1 gap-3">
        {q.options.map((opt, i) => {
          const state = !answered ? 'idle' : i === q.answerIndex ? 'right' : i === choice ? 'wrong' : 'dim'
          return (
            <motion.button
              key={i}
              type="button"
              disabled={answered}
              onClick={() => answer(i)}
              animate={state === 'wrong' ? { x: [0, -6, 6, -3, 3, 0] } : state === 'right' ? { scale: [1, 1.03, 1] } : {}}
              transition={{ duration: 0.35 }}
              className={[
                'flex min-h-14 items-center gap-4 rounded-control border-(length:--bw) border-line px-4 py-3 text-left text-lg font-bold transition-colors',
                state === 'idle' && 'bg-surface shadow-(--sh-lift-m) hover:bg-surface-2',
                state === 'right' && 'bg-good text-on-accent',
                state === 'wrong' && 'bg-bad text-on-accent',
                state === 'dim' && 'bg-surface opacity-50',
              ]
                .filter(Boolean)
                .join(' ')}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full border-(length:--bw) border-line bg-surface-2 font-display text-base text-text">{i + 1}</span>
              <FitText className="flex-1">{opt}</FitText>
            </motion.button>
          )
        })}
      </div>

      {!answered && <HelpLadder hint={q.hint} analogy={q.analogy} level={help} onLevel={setHelp} cost={HELP_COST} />}

      {answered && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`flex flex-col gap-3 rounded-control border-(length:--bw) border-line p-4 ${correct ? 'bg-good-soft' : 'bg-bad-soft'}`} role="status">
          <p className="font-display text-2xl">{correct ? 'Connected' : 'Not quite'}</p>
          {q.explanation && <p>{q.explanation}</p>}
          <SourceRefs text={`${q.question} ${q.options[q.answerIndex]} ${q.explanation}`} />
          <div className="flex flex-wrap justify-between gap-3">
            {!correct ? <StillTangled concept={q.options[q.answerIndex]} explanation={`${q.question} ${q.explanation}`} /> : <span />}
            <Button onClick={next}>{index + 1 >= questions.length ? 'See results' : 'Next question'}</Button>
          </div>
        </motion.div>
      )}
    </div>
  )
}
