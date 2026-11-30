import { motion } from 'motion/react'
import { useReduceMotion } from '../lib/motionPref'
import { arrival } from '../lib/motion'

/** Thin progress meter for in-activity progress (cards done, time left). */
export function Meter({ value, tone = 'broth', label }: { value: number; tone?: 'broth' | 'lantern' | 'good' | 'bad' | 'sky' | 'sakura'; label: string }) {
  const reduce = useReduceMotion()
  const tones = { broth: 'bg-broth', lantern: 'bg-lantern', good: 'bg-good', bad: 'bg-bad', sky: 'bg-sky', sakura: 'bg-sakura' }
  const pct = Math.max(0, Math.min(1, value)) * 100
  return (
    <div className="h-4 overflow-hidden rounded-full border-(length:--bw) border-line bg-surface-2" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
      <motion.div className={`h-full origin-left rounded-full ${tones[tone]}`} initial={false} animate={{ scaleX: pct / 100 }} transition={reduce ? { duration: 0 } : arrival} />
    </div>
  )
}
