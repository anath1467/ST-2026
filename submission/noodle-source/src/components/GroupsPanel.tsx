import { Check, Copy, Crown, Fire, SignOut, Trash, UserMinus, UserPlus, UsersThree, X } from '@phosphor-icons/react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Button } from './Button'
import { ChipGroup } from './Chip'
import { confirmDialog, copyDialog } from './Dialog'
import { Noodly } from './Noodly'
import { toast } from './Toaster'
import type { GroupInvite, GroupMember, GroupPeriod, InviteCandidate, StudyGroup } from '../lib/repo/types'
import { GROUP_INVITES_ENABLED } from '../lib/groupInvites'
import { useApp } from '../store/app'

/** A group code is eight characters, shown in two halves so it is easy to read out. */
export const prettyGroupCode = (code: string) => (code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code)

function Board({ group, period, onChanged }: { group: StudyGroup; period: GroupPeriod; onChanged: () => void }) {
  const repo = useApp((s) => s.repo)
  const [rows, setRows] = useState<GroupMember[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let alive = true
    setFailed(false)
    repo.groupLeaderboard(group.id, period).then(
      (r) => alive && setRows(r),
      () => alive && setFailed(true),
    )
    return () => {
      alive = false
    }
  }, [repo, group.id, period, version])

  async function remove(member: GroupMember) {
    const ok = await confirmDialog({
      title: `Remove ${member.displayName}?`,
      message: 'They leave the group and its leaderboard. They can join again with the code.',
      confirm: 'Remove',
      danger: true,
    })
    if (!ok || busy) return
    setBusy(true)
    try {
      await repo.removeGroupMember(group.id, member.userId)
      setVersion((v) => v + 1)
      onChanged()
    } catch (err) {
      toast((err as Error).message || 'Could not remove them.', 'bad')
    } finally {
      setBusy(false)
    }
  }

  if (failed) return <p role="alert" className="text-bad">Could not load the leaderboard. Please try again.</p>
  if (!rows) return <p className="text-soft">Loading...</p>

  return (
    <ol className="flex flex-col gap-2" aria-label={`${group.name} leaderboard`}>
      {rows.map((m) => (
        <li key={m.userId} className={`flex items-center gap-3 rounded-xl px-3 py-2 ${m.isYou ? 'bg-sky/20' : 'bg-surface-2'}`}>
          <span className="w-8 text-center font-display text-xl tabular">{m.rank}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">
              {m.displayName}
              {m.isYou && <span className="text-soft"> (you)</span>}
            </span>
            <span className="block text-sm text-soft">
              <Fire weight="fill" size={14} className="mb-0.5 inline text-lantern" aria-hidden />
              <span className="tabular"> {m.currentStreak}</span>
              <span className="sr-only"> day streak</span>
            </span>
          </span>
          <span className="font-display text-lg tabular">
            {m.xp.toLocaleString()} <span className="text-sm text-soft">XP</span>
          </span>
          {group.isOwner && !m.isYou && (
            <Button size="sm" variant="plain" disabled={busy} icon={<UserMinus weight="bold" aria-hidden />} onClick={() => void remove(m)}>
              <span className="sr-only">Remove {m.displayName}</span>
            </Button>
          )}
        </li>
      ))}
    </ol>
  )
}

/** Your friends who are not in the group yet. An invited friend sees it on their Groups tab and chooses to join. */
function InviteFriends({ group }: { group: StudyGroup }) {
  const repo = useApp((s) => s.repo)
  const [list, setList] = useState<InviteCandidate[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setList(await repo.inviteCandidates(group.id))
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [repo, group.id])

  useEffect(() => {
    void load()
  }, [load])

  async function invite(c: InviteCandidate) {
    if (busy) return
    setBusy(c.id)
    try {
      await repo.inviteToGroup(group.id, c.id)
      toast(`Invitation sent to ${c.displayName}.`, 'good')
      await load()
    } catch (err) {
      toast((err as Error).message || 'Could not send the invitation.', 'bad')
    } finally {
      setBusy(null)
    }
  }

  if (failed) return <p role="alert" className="text-bad">Could not load your friends. The invitations update may not be installed on the server yet.</p>
  if (!list) return <p className="text-soft">Loading...</p>
  if (list.length === 0) return <p className="text-soft">All your friends are already in this group. Add more friends on the Friends tab, or share the code.</p>

  return (
    <ul className="flex flex-col gap-2" aria-label={`Invite friends to ${group.name}`}>
      {list.map((c) => (
        <li key={c.id} className="flex items-center gap-3 rounded-xl bg-surface-2 px-3 py-2">
          <span className="min-w-0 flex-1 truncate font-bold">{c.displayName}</span>
          {c.invited ? (
            <Button size="sm" variant="plain" disabled>
              Invited
            </Button>
          ) : (
            <Button size="sm" disabled={busy !== null} icon={<UserPlus weight="bold" aria-hidden />} onClick={() => void invite(c)}>
              <span aria-hidden>Invite</span>
              <span className="sr-only">Invite {c.displayName} to {group.name}</span>
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}

/** Make, join and run study groups. The Social page only shows this to signed-in accounts. */
export function GroupsPanel({ onInvites }: { onInvites?: (count: number) => void }) {
  const repo = useApp((s) => s.repo)

  const [groups, setGroups] = useState<StudyGroup[] | null>(null)
  const [invites, setInvites] = useState<GroupInvite[]>([])
  const [inviteOpen, setInviteOpen] = useState<string | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [period, setPeriod] = useState<GroupPeriod>('week')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    try {
      const list = await repo.groups()
      setGroups(list)
      setOpenId((current) => (current && list.some((g) => g.id === current) ? current : (list[0]?.id ?? null)))
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
    if (!GROUP_INVITES_ENABLED) return
    try {
      const waiting = await repo.groupInvites()
      setInvites(waiting)
      onInvites?.(waiting.length)
    } catch {
      // Invitations only show once the server has them. The groups list reports its own failure.
    }
  }, [repo, onInvites])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function act(key: string, task: () => Promise<void>) {
    if (busy) return
    setBusy(key)
    try {
      await task()
    } catch (err) {
      toast((err as Error).message || 'That did not work. Please try again.', 'bad')
    } finally {
      setBusy(null)
    }
  }

  const create = (event: FormEvent) => {
    event.preventDefault()
    const clean = name.trim().replace(/\s+/g, ' ')
    if (clean.length < 2) return toast('Give the group a name of at least 2 letters.', 'bad')
    void act('create', async () => {
      const made = await repo.createGroup(clean)
      setName('')
      await refresh()
      setOpenId(made.id)
      toast(`${made.name} is ready. Share its code to let people in.`, 'good')
    })
  }

  const join = (event: FormEvent) => {
    event.preventDefault()
    if (!code.trim()) return
    void act('join', async () => {
      const id = await repo.joinGroup(code)
      setCode('')
      await refresh()
      setOpenId(id)
      toast('You joined the group.', 'good')
    })
  }

  async function copyCode(g: StudyGroup) {
    try {
      await navigator.clipboard.writeText(g.code)
      toast('Code copied. Share it with your cohort.', 'good')
    } catch {
      await copyDialog('Copy this group code', g.code)
    }
  }

  const answer = (invite: GroupInvite, accept: boolean) =>
    void act(`invite-${invite.groupId}`, async () => {
      await repo.respondGroupInvite(invite.groupId, accept)
      await refresh()
      if (accept) {
        setOpenId(invite.groupId)
        toast(`You joined ${invite.groupName}.`, 'good')
      }
    })

  async function leave(g: StudyGroup) {
    const ok = await confirmDialog({
      title: `Leave ${g.name}?`,
      message: g.isOwner ? (g.memberCount > 1 ? 'The next person to have joined takes over the group.' : 'You are the only member, so the group will close.') : 'You can join again later with the code.',
      confirm: 'Leave',
      danger: true,
    })
    if (ok) void act(g.id, async () => { await repo.leaveGroup(g.id); await refresh() })
  }

  async function remove(g: StudyGroup) {
    const ok = await confirmDialog({ title: `Delete ${g.name}?`, message: 'Everyone is removed and the leaderboard goes away. It cannot be undone.', confirm: 'Delete group', danger: true })
    if (ok) void act(g.id, async () => { await repo.deleteGroup(g.id); await refresh() })
  }

  return (
    <div className="flex flex-col gap-6">
      <p className="text-soft">
        Make a group for your course or cohort, {GROUP_INVITES_ENABLED ? 'invite your friends or share its code' : 'share its code'}, and race each other on a leaderboard that is only for the group.
      </p>

      {GROUP_INVITES_ENABLED && invites.length > 0 && (
        <section className="panel flex flex-col gap-3 border-sky bg-sky/10 p-5" aria-labelledby="group-invites-title">
          <h2 id="group-invites-title" className="font-display text-2xl">
            Group invitations <span className="tabular text-soft">({invites.length})</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {invites.map((i) => (
              <li key={i.groupId} className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-2 px-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{i.groupName}</span>
                  <span className="block text-sm text-soft">
                    {i.inviterName ? `${i.inviterName} invited you` : 'You were invited'} · {i.memberCount} {i.memberCount === 1 ? 'member' : 'members'}
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <Button size="sm" variant="good" disabled={busy !== null} icon={<Check weight="bold" aria-hidden />} onClick={() => answer(i, true)}>
                    <span aria-hidden>Join</span>
                    <span className="sr-only">Join {i.groupName}</span>
                  </Button>
                  <Button size="sm" variant="plain" disabled={busy !== null} icon={<X weight="bold" aria-hidden />} onClick={() => answer(i, false)}>
                    <span aria-hidden>Decline</span>
                    <span className="sr-only">Decline the invitation to {i.groupName}</span>
                  </Button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <form className="panel flex flex-col gap-3 p-5" onSubmit={create} aria-labelledby="make-title">
          <h2 id="make-title" className="font-display text-2xl">Make a group</h2>
          <label className="flex flex-col gap-2">
            <span className="font-extrabold">Name</span>
            <input className="field" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} placeholder="Biology Year 2" />
          </label>
          <Button type="submit" className="self-start" disabled={busy !== null}>{busy === 'create' ? 'Making…' : 'Make group'}</Button>
        </form>
        <form className="panel flex flex-col gap-3 p-5" onSubmit={join} aria-labelledby="join-title">
          <h2 id="join-title" className="font-display text-2xl">Join with a code</h2>
          <label className="flex flex-col gap-2">
            <span className="font-extrabold">Group code</span>
            <input className="field uppercase" maxLength={12} autoCapitalize="characters" autoComplete="off" spellCheck={false} value={code} onChange={(e) => setCode(e.target.value)} placeholder="9F3A-1C07" />
          </label>
          <Button type="submit" variant="sky" className="self-start" disabled={busy !== null || !code.trim()}>{busy === 'join' ? 'Joining…' : 'Join group'}</Button>
        </form>
      </div>

      {loadError && (
        <p className="text-bad" role="alert">
          Could not load your groups. The study groups update may not be installed on the server yet.
        </p>
      )}

      {groups?.length === 0 && (
        <div className="flex items-center gap-4">
          <Noodly mood="happy" size={56} />
          <p className="font-bold">You are not in a group yet. Make one above, or ask a classmate for their code.</p>
        </div>
      )}

      {groups?.map((g) => {
        const open = g.id === openId
        const inviting = g.id === inviteOpen
        return (
          <section key={g.id} className="panel flex flex-col gap-4 p-5" aria-labelledby={`g-${g.id}`}>
            <div className="flex flex-wrap items-center gap-3">
              <UsersThree size={32} weight="duotone" className="shrink-0 text-sky" aria-hidden />
              <div className="min-w-0 flex-1">
                <h2 id={`g-${g.id}`} className="truncate font-display text-2xl">{g.name}</h2>
                <p className="text-sm text-soft">
                  {g.memberCount} {g.memberCount === 1 ? 'member' : 'members'}
                  {g.isOwner ? (
                    <> · <Crown size={14} weight="fill" className="mb-0.5 inline text-broth" aria-hidden /> You run this group</>
                  ) : g.ownerName ? (
                    <> · Run by {g.ownerName}</>
                  ) : null}
                </p>
              </div>
              <Button size="sm" variant="plain" icon={<Copy weight="bold" aria-hidden />} onClick={() => void copyCode(g)}>
                <span className="tabular">{prettyGroupCode(g.code)}</span>
                <span className="sr-only">Copy the group code</span>
              </Button>
              <Button size="sm" variant="plain" aria-expanded={open} onClick={() => setOpenId(open ? null : g.id)}>
                {open ? 'Hide leaderboard' : 'Leaderboard'}
              </Button>
            </div>

            {open && (
              <>
                <ChipGroup
                  label="Ranked by"
                  value={period}
                  options={[
                    { value: 'week', label: 'This week' },
                    { value: 'all', label: 'All time' },
                  ]}
                  onChange={setPeriod}
                />
                <Board group={g} period={period} onChanged={() => void refresh()} />
              </>
            )}

            {GROUP_INVITES_ENABLED && inviting && <InviteFriends group={g} />}

            <div className="flex flex-wrap gap-2">
              {GROUP_INVITES_ENABLED && (
                <Button size="sm" variant="plain" aria-expanded={inviting} icon={<UserPlus weight="bold" aria-hidden />} onClick={() => setInviteOpen(inviting ? null : g.id)}>
                  Invite friends
                </Button>
              )}
              <Button size="sm" variant="plain" disabled={busy !== null} icon={<SignOut weight="bold" aria-hidden />} onClick={() => void leave(g)}>
                Leave
              </Button>
              {g.isOwner && (
                <Button size="sm" variant="plain" disabled={busy !== null} icon={<Trash weight="bold" aria-hidden />} onClick={() => void remove(g)}>
                  Delete group
                </Button>
              )}
            </div>
          </section>
        )
      })}
    </div>
  )
}
