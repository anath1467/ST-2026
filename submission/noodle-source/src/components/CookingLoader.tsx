import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { Button } from './Button'
import { RamenScene } from './RamenScene'

// Honest waiting state: no fake percentage, just what is happening and how long it has taken.
const STEPS = ['Reading your notes', 'Picking out the key ideas', 'Cooking your activity', 'Plating it up']

export function CookingLoader({ what, onCancel }: { what: string; onCancel?: () => void }) {
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [])

  const step = STEPS[Math.min(STEPS.length - 1, Math.floor(seconds / 5))]

  return (
    <div className="panel mx-auto flex max-w-xl flex-col items-center gap-5 px-6 py-12 text-center" role="status" aria-live="polite">
      <RamenScene />
      <div>
        <h2 className="font-display text-3xl">Cooking {what}</h2>
        <p className="mt-2 flex justify-center gap-1.5 overflow-hidden text-soft">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={step} initial={{ y: '100%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-100%', opacity: 0 }} transition={{ duration: 0.25 }}>
              {step}.
            </motion.span>
          </AnimatePresence>
          <span className="tabular">{seconds}s</span>
        </p>
      </div>
      {seconds >= 20 && <p className="max-w-sm text-sm text-soft">The free AI can take up to a minute when it is busy. Hang tight.</p>}
      {onCancel && (
        <Button variant="plain" size="sm" onClick={onCancel}>
          Cancel
        </Button>
      )}
    </div>
  )
}
