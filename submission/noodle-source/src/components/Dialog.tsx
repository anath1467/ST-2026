// In-app replacements for the browser's confirm() and prompt() boxes, which look out of place and cannot be styled.
import { Warning } from '@phosphor-icons/react'
import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import { dismiss, tactile } from '../lib/motion'
import { useEffect, useRef } from 'react'
import { create } from 'zustand'
import { Button } from './Button'

interface ConfirmRequest {
  kind: 'confirm'
  title: string
  message: string
  confirm: string
  /** Style the confirm button as a risky action. */
  danger: boolean
  done: (ok: boolean) => void
}

interface CopyRequest {
  kind: 'copy'
  title: string
  message: string
  text: string
  done: () => void
}

type Request = ConfirmRequest | CopyRequest

const useDialog = create<{ current: Request | null }>(() => ({ current: null }))

/** Asks a yes or no question in a popup. Resolves true when they confirm, and false if they cancel or dismiss it. */
export function confirmDialog(opts: { title: string; message: string; confirm?: string; danger?: boolean }): Promise<boolean> {
  return new Promise((resolve) => {
    useDialog.setState({ current: { kind: 'confirm', title: opts.title, message: opts.message, confirm: opts.confirm ?? 'Yes', danger: opts.danger ?? false, done: resolve } })
  })
}

/** Shows some text to copy by hand, for when the clipboard is not available. */
export function copyDialog(title: string, text: string, message = 'Your browser would not copy it for you. Select it and copy it yourself.'): Promise<void> {
  return new Promise((resolve) => {
    useDialog.setState({ current: { kind: 'copy', title, message, text, done: resolve } })
  })
}

export function DialogHost() {
  const request = useDialog((s) => s.current)
  const reduce = useReducedMotionConfig()
  const box = useRef<HTMLDivElement>(null)

  const close = (ok = false) => {
    if (!request) return
    useDialog.setState({ current: null })
    if (request.kind === 'confirm') request.done(ok)
    else request.done()
  }

  useEffect(() => {
    if (!request) return
    // Safest choice first: Cancel for a question, the text for a copy box.
    const target = request.kind === 'copy' ? box.current?.querySelector<HTMLElement>('input') : box.current?.querySelector<HTMLElement>('[data-cancel]')
    target?.focus()
    if (target instanceof HTMLInputElement) target.select()
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close(false)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
    // close only reads the request it was made for.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request])

  return (
    <AnimatePresence>
    {request && <motion.div key="dialog" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={dismiss} className="fixed inset-0 z-[60] grid place-items-center p-4" onMouseDown={(e) => e.target === e.currentTarget && close(false)}>
      <div className="absolute inset-0 -z-10 bg-black/60" aria-hidden />
      <motion.div
        ref={box}
        role={request.kind === 'confirm' ? 'alertdialog' : 'dialog'}
        aria-modal="true"
        aria-label={request.title}
        initial={{ opacity: 0, y: reduce ? 0 : 24, scale: reduce ? 1 : 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: reduce ? 0 : 8, scale: reduce ? 1 : 0.98, transition: dismiss }}
        transition={tactile}
        className="panel flex w-full max-w-md flex-col gap-4 p-6"
      >
        <div className="flex items-start gap-3">
          {request.kind === 'confirm' && request.danger && <Warning size={30} weight="fill" className="mt-0.5 shrink-0 text-bad" aria-hidden />}
          <div className="flex flex-col gap-1.5">
            <h2 className="font-display text-2xl leading-tight">{request.title}</h2>
            <p className="text-soft">{request.message}</p>
          </div>
        </div>
        {request.kind === 'copy' && <input readOnly className="field w-full" value={request.text} aria-label={request.title} onFocus={(e) => e.currentTarget.select()} />}
        <div className="flex flex-wrap justify-end gap-2">
          {request.kind === 'confirm' ? (
            <>
              <Button variant="plain" data-cancel onClick={() => close(false)}>
                Cancel
              </Button>
              <Button variant={request.danger ? 'danger' : 'primary'} onClick={() => close(true)}>
                {request.confirm}
              </Button>
            </>
          ) : (
            <Button onClick={() => close()}>Done</Button>
          )}
        </div>
      </motion.div>
    </motion.div>}
    </AnimatePresence>
  )
}
