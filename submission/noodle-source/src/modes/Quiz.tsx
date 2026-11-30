import { Lightbulb } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { FitText } from '../components/FitText'
import { Button } from '../components/Button'
import { Meter } from '../components/Meter'
import { StillTangled } from '../components/StillTangled'
import { sfx } from '../lib/sound'
import { useKeys } from '../lib/util'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

const SECONDS = { easy: 30, medium: 25, hard: 20 }

export default function Quiz({ content, generation, earn, finish }: ModeProps<'quiz'>) {
  const questions = content.questions
  const limit = SECONDS[generation.options.difficulty ?? 'medium']
  const [index, setIndex] = useState(0)
  const [choice, setChoice] = useState<number | null>(null)
  const [timedOut, setTimedOut] = useState(false)
  const [hint, setHint] = useState(false)
  const [left, setLeft] = useState(limit)
  const [score, setScore] = useState(0)
  const startedAt = useRef(performance.now())

  const q = questions[index]
  const answered = choice !== null || timedOut

  useEffect(() => {
    if (answered) return
    startedAt.current = performance.now()
    setLeft(limit)
    const t = window.setInterval(() => {
      const remaining = limit - (performance.now() - startedAt.current) / 1000
      setLeft(Math.max(0, remaining))
      if (remaining <= 5 && remaining > 4.75) sfx.countdown()
      if (remaining <= 0) {
        setTimedOut(true)
        sfx.wrong()
      }
    }, 250)
    return () => window.clearInterval(t)
  }, [index, answered, limit])

  function answer(i: number) {
    if (answered) return
    setChoice(i)
    if (i === q.answerIndex) {
      sfx.correct()
      setScore((s) => s + 1)
      const speed = Math.ceil((left / limit) * 5)
      earn(Math.max(2, 10 + speed - (hint ? 3 : 0)))
    } else sfx.wrong()
  }

  function next() {
    if (index + 1 >= questions.length) {
      finish({ headline: `${score} of ${questions.length} correct`, detail: score === questions.length ? 'A perfect bowl.' : 'Missed ones are worth another round.' })
      return
    }
    setIndex(index + 1)
    setChoice(null)
    setTimedOut(false)
    setHint(false)
  }

  useKeys((key) => {
    const n = Number(key)
    if (!answered && n >= 1 && n <= q.options.length) answer(n - 1)
    if (answered && key === 'Enter') next()
  })

  const correct = choice === q.answerIndex

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <div className="flex items-center gap-3">
        <span className="font-display text-lg tabular">
          {index + 1}/{questions.length}
        </span>
        <div className="flex-1">
          <Meter value={left / limit} tone={left < 6 ? 'bad' : 'sky'} label="Time left" />
        </div>
        <span className={`w-10 text-right font-display text-xl tabular ${left < 6 ? 'text-bad' : ''}`}>{Math.ceil(left)}</span>
      </div>

      <motion.h2 key={index} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }} className="font-display text-3xl leading-tight md:text-4xl">
        {q.question}
      </motion.h2>

      <div className="grid grid-cols-1 gap-3">
        {q.options.map((opt, i) => {
          const isAnswer = i === q.answerIndex
          const isChoice = i === choice
          const state = !answered ? 'idle' : isAnswer ? 'right' : isChoice ? 'wrong' : 'dim'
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

      {!answered && q.hint && (
        <div className="flex flex-col items-start gap-3">
          {hint ? (
            <p className="inset px-4 py-3" role="status">
              <strong>Hint: </strong>
              {q.hint}
            </p>
          ) : (
            <Button variant="plain" size="sm" icon={<Lightbulb weight="fill" />} onClick={() => setHint(true)}>
              Hint (costs 3 XP)
            </Button>
          )}
        </div>
      )}

      {answered && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={`flex flex-col gap-3 rounded-control border-(length:--bw) border-line p-4 ${correct ? 'bg-good-soft' : 'bg-bad-soft'}`} role="status">
          <p className="font-display text-2xl">{correct ? 'Correct' : timedOut ? 'Out of time' : 'Not quite'}</p>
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
