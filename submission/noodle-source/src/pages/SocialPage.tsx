import { useCallback, useEffect, useState } from 'react'
import { useSearchParams } from 'react-router'
import { ButtonLink } from '../components/Button'
import { Chip } from '../components/Chip'
import { FriendsPanel } from '../components/FriendsPanel'
import { GroupsPanel } from '../components/GroupsPanel'
import { Noodly } from '../components/Noodly'
import { GROUP_INVITES_ENABLED } from '../lib/groupInvites'
import { useApp } from '../store/app'

const TABS = ['friends', 'groups'] as const
type Tab = (typeof TABS)[number]
const LABELS: Record<Tab, string> = { friends: 'Friends', groups: 'Groups' }

const isTab = (value: string | null): value is Tab => TABS.some((t) => t === value)

/** Friends and study groups in one place. Signed-in Google accounts only: guests can vanish, and names are shown. */
export function SocialPage() {
  const repo = useApp((s) => s.repo)
  const account = useApp((s) => s.account)
  const canUse = account?.kind === 'supabase' && !account.isAnonymous
  const [params, setParams] = useSearchParams()
  const tab: Tab = isTab(params.get('tab')) ? (params.get('tab') as Tab) : 'friends'
  // What is waiting on each tab. The panels keep these up to date once they are open.
  const [requests, setRequests] = useState(0)
  const [invites, setInvites] = useState(0)

  const show = useCallback(
    (next: Tab) => setParams(next === 'friends' ? {} : { tab: next }, { replace: true }),
    [setParams],
  )

  // The counts on the tabs should be right before a tab has been opened. Anything that fails just shows no count.
  useEffect(() => {
    if (!canUse) return
    let alive = true
    repo.friends().then((f) => alive && setRequests(f.filter((x) => x.status === 'incoming').length), () => {})
    if (GROUP_INVITES_ENABLED) repo.groupInvites().then((g) => alive && setInvites(g.length), () => {})
    return () => {
      alive = false
    }
  }, [canUse, repo])

  const badge: Record<Tab, number> = { friends: requests, groups: invites }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <h1 className="font-display text-4xl md:text-5xl">Social</h1>
        <p className="mt-2 text-soft">Friends and study groups. Only the people you add or the groups you join can see you.</p>
      </div>

      {!canUse ? (
        <div className="panel flex flex-col items-center gap-3 p-8 text-center">
          <Noodly mood="think" size={72} />
          <p className="max-w-md font-bold">
            {account?.kind === 'supabase'
              ? 'You are playing as a guest. Sign in with Google to add friends and join groups.'
              : 'Friends and groups need a cloud account, and cloud sync is off right now.'}
          </p>
          {account?.kind === 'supabase' && <ButtonLink to="/app/settings">Go to Settings</ButtonLink>}
        </div>
      ) : (
        <>
          <div role="group" aria-label="Social sections" className="flex flex-wrap gap-2">
            {TABS.map((t) => (
              <Chip key={t} selected={t === tab} onClick={() => show(t)}>
                {LABELS[t]}
                {badge[t] > 0 && (
                  <span className="ml-2 rounded-full bg-bad px-1.5 text-xs text-on-accent tabular">
                    {badge[t]}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </Chip>
            ))}
          </div>

          {tab === 'friends' && <FriendsPanel onRequests={setRequests} />}
          {tab === 'groups' && <GroupsPanel onInvites={setInvites} />}
        </>
      )}
    </div>
  )
}
