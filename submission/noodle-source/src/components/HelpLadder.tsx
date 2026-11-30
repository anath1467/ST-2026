import { Lightbulb, Sparkle } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { Button } from './Button'

/** How many help steps are open: 0 none, 1 the hint, 2 the hint and the analogy. */
export type HelpLevel = 0 | 1 | 2

/** Help comes in steps: a hint first, then an analogy. Each step costs XP, so it is worth trying first. */
export function HelpLadder({ hint, analogy, level, onLevel, cost }: { hint: string; analogy: string; level: HelpLevel; onLevel: (level: HelpLevel) => void; cost: number }) {
  // Skip a step the AI left empty, so the ladder never offers a blank hint.
  const steps = [hint && { key: 'hint', label: 'Hint', text: hint, icon: Lightbulb }, analogy && { key: 'analogy', label: 'Analogy', text: analogy, icon: Sparkle }].filter(Boolean) as {
    key: string
    label: string
    text: string
    icon: typeof Lightbulb
  }[]
  if (!steps.length) return null
  const shown = steps.slice(0, level)
  const next = steps[level]

  return (
    <div className="flex flex-col items-start gap-3">
      {shown.map((s) => (
        <motion.p key={s.key} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="inset flex gap-3 px-4 py-3" role="status">
          <s.icon size={22} weight="fill" className="mt-0.5 shrink-0 text-accent-text" aria-hidden />
          <span>
            <strong>{s.label}: </strong>
            {s.text}
          </span>
        </motion.p>
      ))}
      {next && (
        <Button variant="plain" size="sm" icon={<next.icon weight="fill" />} onClick={() => onLevel((level + 1) as HelpLevel)}>
          {level === 0 ? next.label : `Still stuck? ${next.label}`} (costs {cost} XP)
        </Button>
      )}
    </div>
  )
}

/** How many steps are really on offer, so the XP penalty never charges for help that was not there. */
export function helpSteps(hint: string, analogy: string): number {
  return (hint ? 1 : 0) + (analogy ? 1 : 0)
}
