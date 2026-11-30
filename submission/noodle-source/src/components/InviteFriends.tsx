// "Invite friends" for live activities: a button that opens your friends list, each with an Invite button. Friends
// need a Google account, so guests and local-only mode see nothing here.
import { UserPlus } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import type { Friend } from '../lib/repo/types'
import { useApp } from '../store/app'
import { Button, ButtonLink } from './Button'
import { toast } from './Toaster'

interface Props {
  /** What they are being invited to, for the list's label: "this room", "your Showdown". */
  what: string
  /** Sends one invitation. */
  onInvite: (friend: Friend) => Promise<void>
  /** Friends invited already, for example from an earlier visit. */
  invited?: string[]
  /** Friends to leave out because they are already there. */
  exclude?: string[]
}

export function InviteFriends({ what, onInvite, invited = [], exclude = [] }: Props) {
  const repo = useApp((s) => s.repo)
  const account = useApp((s) => s.account)
  const [open, setOpen] = useState(false)
  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [sent, setSent] = useState<Set<string>>(() => new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const canInvite = account?.kind === 'supabase' && !account.isAnonymous

  useEffect(() => {
    if (!open || friends || !canInvite) return
    let alive = true
    repo.friends().then(
      (all) => alive && setFriends(all.filter((f) => f.status === 'friend')),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [open, friends, repo, canInvite])

  if (!canInvite) return null

  const already = new Set([...invited, ...sent])
  const shown = (friends ?? []).filter((f) => !exclude.includes(f.id))

  async function invite(f: Friend) {
    if (busy) return
    setBusy(f.id)
    try {
      await onInvite(f)
      setSent((s) => new Set(s).add(f.id))
      toast(`Invitation sent to ${f.displayName}. They will see it in Noodle.`, 'good')
    } catch (err) {
      toast((err as Error).message || 'Could not send the invitation.', 'bad')
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex w-full flex-col gap-3">
      <Button variant="plain" size="sm" icon={<UserPlus weight="bold" aria-hidden />} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="self-start">
        {open ? 'Hide friends' : 'Invite friends'}
      </Button>
      {open && (
        <div className="inset p-3">
          {failed ? (
            <p role="alert" className="text-sm text-bad">
              Could not load your friends. Try again in a moment.
            </p>
          ) : !friends ? (
            <p className="text-sm text-soft">Loading your friends...</p>
          ) : shown.length === 0 ? (
            <div className="flex flex-wrap items-center gap-3 text-sm text-soft">
              <span>{friends.length ? `All your friends are already in ${what}.` : 'You have not added any friends yet.'}</span>
              <ButtonLink to="/app/social" variant="plain" size="sm">
                Add friends
              </ButtonLink>
            </div>
          ) : (
            <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto" aria-label={`Invite friends to ${what}`}>
              {shown.map((f) => (
                <li key={f.id} className="flex items-center gap-3 rounded-xl bg-surface px-3 py-2">
                  <span className="min-w-0 flex-1 truncate font-bold">{f.displayName}</span>
                  {already.has(f.id) ? (
                    <Button size="sm" variant="plain" onClick={() => void invite(f)} disabled={busy === f.id} aria-label={`Invite ${f.displayName} again`}>
                      Invited
                    </Button>
                  ) : (
                    <Button size="sm" variant="sky" onClick={() => void invite(f)} disabled={busy === f.id}>
                      {busy === f.id ? 'Sending...' : 'Invite'}
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
