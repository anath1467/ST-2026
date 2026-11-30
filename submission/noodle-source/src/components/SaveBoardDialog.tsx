import { FloppyDisk } from '@phosphor-icons/react'
import { motion, useReducedMotionConfig } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { Button } from './Button'

interface Props {
  /** `leave` is asked on the way out of an edited board: save it, drop the changes, or stay. */
  mode: 'save' | 'leave'
  initialTitle: string
  busy: boolean
  onSave: (title: string) => void
  /** Only for `leave`. */
  onDiscard?: () => void
  onCancel: () => void
}

/** Asks whether to keep a whiteboard, and what to call it. Replaces the browser's own boxes, which cannot take a name. */
export function SaveBoardDialog({ mode, initialTitle, busy, onSave, onDiscard, onCancel }: Props) {
  const [title, setTitle] = useState(initialTitle)
  const input = useRef<HTMLInputElement>(null)
  const reduce = useReducedMotionConfig()

  useEffect(() => {
    input.current?.focus()
    input.current?.select()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onCancel()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
    // Only the first render's callbacks matter: the dialog is opened and closed by its parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const name = title.trim() || initialTitle

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="absolute inset-0 -z-10 bg-black/60" aria-hidden />
      <motion.form
        role="dialog"
        aria-modal="true"
        aria-label={mode === 'leave' ? 'Save this whiteboard?' : 'Save this whiteboard'}
        initial={{ opacity: 0, y: reduce ? 0 : 24, scale: reduce ? 1 : 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className="panel flex w-full max-w-md flex-col gap-4 p-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (!busy) onSave(name)
        }}
      >
        <div className="flex flex-col gap-1.5">
          <h2 className="font-display text-2xl leading-tight">{mode === 'leave' ? 'Save this whiteboard?' : 'Save this whiteboard'}</h2>
          <p className="text-soft">
            {mode === 'leave' ? 'You have changes that are not saved. Save them to open this board again later from the personal tutor page.' : 'It is kept on this device, and you can open it again from the personal tutor page.'}
          </p>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-sm font-bold text-soft">Name</span>
          <input ref={input} className="field w-full" maxLength={80} value={title} placeholder={initialTitle} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="plain" onClick={onCancel} disabled={busy}>
            {mode === 'leave' ? 'Keep editing' : 'Cancel'}
          </Button>
          {mode === 'leave' && onDiscard && (
            <Button variant="danger" onClick={onDiscard} disabled={busy}>
              Do not save
            </Button>
          )}
          <Button type="submit" icon={<FloppyDisk weight="fill" />} disabled={busy}>
            {busy ? 'Saving...' : 'Save'}
          </Button>
        </div>
      </motion.form>
    </div>
  )
}
