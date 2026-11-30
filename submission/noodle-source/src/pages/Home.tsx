import { BookmarkSimple, Books, CaretDown, CaretRight, Fire, FolderSimple, Intersect, Plus, UsersThree } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Bowl } from '../components/Bowl'
import { ButtonLink } from '../components/Button'
import { Meter } from '../components/Meter'
import { Noodly } from '../components/Noodly'
import { SiteStats } from '../components/SiteStats'
import { GuestInvite } from '../components/WelcomePopup'
import type { AllowanceStatus } from '../../shared/allowance'
import { fetchAllowance } from '../lib/allowanceApi'
import { useReduceMotion } from '../lib/motionPref'
import { arrival } from '../lib/motion'
import { groupBySubject } from '../lib/courses'
import { addDays, ingredients, localDate, studiedToday } from '../lib/progress'
import { savedRooms } from '../lib/accountSync'
import type { SavedRoom } from '../lib/files'
import { rooms, type Room } from '../lib/rooms'
import { isTemporary } from '../lib/temporary'
import type { LeaderRow, StudySet } from '../lib/repo/types'
import { useApp } from '../store/app'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Morning' : h < 18 ? 'Afternoon' : 'Evening'
}

function WeekStrip({ activity }: { activity: Record<string, number> }) {
  const today = localDate()
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6))
  return (
    <ol className="grid grid-cols-7 gap-1.5" aria-label="XP over the last 7 days">
      {days.map((d) => {
        const xp = activity[d] ?? 0
        const [y, m, day] = d.split('-').map(Number)
        const label = new Date(y, m - 1, day).toLocaleDateString(undefined, { weekday: 'narrow' })
        return (
          <li key={d} className="flex flex-col items-center gap-1" title={`${d}: ${xp} XP`}>
            <span className={`grid size-10 place-items-center rounded-full border-(length:--bw) border-line ${xp > 0 ? 'bg-lantern text-on-accent' : 'bg-surface-2 text-soft'} ${d === today ? 'ring-3 ring-sky ring-offset-2 ring-offset-surface' : ''}`}>
              <Fire weight={xp > 0 ? 'fill' : 'regular'} size={18} aria-hidden />
            </span>
            <span className="text-xs font-bold text-soft">{label}</span>
            <span className="sr-only">{xp} XP</span>
          </li>
        )
      })}
    </ol>
  )
}

/** XP ranking of you and your friends. Friend requests waiting for an answer are flagged here too. */
function Leaderboard() {
  const repo = useApp((s) => s.repo)
  const [rows, setRows] = useState<LeaderRow[] | null | undefined>(undefined)
  const [requests, setRequests] = useState(0)
  useEffect(() => {
    let alive = true
    repo.leaderboard().then((r) => alive && setRows(r), () => alive && setRows(null))
    repo.friends().then((f) => alive && setRequests(f.filter((x) => x.status === 'incoming').length), () => {})
    return () => {
      alive = false
    }
  }, [repo])
  if (rows === null) return null
  const alone = rows !== undefined && rows.length <= 1
  return (
    <section className="panel p-5" aria-labelledby="board-title">
      <div className="flex items-center justify-between gap-3">
        <h2 id="board-title" className="font-display text-2xl">
          Friends leaderboard
        </h2>
        <span className="flex shrink-0 gap-4">
          <Link to="/app/social?tab=groups" className="text-sm font-bold text-soft underline underline-offset-4 hover:text-text">
            Groups
          </Link>
          <Link to="/app/social" className="text-sm font-bold text-soft underline underline-offset-4 hover:text-text">
            {requests > 0 ? `${requests} ${requests === 1 ? 'request' : 'requests'}` : 'Add friends'}
          </Link>
        </span>
      </div>
      {rows === undefined ? (
        <p className="mt-3 text-soft">Loading...</p>
      ) : (
        <>
          <ol className="mt-3 flex flex-col gap-1">
            {rows.map((r) => (
              <li key={r.rank} className={`flex items-center gap-3 rounded-xl px-2 py-1.5 ${r.isYou ? 'bg-surface-2' : ''}`}>
                <span className="w-6 font-display text-lg text-soft tabular">{r.rank}</span>
                <span className="flex-1 truncate font-bold">
                  {r.displayName}
                  {r.isYou && <span className="text-soft"> (you)</span>}
                </span>
                <span className="font-display tabular">{r.xp} XP</span>
              </li>
            ))}
          </ol>
          {alone && (
            <p className="mt-3 text-soft">
              {requests > 0 ? 'You have friend requests waiting.' : 'Only you so far. Add friends by username to race them for XP.'}
            </p>
          )}
        </>
      )}
    </section>
  )
}

const gbp = (n: number) => `£${n.toFixed(2)}`

/** How much of its AI allowance is left for this account. Hidden when the server cannot count it. */
function AiAllowance() {
  const ready = useApp((s) => s.status === 'ready')
  const [status, setStatus] = useState<AllowanceStatus | null>(null)
  useEffect(() => {
    if (!ready) return
    const controller = new AbortController()
    fetchAllowance(controller.signal).then(setStatus)
    return () => controller.abort()
  }, [ready])

  if (!status?.enabled) return null
  const left = status.limitGbp > 0 ? status.remainingGbp / status.limitGbp : 0
  const tone = left > 0.25 ? 'good' : left > 0.1 ? 'lantern' : 'bad'

  return (
    <section className="panel flex flex-col gap-3 p-5" aria-labelledby="allowance-title">
      <h2 id="allowance-title" className="font-display text-2xl">
        AI allowance
      </h2>
      {status.unlimited ? (
        <p className="text-soft">There is no limit on your account.</p>
      ) : (
        <>
          <p>
            <span className="font-display text-3xl tabular">{gbp(status.remainingGbp)}</span>
            <span className="text-soft"> left of {gbp(status.limitGbp)} in total</span>
          </p>
          <Meter value={left} tone={tone} label={status.guest ? 'Guest AI allowance left' : 'AI allowance left'} />
          <p className="text-sm text-soft">
            {status.guest ? 'One 50p lifetime trial is shared across this network, including private windows. Sign in with Google for your own £5 allowance.' : 'This is all the AI that comes with your account. It does not start again each month.'}
          </p>
        </>
      )}
    </section>
  )
}

const CLOSED_KEY = 'noodle:subjects-closed'

/** Which subjects the student folded away, so the list comes back the way they left it. */
function loadClosed(): string[] {
  try {
    const raw = JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]') as unknown
    return Array.isArray(raw) ? raw.filter((k): k is string => typeof k === 'string') : []
  } catch {
    return []
  }
}

function SetCard({ set: s, index }: { set: StudySet; index: number }) {
  const reduce = useReduceMotion()
  return (
    <motion.li initial={{ opacity: 0, y: reduce ? 0 : 10 }} animate={{ opacity: 1, y: 0 }} transition={{ ...arrival, delay: reduce ? 0 : Math.min(index, 5) * 0.04 }}>
      <Link to={`/app/set/${s.id}`} className="panel group flex items-center gap-4 px-5 py-4 transition-transform duration-150 hover:-translate-y-0.5">
        <span className="min-w-0 flex-1">
          <span className="block truncate font-display text-xl">{s.title}</span>
          <span className="block truncate text-sm text-soft">
            {isTemporary(s.id) && <span className="mr-2 font-bold text-sakura">Deleted when you leave</span>}
            {s.notes.slice(0, 90)}
          </span>
        </span>
        <CaretRight size={22} weight="bold" className="shrink-0 text-soft transition-transform group-hover:translate-x-1" aria-hidden />
      </Link>
    </motion.li>
  )
}

function SetList() {
  const reduce = useReduceMotion()
  const repo = useApp((s) => s.repo)
  const [sets, setSets] = useState<StudySet[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [closed, setClosed] = useState(loadClosed)
  const groups = useMemo(() => groupBySubject(sets ?? []), [sets])

  useEffect(() => {
    repo.listSets().then(setSets, (e: Error) => setError(e.message))
  }, [repo])

  function toggle(key: string) {
    setClosed((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
      try {
        localStorage.setItem(CLOSED_KEY, JSON.stringify(next))
      } catch {
        // Private window: the folds just are not remembered.
      }
      return next
    })
  }

  if (error) return <p className="text-bad">Could not load your sets: {error}</p>
  if (!sets) return <div className="h-40 animate-pulse rounded-panel bg-surface" aria-label="Loading your sets" />

  if (!sets.length) {
    return (
      <div className="inset flex flex-col items-center gap-3 px-6 py-10 text-center">
        <Noodly mood="happy" size={64} />
        <p className="max-w-sm font-bold">Your pantry is empty. Paste some lecture notes and Noodle will cook them into games.</p>
        <ButtonLink to="/app/new" icon={<Plus weight="bold" />}>
          New study set
        </ButtonLink>
      </div>
    )
  }

  // Nothing has a subject yet, so there is nothing to group by.
  if (groups.length === 1 && groups[0].name === null) {
    return (
      <>
        <ul className="flex flex-col gap-3">
          {sets.map((s, i) => (
            <SetCard key={s.id} set={s} index={i} />
          ))}
        </ul>
        <p className="text-sm text-soft">Give a set a subject on its page and your sets are grouped by subject here, like your courses.</p>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-5">
      {groups.map((g, n) => {
        const open = !closed.includes(g.key)
        const Icon = g.name ? Books : FolderSimple
        const listId = `subject-list-${n}`
        return (
          <section key={g.key || 'none'} className="flex flex-col gap-3">
            <h3>
              <button type="button" aria-expanded={open} aria-controls={listId} onClick={() => toggle(g.key)} className="inset flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-2">
                <Icon size={28} weight="duotone" className="shrink-0 text-sky" aria-hidden />
                <span className="min-w-0 flex-1 truncate font-display text-2xl">{g.name ?? 'No subject yet'}</span>
                <span className="shrink-0 rounded-full border-(length:--bw) border-line bg-surface px-3 text-sm font-extrabold tabular">
                  {g.sets.length} {g.sets.length === 1 ? 'set' : 'sets'}
                </span>
                <CaretDown size={20} weight="bold" className={`shrink-0 text-soft transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden />
              </button>
            </h3>
            <AnimatePresence initial={false}>
              {open && (
                <motion.ul
                  id={listId}
                  key="list"
                  // Clipped only while it folds, so the cards' hard shadows are not cut off when it is open.
                  initial={{ opacity: 0, height: 0, overflow: 'hidden' }}
                  animate={{ opacity: 1, height: 'auto', transitionEnd: { overflow: 'visible' } }}
                  exit={{ opacity: 0, height: 0, overflow: 'hidden' }}
                  transition={reduce ? { duration: 0 } : arrival}
                  className="ml-3 flex flex-col gap-3 border-l-[2.5px] border-line pl-4"
                >
                  {g.sets.map((s, i) => (
                    <SetCard key={s.id} set={s} index={i} />
                  ))}
                </motion.ul>
              )}
            </AnimatePresence>
          </section>
        )
      })}
    </div>
  )
}

function RoomList() {
  const kind = useApp((s) => s.repo.kind)
  const [list, setList] = useState<Room[]>([])
  const [kept, setKept] = useState<SavedRoom[]>([])
  useEffect(() => {
    let alive = true
    // Saved copies live on this device and your account, so they show even without cloud sync.
    savedRooms.list().then((s) => alive && setKept(s))
    if (kind === 'supabase') rooms.mine().then((r) => alive && setList(r)).catch(() => {})
    return () => {
      alive = false
    }
  }, [kind])
  // A room that is still open already has its own row, so its saved copy is found inside it.
  const open = new Set(list.map((r) => r.id))
  const closed = kept.filter((s) => !open.has(s.roomId))
  if (!list.length && !closed.length) return null
  return (
    <section aria-labelledby="rooms-title" className="flex flex-col gap-4">
      <h2 id="rooms-title" className="font-display text-3xl">
        Lecture rooms
      </h2>
      <ul className="flex flex-col gap-3">
        {list.map((r) => (
          <li key={r.id}>
            <Link to={`/app/room/${r.id}`} className="panel group flex items-center gap-4 px-5 py-4 transition-transform duration-150 hover:-translate-y-0.5">
              <UsersThree size={26} weight="duotone" className="shrink-0 text-sky" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-display text-xl">{r.title}</span>
              <CaretRight size={22} weight="bold" className="shrink-0 text-soft transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          </li>
        ))}
        {closed.map((s) => (
          <li key={s.roomId}>
            <Link to={`/app/saved/${s.roomId}`} className="panel group flex items-center gap-4 px-5 py-4 transition-transform duration-150 hover:-translate-y-0.5">
              <BookmarkSimple size={26} weight="duotone" className="shrink-0 text-sakura" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-xl">{s.title}</span>
                <span className="block text-sm text-soft">Saved copy, {s.notes.length} {s.notes.length === 1 ? 'note' : 'notes'}</span>
              </span>
              <CaretRight size={22} weight="bold" className="shrink-0 text-soft transition-transform group-hover:translate-x-1" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function Home() {
  const profile = useApp((s) => s.profile)!
  const activity = useApp((s) => s.activity)
  const todayXp = activity[localDate()] ?? 0
  const level = todayXp / profile.dailyGoal
  const toppings = ingredients(profile).filter((i) => i.unlocked).map((i) => i.id)
  const remaining = Math.max(0, profile.dailyGoal - todayXp)

  const status = remaining === 0 ? 'Goal done for today. Your streak is safe.' : studiedToday(profile) ? `${remaining} XP to go for today's goal.` : `Earn ${profile.dailyGoal} XP today to fill your bowl.`

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <div className="flex flex-col gap-8">
        <section className="flex items-center gap-4">
          <Noodly mood={remaining === 0 ? 'cheer' : 'idle'} size={72} />
          <div className="min-w-0">
            <h1 className="font-display text-4xl leading-tight [overflow-wrap:anywhere] md:text-5xl">
              {greeting()}, {profile.displayName}.
            </h1>
            <p className="mt-1 text-lg text-soft">{status}</p>
          </div>
        </section>

        <section aria-labelledby="sets-title" className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="sets-title" className="font-display text-3xl">
              Your study sets
            </h2>
            <div className="flex flex-wrap gap-3">
              <ButtonLink to="/app/join" variant="plain" icon={<UsersThree weight="bold" />}>
                Join a room
              </ButtonLink>
              <ButtonLink to="/app/fuse" variant="plain" icon={<Intersect weight="bold" />}>
                Fuse topics
              </ButtonLink>
              <ButtonLink to="/app/new" icon={<Plus weight="bold" />}>
                New study set
              </ButtonLink>
            </div>
          </div>
          <SetList />
        </section>
        <RoomList />
      </div>

      <aside className="flex flex-col gap-6">
        <section className="panel flex flex-col items-center gap-4 p-5" aria-labelledby="bowl-title">
          <h2 id="bowl-title" className="sr-only">
            Today's bowl
          </h2>
          <Bowl level={level} toppings={toppings} size={220} steaming={level >= 1} />
          <div className="w-full">
            <div className="flex justify-between text-sm font-bold">
              <span className="text-soft">Today</span>
              <span className="tabular">
                {todayXp} / {profile.dailyGoal} XP
              </span>
            </div>
            <div className="mt-2"><Meter value={level} label="Daily XP goal" /></div>
          </div>
          <WeekStrip activity={activity} />
          <Link to="/app/bowl" className="text-sm font-bold text-soft underline underline-offset-4 hover:text-text">
            See all toppings
          </Link>
        </section>
        <AiAllowance />
        <Leaderboard />
        <SiteStats />
      </aside>
      <GuestInvite />
    </div>
  )
}
