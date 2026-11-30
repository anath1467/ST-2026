import { AnimatePresence, motion } from 'motion/react'
import { create } from 'zustand'
import { useReduceMotion } from '../lib/motionPref'
import { tactile } from '../lib/motion'

type Tone = 'info' | 'good' | 'bad'
interface Toast {
  id: number
  text: string
  tone: Tone
}

const useToasts = create<{ toasts: Toast[] }>(() => ({ toasts: [] }))
let nextId = 1

export function toast(text: string, tone: Tone = 'info') {
  const id = nextId++
  useToasts.setState((s) => ({ toasts: [...s.toasts, { id, text, tone }] }))
  window.setTimeout(() => useToasts.setState((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3800)
}

const TONES: Record<Tone, string> = {
  info: 'bg-surface text-text',
  good: 'bg-good text-on-accent',
  bad: 'bg-bad text-on-accent',
}

export function Toaster() {
  const toasts = useToasts((s) => s.toasts)
  const reduce = useReduceMotion()
  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-24 z-50 flex flex-col items-center gap-2 md:bottom-6 md:left-auto md:right-6 md:items-end" aria-live="polite">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout={reduce ? false : 'position'}
            initial={{ opacity: 0, y: reduce ? 0 : 16, scale: reduce ? 1 : 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: reduce ? 0 : 8, transition: { duration: 0.14 } }}
            transition={tactile}
            className={`pointer-events-auto max-w-sm rounded-control border-(length:--bw) border-line px-4 py-3 text-sm font-bold shadow-(--sh-offset-m) ${TONES[t.tone]}`}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
