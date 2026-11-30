import { X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { Metaphor } from '../../shared/types'
import { getMetaphors } from '../lib/api'
import { useApp } from '../store/app'
import { Button } from './Button'
import { Chip } from './Chip'
import { Noodly } from './Noodly'

export const INTERESTS = ['Sports', 'Gaming', 'Music', 'Movies and TV', 'Anime', 'Cooking', 'Fashion', 'Social media', 'Space', 'Cars']

function InterestPicker({ onDone }: { onDone: (interests: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([])
  const toggle = (i: string) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length < 3 ? [...p, i] : p))
  return (
    <div className="flex flex-col gap-4">
      <p className="text-soft">Pick up to 3 things you are into. Noodly will explain concepts through them.</p>
      <div className="flex flex-wrap gap-2">
        {INTERESTS.map((i) => (
          <Chip key={i} selected={picked.includes(i)} onClick={() => toggle(i)}>
            {i}
          </Chip>
        ))}
      </div>
      <Button disabled={!picked.length} onClick={() => onDone(picked)} className="self-start">
        Explain it my way
      </Button>
    </div>
  )
}

function MetaphorSheet({ concept, explanation, onClose }: { concept: string; explanation?: string; onClose: () => void }) {
  const profile = useApp((s) => s.profile)
  const updateProfile = useApp((s) => s.updateProfile)
  const [interests, setInterests] = useState<string[]>(profile?.interests ?? [])
  const [state, setState] = useState<{ status: 'idle' | 'loading' | 'done' | 'error'; metaphors?: Metaphor[]; error?: string }>({ status: 'idle' })
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    closeRef.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!interests.length) return
    const controller = new AbortController()
    setState({ status: 'loading' })
    getMetaphors({ concept, explanation, interests }, controller.signal)
      .then((metaphors) => setState({ status: 'done', metaphors }))
      .catch((err: Error) => err.name !== 'AbortError' && setState({ status: 'error', error: err.message }))
    return () => controller.abort()
  }, [concept, explanation, interests])

  return (
    <motion.div className="fixed inset-0 z-40 flex items-end justify-center bg-bg-deep/70 sm:items-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tangled-title"
        className="panel max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-b-none p-6 sm:rounded-b-[24px]"
        initial={{ y: 40, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: 30, opacity: 0, transition: { duration: 0.15 } }}
        transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-start gap-3">
          <Noodly mood={state.status === 'loading' ? 'think' : 'happy'} size={48} />
          <div className="flex-1">
            <h2 id="tangled-title" className="font-display text-2xl leading-tight">
              Untangling “{concept}”
            </h2>
          </div>
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close" className="grid size-10 place-items-center rounded-full border-(length:--bw) border-line bg-surface-2">
            <X size={18} weight="bold" />
          </button>
        </div>

        {!interests.length && (
          <InterestPicker
            onDone={(picked) => {
              setInterests(picked)
              void updateProfile({ interests: picked })
            }}
          />
        )}
        {state.status === 'loading' && <p className="py-6 text-soft">Finding the right analogy...</p>}
        {state.status === 'error' && (
          <div className="flex flex-col items-start gap-3 py-2">
            <p className="text-bad">{state.error}</p>
            <Button variant="plain" size="sm" onClick={() => setInterests([...interests])}>
              Try again
            </Button>
          </div>
        )}
        {state.status === 'done' && (
          <div className="flex flex-col gap-4">
            {state.metaphors!.map((m, i) => (
              <motion.article key={i} className="inset p-4" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }}>
                {m.interest && <h3 className="font-display text-xl text-accent-text">If you are into {m.interest.toLowerCase()}</h3>}
                <p className="mt-2 leading-relaxed">{m.analogy}</p>
                {m.mapping.length > 0 && (
                  <dl className="mt-3 grid gap-1.5 text-sm">
                    {m.mapping.map((x, j) => (
                      <div key={j} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-3">
                        <dt className="font-extrabold">{x.part}</dt>
                        <dd className="text-soft">{x.means}</dd>
                      </div>
                    ))}
                  </dl>
                )}
              </motion.article>
            ))}
            <button type="button" className="self-start text-sm font-bold text-soft underline underline-offset-4" onClick={() => setInterests([])}>
              Change my interests
            </button>
          </div>
        )}
      </motion.div>
    </motion.div>
  )
}

/** "Still Tangled" button that opens real-world analogies for a concept. */
export function StillTangled({ concept, explanation, size = 'sm' }: { concept: string; explanation?: string; size?: 'sm' | 'md' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="plain" size={size} onClick={() => setOpen(true)}>
        Still tangled?
      </Button>
      <AnimatePresence>{open && <MetaphorSheet concept={concept} explanation={explanation} onClose={() => setOpen(false)} />}</AnimatePresence>
    </>
  )
}
