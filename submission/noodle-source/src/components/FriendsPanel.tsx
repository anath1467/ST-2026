import { Check, Fire, MagnifyingGlass, UserMinus, UserPlus, X } from '@phosphor-icons/react'
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from './Button'
import { confirmDialog } from './Dialog'
import { Noodly } from './Noodly'
import { toast } from './Toaster'
import type { Friend, NoodlerHit } from '../lib/repo/types'
import { useApp } from '../store/app'

function Row({ name, detail, children }: { name: string; detail: React.ReactNode; children: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 rounded-xl bg-surface-2 px-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block truncate font-bold">{name}</span>
        <span className="block text-sm text-soft">{detail}</span>
      </span>
      <span className="flex shrink-0 items-center gap-2">{children}</span>
    </li>
  )
}

/** Search, requests and the friend list. The Social page only shows this to signed-in accounts. */
export function FriendsPanel({ onRequests }: { onRequests?: (count: number) => void }) {
  const repo = useApp((s) => s.repo)

  const [friends, setFriends] = useState<Friend[] | null>(null)
  const [loadError, setLoadError] = useState(false)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<{ query: string; list: NoodlerHit[] } | null>(null)
  const [searching, setSearching] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  // Answers can come back out of order, so only the latest search is allowed to show.
  const searchId = useRef(0)

  const refresh = useCallback(async () => {
    try {
      const list = await repo.friends()
      setFriends(list)
      onRequests?.(list.filter((f) => f.status === 'incoming').length)
      setLoadError(false)
    } catch {
      setLoadError(true)
    }
  }, [repo, onRequests])

  useEffect(() => {
    void refresh()
  }, [refresh])

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = query.trim().replace(/\s+/g, ' ')
    if (text.length < 2) {
      toast('Type at least 2 letters of their username.', 'bad')
      return
    }
    const mine = ++searchId.current
    setSearching(true)
    try {
      const list = await repo.searchNoodlers(text)
      if (mine === searchId.current) setHits({ query: text, list })
    } catch (err) {
      if (mine === searchId.current) toast((err as Error).message || 'Could not search. Please try again.', 'bad')
    } finally {
      if (mine === searchId.current) setSearching(false)
    }
  }

  async function act(id: string, task: () => Promise<string | void>) {
    if (busy) return
    setBusy(id)
    try {
      const message = await task()
      if (message) toast(message, 'good')
    } catch (err) {
      toast((err as Error).message || 'That did not work. Please try again.', 'bad')
    } finally {
      await refresh()
      setBusy(null)
    }
  }

  const add = (id: string, name: string) =>
    act(id, async () => ((await repo.requestFriend(id)) === 'friends' ? `You and ${name} are friends.` : `Request sent to ${name}.`))
  const accept = (f: Pick<Friend, 'id' | 'displayName'>) =>
    act(f.id, async () => {
      await repo.respondFriend(f.id, true)
      return `You and ${f.displayName} are friends.`
    })
  const decline = (f: Friend) => act(f.id, () => repo.respondFriend(f.id, false))
  const cancel = (f: Friend) => act(f.id, () => repo.removeFriend(f.id))
  async function remove(f: Friend) {
    const ok = await confirmDialog({
      title: `Remove ${f.displayName}?`,
      message: 'You will stop seeing each other on the leaderboard. You can add each other again later.',
      confirm: 'Remove',
      danger: true,
    })
    if (ok) void act(f.id, () => repo.removeFriend(f.id))
  }

  const relationOf = (hit: NoodlerHit) => friends?.find((f) => f.id === hit.id)?.status ?? hit.relation
  const incoming = friends?.filter((f) => f.status === 'incoming') ?? []
  const outgoing = friends?.filter((f) => f.status === 'outgoing') ?? []
  const accepted = (friends?.filter((f) => f.status === 'friend') ?? []).sort((a, b) => b.xp - a.xp)

  return (
    <div className="flex flex-col gap-6">
      <p className="text-soft">Add friends by username. Once they accept, you appear on each other's XP leaderboard. Nobody else does.</p>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="find-title">
        <h2 id="find-title" className="font-display text-2xl">
          Find a noodler
        </h2>
        <form className="flex flex-wrap items-end gap-3" onSubmit={search} role="search">
          <label className="flex min-w-48 flex-1 flex-col gap-2">
            <span className="font-extrabold">Username</span>
            <input
              className="field"
              type="search"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={30}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Start typing their name"
            />
          </label>
          <Button type="submit" disabled={searching} icon={<MagnifyingGlass weight="bold" aria-hidden />}>
            {searching ? 'Searching…' : 'Search'}
          </Button>
        </form>
        {hits && (
          <div aria-live="polite">
            {hits.list.length === 0 ? (
              <p className="text-soft">Nobody has a username starting with "{hits.query}". Check the spelling. Guests cannot be found until they sign in with Google.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {hits.list.map((hit) => {
                  const relation = relationOf(hit)
                  return (
                    <Row key={hit.id} name={hit.displayName} detail={`${hit.xp} XP`}>
                      {relation === 'none' && (
                        <Button size="sm" disabled={busy !== null} icon={<UserPlus weight="bold" aria-hidden />} onClick={() => add(hit.id, hit.displayName)}>
                          <span aria-hidden>Add</span>
                          <span className="sr-only">Add {hit.displayName} as a friend</span>
                        </Button>
                      )}
                      {relation === 'outgoing' && (
                        <Button size="sm" variant="plain" disabled>
                          Requested
                        </Button>
                      )}
                      {relation === 'incoming' && (
                        <Button size="sm" variant="good" disabled={busy !== null} icon={<Check weight="bold" aria-hidden />} onClick={() => accept({ id: hit.id, displayName: hit.displayName })}>
                          <span aria-hidden>Accept</span>
                          <span className="sr-only">Accept {hit.displayName}'s request</span>
                        </Button>
                      )}
                      {relation === 'friend' && (
                        <Button size="sm" variant="plain" disabled>
                          Friends
                        </Button>
                      )}
                    </Row>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </section>

      {loadError && (
        <p className="text-bad" role="alert">
          Could not load your friends. The friends update may not be installed on the server yet.
        </p>
      )}

      {incoming.length > 0 && (
        <section className="panel flex flex-col gap-3 border-sky bg-sky/10 p-5" aria-labelledby="incoming-title">
          <h2 id="incoming-title" className="font-display text-2xl">
            Friend requests <span className="tabular text-soft">({incoming.length})</span>
          </h2>
          <ul className="flex flex-col gap-2">
            {incoming.map((f) => (
              <Row key={f.id} name={f.displayName} detail={`${f.xp} XP`}>
                <Button size="sm" variant="good" disabled={busy !== null} icon={<Check weight="bold" aria-hidden />} onClick={() => accept(f)}>
                  <span aria-hidden>Accept</span>
                  <span className="sr-only">Accept {f.displayName}'s request</span>
                </Button>
                <Button size="sm" variant="plain" disabled={busy !== null} icon={<X weight="bold" aria-hidden />} onClick={() => decline(f)}>
                  <span aria-hidden>Decline</span>
                  <span className="sr-only">Decline {f.displayName}'s request</span>
                </Button>
              </Row>
            ))}
          </ul>
        </section>
      )}

      <section className="panel flex flex-col gap-3 p-5" aria-labelledby="friends-title">
        <h2 id="friends-title" className="font-display text-2xl">
          Your friends {friends && <span className="tabular text-soft">({accepted.length})</span>}
        </h2>
        {friends === null ? (
          !loadError && <p className="text-soft">Loading...</p>
        ) : accepted.length === 0 ? (
          <div className="flex items-center gap-4">
            <Noodly mood="happy" size={56} />
            <p className="font-bold">No friends yet. Search for a username above to send your first request.</p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {accepted.map((f) => (
              <Row
                key={f.id}
                name={f.displayName}
                detail={
                  <>
                    <span className="tabular">{f.xp} XP</span>
                    <span aria-hidden> · </span>
                    <Fire weight="fill" size={14} className="mb-0.5 inline text-lantern" aria-hidden />
                    <span className="tabular"> {f.currentStreak}</span>
                    <span className="sr-only"> day streak</span>
                  </>
                }
              >
                <Button size="sm" variant="plain" disabled={busy !== null} icon={<UserMinus weight="bold" aria-hidden />} onClick={() => remove(f)}>
                  <span aria-hidden>Remove</span>
                  <span className="sr-only">Remove {f.displayName}</span>
                </Button>
              </Row>
            ))}
          </ul>
        )}
      </section>

      {outgoing.length > 0 && (
        <section className="panel flex flex-col gap-3 p-5" aria-labelledby="sent-title">
          <h2 id="sent-title" className="font-display text-2xl">
            Waiting for an answer
          </h2>
          <ul className="flex flex-col gap-2">
            {outgoing.map((f) => (
              <Row key={f.id} name={f.displayName} detail="Request sent">
                <Button size="sm" variant="plain" disabled={busy !== null} onClick={() => cancel(f)}>
                  <span aria-hidden>Cancel</span>
                  <span className="sr-only">Cancel the request to {f.displayName}</span>
                </Button>
              </Row>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
