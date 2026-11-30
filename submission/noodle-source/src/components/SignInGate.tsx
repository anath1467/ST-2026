import { GoogleLogo } from '@phosphor-icons/react'
import { useState } from 'react'
import { googleAuthError, googleAuthUrl } from '../lib/googleAuth'
import { signInGuest } from '../lib/guestDevice'
import { supabase } from '../lib/supabase'
import { useApp } from '../store/app'
import { Button } from './Button'
import { Noodly } from './Noodly'

/** Visitors can try a guest account or save their progress with Google. */
export function SignInGate({ link }: { link: boolean }) {
  const [busy, setBusy] = useState<'link' | 'signin' | 'guest' | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function guest() {
    if (busy || !supabase) return
    setBusy('guest')
    setError(null)
    const client = supabase
    try {
      await signInGuest(client)
      await useApp.getState().boot()
    } catch {
      setError('Could not open your guest account. Please try again.')
      setBusy(null)
    }
  }

  async function go(kind: 'link' | 'signin') {
    if (busy) return
    setBusy(kind)
    setError(null)
    try {
      window.location.assign(await googleAuthUrl(kind, window.location.origin))
    } catch (err) {
      setError(googleAuthError(err))
      setBusy(null)
    }
  }

  return (
    <main className="grid min-h-dvh place-items-center p-4">
      <div className="panel flex w-full max-w-md flex-col items-center gap-4 p-6 text-center">
        <Noodly mood="happy" size={88} />
        <h1 className="font-display text-3xl leading-tight">{link ? 'Add your email to keep your progress' : 'Start studying with Noodle'}</h1>
        <p className="text-lg text-soft">
          {link
            ? 'You have been studying as a guest, so Noodle has no email for you yet. Add your Google email and everything you have made so far comes with you.'
            : 'Your study sets, XP and streak are saved to your Google account, so they follow you to every device. You get a welcome gift too.'}
        </p>
        {error && (
          <p role="alert" className="w-full rounded-xl border-(length:--bw) border-bad p-3 text-sm font-bold">
            {error}
          </p>
        )}
        <div className="flex w-full flex-col gap-2">
          <Button variant="plain" disabled={busy !== null} onClick={guest}>
            {busy === 'guest' ? 'Opening guest account…' : 'Continue as guest'}
          </Button>
          <p className="text-sm text-soft">Guests get 50p of AI usage total, shared across this network. Sign in for £5 of your own.</p>
          <Button size="lg" disabled={busy !== null} icon={<GoogleLogo size={22} weight="bold" aria-hidden />} onClick={() => go(link ? 'link' : 'signin')}>
            {busy ? 'Connecting…' : link ? 'Add my email with Google' : 'Continue with Google'}
          </Button>
          {link && (
            <Button variant="plain" disabled={busy !== null} onClick={() => go('signin')}>
              I already have a Noodle account
            </Button>
          )}
        </div>
        {link && <p className="text-sm text-soft">Using an account you already have opens that one instead, and this guest progress is not merged into it.</p>}
      </div>
    </main>
  )
}
