import { Ticket } from '@phosphor-icons/react'
import { useState } from 'react'
import { COSMETIC_BY_ID } from '../lib/cosmeticData'
import { useApp } from '../store/app'
import { Button } from './Button'
import { toast } from './Toaster'

/** Where a code is typed in. Codes hand out random free avatar items and wallpapers, and need a Google account. */
export function RedeemCode() {
  const account = useApp((s) => s.account)
  const redeemCode = useApp((s) => s.redeemCode)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [got, setGot] = useState<string[]>([])
  const signedIn = account?.kind === 'supabase' && !account.isAnonymous

  async function redeem() {
    if (busy || !code.trim()) return
    setBusy(true)
    setError(null)
    setGot([])
    try {
      const granted = await redeemCode(code)
      setGot(granted)
      setCode('')
      toast(granted.length ? `${granted.length} free items added.` : 'You already own everything that code could give.', 'good')
    } catch (err) {
      setError((err as Error).message || 'Could not redeem that code.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel flex flex-col gap-4 p-5" aria-labelledby="redeem-title">
      <div className="flex items-center gap-3">
        <Ticket size={36} weight="duotone" className="shrink-0 text-lantern" aria-hidden />
        <div>
          <h2 id="redeem-title" className="font-display text-3xl">
            Redeem a code
          </h2>
          <p className="text-soft">A code gives you 5 random avatar items and 5 random wallpapers for free.</p>
        </div>
      </div>

      {signedIn ? (
        <form
          className="flex flex-wrap gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void redeem()
          }}
        >
          <label className="min-w-52 flex-1">
            <span className="sr-only">Code</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Enter your code"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              maxLength={40}
              className="min-h-12 w-full rounded-control border-(length:--bw) border-line bg-surface-2 px-4 font-extrabold uppercase tracking-wide text-text outline-none placeholder:font-bold placeholder:normal-case placeholder:tracking-normal focus:border-sky"
            />
          </label>
          <Button type="submit" disabled={busy || !code.trim()}>
            {busy ? 'Redeeming…' : 'Redeem'}
          </Button>
        </form>
      ) : (
        <p className="inset px-4 py-3 font-bold">
          You must be signed in with Google to use redeem codes.
          {account?.kind === 'supabase' && ' Sign in under Account, above.'}
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl border-(length:--bw) border-bad p-3 text-sm font-bold">
          {error}
        </p>
      )}
      {got.length > 0 && (
        <div role="status" className="flex flex-col gap-2">
          <p className="font-bold">You got:</p>
          <ul className="flex flex-wrap gap-1.5">
            {got.map((id) => (
              <li key={id} className="rounded-full border-(length:--bw) border-line bg-surface-2 px-2.5 py-0.5 text-xs font-extrabold">
                {COSMETIC_BY_ID[id]?.name ?? id}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
