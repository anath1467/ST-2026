// Invitations from friends to a lecture room or a Showdown, shown at the top of every page so a live quiz can be
// joined while it is still open. Checked when the app opens, every 20 seconds while the tab is in view, and when
// the tab comes back into view.
import { Trophy, UsersThree } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { acceptRoomInvite, dismissLiveInvite, listLiveInvites, type LiveInvite } from '../lib/liveInvites'
import { colorFor } from '../lib/rooms'
import { useApp } from '../store/app'
import { Button } from './Button'
import { toast } from './Toaster'

const POLL_MS = 20_000

export function LiveInvites() {
  const account = useApp((s) => s.account)
  const profile = useApp((s) => s.profile)
  const navigate = useNavigate()
  const [invites, setInvites] = useState<LiveInvite[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const signedIn = account?.kind === 'supabase' && !account.isAnonymous

  const refresh = useCallback(async () => {
    try {
      setInvites(await listLiveInvites())
    } catch {
      // Invitations are a bonus: if the server does not have them yet, nothing shows.
    }
  }, [])

  useEffect(() => {
    if (!signedIn) return
    void refresh()
    const tick = window.setInterval(() => document.visibilityState === 'visible' && void refresh(), POLL_MS)
    const onShow = () => document.visibilityState === 'visible' && void refresh()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      window.clearInterval(tick)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [signedIn, refresh])

  if (!signedIn || invites.length === 0) return null

  async function join(invite: LiveInvite) {
    if (busy) return
    setBusy(invite.id)
    try {
      if (invite.kind === 'room') {
        const roomId = await acceptRoomInvite(invite.id, profile?.displayName || 'Classmate', colorFor(profile?.id ?? invite.id))
        navigate(`/app/room/${roomId}`)
      } else {
        await dismissLiveInvite(invite.id).catch(() => {})
        navigate(`/app/showdown?code=${invite.code}`)
      }
      setInvites((list) => list.filter((i) => i.id !== invite.id))
    } catch (err) {
      toast((err as Error).message || 'Could not join.', 'bad')
      void refresh()
    } finally {
      setBusy(null)
    }
  }

  async function dismiss(invite: LiveInvite) {
    setInvites((list) => list.filter((i) => i.id !== invite.id))
    await dismissLiveInvite(invite.id).catch(() => {})
  }

  return (
    <section aria-label="Invitations" className="mb-6 flex flex-col gap-2">
      <AnimatePresence initial={false}>
        {invites.slice(0, 3).map((invite) => {
          const who = invite.inviterName ?? 'A friend'
          const Icon = invite.kind === 'room' ? UsersThree : Trophy
          return (
            <motion.div
              key={invite.id}
              layout
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: 0.15 } }}
              className="panel flex flex-wrap items-center gap-3 p-3 pl-4"
              role="status"
            >
              <span className={`grid size-10 shrink-0 place-items-center rounded-control border-(length:--bw) border-line text-on-accent ${invite.kind === 'room' ? 'bg-sky' : 'bg-sakura'}`}>
                <Icon size={22} weight="fill" aria-hidden />
              </span>
              <p className="min-w-48 flex-1">
                <b>{who}</b> invited you to {invite.kind === 'room' ? 'annotate' : 'a Showdown'}
                {invite.title ? (
                  <>
                    {' '}
                    <b>{invite.title}</b>
                  </>
                ) : null}
                {invite.kind === 'showdown' && invite.code ? <span className="text-soft"> (code {invite.code})</span> : null}
              </p>
              <div className="flex gap-2">
                <Button size="sm" variant="primary" onClick={() => void join(invite)} disabled={busy === invite.id}>
                  {busy === invite.id ? 'Joining...' : 'Join'}
                </Button>
                <Button size="sm" variant="plain" onClick={() => void dismiss(invite)} disabled={busy === invite.id}>
                  Not now
                </Button>
              </div>
            </motion.div>
          )
        })}
      </AnimatePresence>
      {invites.length > 3 && <p className="text-sm text-soft">And {invites.length - 3} more.</p>}
    </section>
  )
}
