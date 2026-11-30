import { Gift, GoogleLogo } from '@phosphor-icons/react'
import { motion, useReducedMotionConfig } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { COSMETIC_BY_ID, isAvatarKind } from '../lib/cosmeticData'
import { googleAuthError, googleAuthUrl } from '../lib/googleAuth'
import { useApp } from '../store/app'
import { Button } from './Button'
import { Noodly } from './Noodly'

const SEEN = 'noodle:welcome-seen'

function seenBefore(): boolean {
  try {
    return localStorage.getItem(SEEN) === '1'
  } catch {
    // Storage blocked: ask again next time rather than never.
    return false
  }
}

/** A centred box over a dimmed page. Escape and the backdrop close it, and focus starts inside it. */
function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const reduce = useReducedMotionConfig()
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.querySelector<HTMLElement>('button, a')?.focus()
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 grid place-items-center p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="absolute inset-0 -z-10 bg-black/60" aria-hidden />
      <motion.div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        initial={{ opacity: 0, y: reduce ? 0 : 24, scale: reduce ? 1 : 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 320, damping: 26 }}
        className="panel flex w-full max-w-md flex-col items-center gap-4 p-6 text-center"
      >
        {children}
      </motion.div>
    </div>
  )
}

/** Shown once, on the first visit to the home page as a guest: sign up with Google for a free gift. */
export function GuestInvite() {
  const account = useApp((s) => s.account)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const guest = account?.kind === 'supabase' && account.isAnonymous

  useEffect(() => {
    if (guest && !seenBefore()) setOpen(true)
  }, [guest])

  function close() {
    try {
      localStorage.setItem(SEEN, '1')
    } catch {
      // Not saving the choice only means it can show again.
    }
    setOpen(false)
  }

  async function signUp() {
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      // Linking keeps the guest's progress. The gift is handed over when Google sends them back.
      const url = await googleAuthUrl('link', window.location.origin)
      close()
      window.location.assign(url)
    } catch (err) {
      setError(googleAuthError(err))
      setBusy(false)
    }
  }

  if (!open) return null
  return (
    <Modal title="Free gift for signing up" onClose={close}>
      <Noodly mood="cheer" size={84} />
      <h2 className="font-display text-3xl leading-tight">Sign up with Google, get a free gift</h2>
      <p className="text-lg text-soft">
        <strong className="text-text">10 avatar items</strong> and <strong className="text-text">10 wallpapers</strong>, picked at random, plus your progress is kept on every device.
      </p>
      {error && (
        <p role="alert" className="w-full rounded-xl border-(length:--bw) border-bad p-3 text-sm font-bold">
          {error}
        </p>
      )}
      <div className="flex w-full flex-col gap-2">
        <Button size="lg" disabled={busy} icon={<GoogleLogo size={22} weight="bold" aria-hidden />} onClick={signUp}>
          {busy ? 'Connecting…' : 'Sign up with Google'}
        </Button>
        <Button variant="plain" onClick={close}>
          Maybe later
        </Button>
      </div>
    </Modal>
  )
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Shown right after the Google sign-up gift arrives, listing what was handed over. */
export function GiftDialog() {
  const gift = useApp((s) => s.gift)
  const dismiss = useApp((s) => s.dismissGift)
  const navigate = useNavigate()
  if (!gift) return null
  const wallpapers = gift.filter((id) => COSMETIC_BY_ID[id]?.slot === 'wallpaper')
  const avatar = gift.filter((id) => COSMETIC_BY_ID[id] && isAvatarKind(COSMETIC_BY_ID[id].slot))
  return (
    <Modal title="Your sign-up gift" onClose={dismiss}>
      <Gift size={64} weight="duotone" className="text-sakura" aria-hidden />
      <h2 className="font-display text-3xl leading-tight">Welcome gift unlocked</h2>
      <p className="text-lg text-soft">
        You got {plural(avatar.length, 'avatar item', 'avatar items')} and {plural(wallpapers.length, 'wallpaper', 'wallpapers')}, picked at random.
      </p>
      <ul className="flex max-h-40 w-full flex-wrap justify-center gap-1.5 overflow-y-auto" aria-label="What you got">
        {gift.map((id) => (
          <li key={id} className="rounded-full border-(length:--bw) border-line bg-surface-2 px-2.5 py-0.5 text-xs font-extrabold">
            {COSMETIC_BY_ID[id]?.name ?? id}
          </li>
        ))}
      </ul>
      <div className="flex w-full flex-col gap-2">
        <Button
          size="lg"
          onClick={() => {
            dismiss()
            navigate('/app/customise')
          }}
        >
          Take a look
        </Button>
        <Button variant="plain" onClick={dismiss}>
          Later
        </Button>
      </div>
    </Modal>
  )
}
