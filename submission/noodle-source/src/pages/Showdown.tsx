import { Circle, CheckCircle, Diamond, LinkSimple, Pentagon, Square, Triangle, Trophy, UsersThree } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import type { QuizQuestion } from '../../shared/types'
import { FitText } from '../components/FitText'
import { Avatar, AvatarPicker, safeAvatar } from '../components/Avatar'
import type { Outfit } from '../lib/cosmeticData'
import { Button } from '../components/Button'
import { ChipGroup } from '../components/Chip'
import { CookingLoader } from '../components/CookingLoader'
import { Meter } from '../components/Meter'
import { Noodly } from '../components/Noodly'
import { copyDialog } from '../components/Dialog'
import { toast } from '../components/Toaster'
import { cookForSet } from '../lib/cook'
import { useFeature } from '../lib/access'
import { answerKey, openAnswer, sealAnswer } from '../lib/answerKey'
import { cleanOutfit } from '../lib/cosmeticData'
import { lookOf, ownedOutfit } from '../lib/cosmetics'
import type { StudySet } from '../lib/repo/types'
import { InviteFriends } from '../components/InviteFriends'
import { inviteFriend } from '../lib/liveInvites'
import { codeFromParam, isCloudShowdown, makeCode, openShowdown, pointsFor, showdownLink, QUESTION_MS, REVEAL_MS, type QuestionPayload, type RevealPayload, type ShowdownChannel, type ShowdownPlayer } from '../lib/showdown'
import { sfx } from '../lib/sound'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'

const SHAPES = [
  { icon: Triangle, bg: 'bg-sakura' },
  { icon: Diamond, bg: 'bg-sky' },
  { icon: Circle, bg: 'bg-broth' },
  { icon: Square, bg: 'bg-good' },
  { icon: Pentagon, bg: 'bg-lantern' },
]

/** With an odd number of options, the last one spans both columns so the grid has no gap. */
const lastOdd = (i: number, count: number, span = 'col-span-2') => (count % 2 === 1 && i === count - 1 ? span : '')

/** Says whether the avatar is wearing anything, and where to change it. */
function OutfitNote({ outfit }: { outfit: Outfit }) {
  const wearing = Object.keys(outfit).length > 0
  return (
    <p className="text-sm text-soft">
      {wearing ? 'Everyone sees you in your outfit. ' : 'You are not wearing anything yet. '}
      <Link to="/app/wardrobe" className="font-bold underline underline-offset-4 hover:text-text">
        {wearing ? 'Change it in the wardrobe' : 'Dress up in the wardrobe'}
      </Link>
    </p>
  )
}

function Board({ board, highlight }: { board: (ShowdownPlayer & { delta?: number })[]; highlight?: string }) {
  if (!board.length) return <p className="text-soft">No players yet.</p>
  return (
    <ol className="flex flex-col gap-2">
      <AnimatePresence>
        {board.map((p, i) => (
          <motion.li key={p.id} layout className={`flex items-center gap-3 rounded-control border-(length:--bw) border-line px-4 py-2.5 ${p.id === highlight ? 'bg-broth text-on-accent' : 'bg-surface'}`}>
            <span className="w-7 font-display text-xl tabular">{i + 1}</span>
            <Avatar look={lookOf(p.avatar, p.outfit)} size={34} className="shrink-0" />
            <span className="flex-1 truncate font-extrabold">{p.name}</span>
            {!!p.delta && <span className="font-bold text-good">+{p.delta}</span>}
            <span className="font-display text-xl tabular">{p.score}</span>
          </motion.li>
        ))}
      </AnimatePresence>
    </ol>
  )
}

/** An option marked as the answer: thick ring, a little bigger. The other options fade to grey (see `fadeRest`). */
const answerRing = 'relative z-10 scale-[1.04] ring-8 ring-text ring-offset-4 ring-offset-surface'
const fadeRest = 'opacity-25 grayscale'

/** Whole seconds left, counting down from `ms`. */
function Countdown({ ms }: { ms: number }) {
  const [left, setLeft] = useState(ms)
  useEffect(() => {
    const end = performance.now() + ms
    const t = window.setInterval(() => setLeft(Math.max(0, end - performance.now())), 250)
    return () => window.clearInterval(t)
  }, [ms])
  return <span className="tabular">{Math.ceil(left / 1000)}</span>
}

// ---------------------------------------------------------------- host

type HostPhase = 'pick' | 'cooking' | 'lobby' | 'question' | 'reveal' | 'end'

const QUESTION_COUNTS = [10, 15, 20, 25, 30]

function Host({ initialSetId }: { initialSetId: string | null }) {
  const repo = useApp((s) => s.repo)
  const award = useApp((s) => s.award)
  const profile = useApp((s) => s.profile)
  const avatar = useSettings((s) => s.avatar)
  const setAvatar = useSettings((s) => s.setAvatar)
  const myOutfit = useMemo(() => (profile ? ownedOutfit(profile) : {}), [profile])
  const seesAnswers = useFeature('showdown-answers') === true
  // Each question's answer, sealed so only an account with the key can open it. Built once the questions are ready.
  const sealedRef = useRef<(string | undefined)[]>([])
  // With no central host, the creator plays too and the game runs itself.
  const [party, setParty] = useState(false)
  const [count, setCount] = useState(10)
  const [hostId] = useState(() => crypto.randomUUID())
  const [hostChoice, setHostChoice] = useState<number | null>(null)
  const [earned, setEarned] = useState(15)
  const askedAt = useRef(0)
  const hostCorrect = useRef(0)
  const [sets, setSets] = useState<StudySet[]>([])
  const [picked, setPicked] = useState<string | null>(initialSetId)
  const [phase, setPhase] = useState<HostPhase>('pick')
  const [set, setSet] = useState<StudySet | null>(null)
  const [questions, setQuestions] = useState<QuizQuestion[]>([])
  const [code] = useState(makeCode)
  const [players, setPlayers] = useState<ShowdownPlayer[]>([])
  const [q, setQ] = useState(0)
  const [answered, setAnswered] = useState(0)
  const [reveal, setReveal] = useState<RevealPayload | null>(null)
  const [left, setLeft] = useState(QUESTION_MS)
  const channel = useRef<ShowdownChannel | null>(null)
  const playersRef = useRef<ShowdownPlayer[]>([])
  const answersRef = useRef<Record<string, { choice: number; ms: number }>>({})
  const phaseRef = useRef<HostPhase>('pick')
  const qRef = useRef(0)
  phaseRef.current = phase
  qRef.current = q
  playersRef.current = players

  useEffect(() => {
    repo.listSets().then(setSets, () => setSets([]))
  }, [repo])

  useEffect(() => () => channel.current?.close(), [])

  async function start(target: StudySet) {
    setSet(target)
    setPhase('cooking')
    try {
      // Reuse a saved quiz only if it already has enough questions.
      const existing = (await repo.listGenerations(target.id)).find((g) => g.mode === 'quiz' && (g.content as { questions: QuizQuestion[] }).questions.length >= count)
      const gen = existing ?? (await cookForSet(target, 'quiz', { count, difficulty: 'medium' }))
      const picked = (gen.content as { questions: QuizQuestion[] }).questions.slice(0, count)
      sealedRef.current = await Promise.all(picked.map((qn, i) => sealAnswer(i, qn.answerIndex).catch(() => undefined)))
      setQuestions(picked)
      if (party) {
        playersRef.current = [{ id: hostId, name: (profile?.displayName ?? 'Host').slice(0, 20), avatar, outfit: profile ? ownedOutfit(profile) : undefined, score: 0 }]
        setPlayers(playersRef.current)
      }
      channel.current = openShowdown(code, {
        join: (p) => {
          if (!playersRef.current.some((x) => x.id === p.id)) {
            const next = [...playersRef.current, { ...p, name: p.name.slice(0, 20), avatar: safeAvatar(p.avatar), outfit: cleanOutfit(p.outfit), score: 0 }]
            playersRef.current = next
            setPlayers(next)
            sfx.tap()
          }
          channel.current?.send('lobby', { players: playersRef.current, title: target.title, party })
        },
        answer: (a) => {
          if (phaseRef.current !== 'question' || a.q !== qRef.current || answersRef.current[a.id]) return
          answersRef.current[a.id] = { choice: a.choice, ms: a.ms }
          setAnswered(Object.keys(answersRef.current).length)
        },
      })
      await channel.current.ready
      setPhase('lobby')
    } catch (err) {
      toast((err as Error).message, 'bad')
      setPhase('pick')
    }
  }

  function ask(index: number) {
    const question = questions[index]
    answersRef.current = {}
    setAnswered(0)
    setHostChoice(null)
    askedAt.current = performance.now()
    setQ(index)
    setReveal(null)
    setPhase('question')
    const payload: QuestionPayload = { q: index, total: questions.length, question: question.question, options: question.options, durationMs: QUESTION_MS, sealed: sealedRef.current[index] }
    channel.current?.send('question', payload)
    sfx.countdown()
  }

  function showReveal() {
    const question = questions[qRef.current]
    const board = playersRef.current
      .map((p) => {
        const a = answersRef.current[p.id]
        const delta = a ? pointsFor(a.choice === question.answerIndex, a.ms) : 0
        return { ...p, score: p.score + delta, delta }
      })
      .sort((a, b) => b.score - a.score)
    playersRef.current = board.map(({ delta: _delta, ...p }) => p)
    setPlayers(playersRef.current)
    if (party && answersRef.current[hostId]?.choice === question.answerIndex) hostCorrect.current++
    const payload: RevealPayload = { q: qRef.current, answerIndex: question.answerIndex, board, ...(party ? { nextMs: REVEAL_MS } : {}) }
    setReveal(payload)
    setPhase('reveal')
    channel.current?.send('reveal', payload)
    sfx.correct()
  }

  // Question timer: ends early once everyone has answered.
  useEffect(() => {
    if (phase !== 'question') return
    const start = performance.now()
    const t = window.setInterval(() => {
      const remaining = QUESTION_MS - (performance.now() - start)
      setLeft(Math.max(0, remaining))
      const everyone = playersRef.current.length > 0 && Object.keys(answersRef.current).length >= playersRef.current.length
      if (remaining <= 0 || everyone) {
        window.clearInterval(t)
        showReveal()
      }
    }, 200)
    return () => window.clearInterval(t)
    // showReveal reads refs only.
  }, [phase, q])

  function end() {
    channel.current?.send('end', { board: playersRef.current })
    setPhase('end')
    sfx.levelUp()
    if (party) {
      const rank = playersRef.current.findIndex((p) => p.id === hostId)
      const xp = hostCorrect.current * 8 + (rank === 0 ? 20 : rank > 0 && rank < 3 ? 10 : 0)
      setEarned(xp)
      if (xp > 0) void award(xp, 'showdown', set?.id)
    } else {
      setEarned(15)
      void award(15, 'showdown-host', set?.id)
    }
  }

  function hostAnswer(i: number) {
    if (!party || phaseRef.current !== 'question' || answersRef.current[hostId]) return
    answersRef.current[hostId] = { choice: i, ms: performance.now() - askedAt.current }
    setHostChoice(i)
    setAnswered(Object.keys(answersRef.current).length)
    sfx.tap()
  }

  // No central host: the leaderboard shows for a few seconds, then the next question starts by itself.
  useEffect(() => {
    if (!party || phase !== 'reveal') return
    const t = window.setTimeout(() => (qRef.current + 1 < questions.length ? ask(qRef.current + 1) : end()), REVEAL_MS)
    return () => window.clearTimeout(t)
    // ask and end read refs and state that do not change during a reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, q, party])

  if (phase === 'pick') {
    return (
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-3xl">Host from one of your sets</h2>
        <div className="flex flex-col gap-2">
          <ChipGroup
            label="How do you want to run it?"
            value={party ? 'party' : 'central'}
            options={[
              { value: 'central', label: 'Central host' },
              { value: 'party', label: 'No central host' },
            ]}
            onChange={(v) => setParty(v === 'party')}
          />
          <p className="max-w-2xl text-soft">
            {party
              ? 'Everyone plays on their own device, you included. The leaderboard shows to everyone after each question, and the next question starts by itself.'
              : 'You run the game from a big screen and everyone answers on their phone. You decide when to move on.'}
          </p>
        </div>
        <ChipGroup label="How many questions?" value={count} options={QUESTION_COUNTS.map((n) => ({ value: n, label: String(n) }))} onChange={setCount} />
        {party && (
          <div className="max-w-xl">
            <AvatarPicker value={avatar} onChange={setAvatar} outfit={myOutfit} footer={<OutfitNote outfit={myOutfit} />} />
          </div>
        )}
        {sets.length === 0 ? (
          <p className="text-soft">
            You need a study set first. <Link to="/app/new" className="font-bold text-text underline underline-offset-4">Make one</Link>.
          </p>
        ) : (
          <>
            <h3 className="mt-2 font-extrabold text-soft">Choose a study set</h3>
            <ul className="grid gap-3 sm:grid-cols-2">
              {sets.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    aria-pressed={s.id === picked}
                    onClick={() => setPicked(s.id)}
                    className={`panel w-full px-5 py-4 text-left transition-transform hover:-translate-y-0.5 ${s.id === picked ? 'ring-3 ring-broth' : ''}`}
                  >
                    <span className="block font-display text-xl">{s.title}</span>
                    <span className="text-sm text-soft">{count} questions from this set</span>
                  </button>
                </li>
              ))}
            </ul>
            <Button size="lg" className="self-start" disabled={!sets.some((s) => s.id === picked)} onClick={() => start(sets.find((s) => s.id === picked)!)}>
              {party ? 'Host with no central host' : 'Host this Showdown'}
            </Button>
          </>
        )}
      </section>
    )
  }

  if (phase === 'cooking') return <CookingLoader what="Showdown questions" />

  const question = questions[q]

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
      <section className="panel flex flex-col gap-5 p-6 md:p-8">
        {phase === 'lobby' && (
          <>
            <p className="text-lg font-bold text-soft">Players join at Noodle, Showdown, with this code{party ? '. You are playing too.' : ':'}</p>
            <p className="font-display text-[clamp(4rem,14vw,8rem)] leading-none tracking-[0.12em] text-broth [text-shadow:5px_5px_0_var(--line)]" aria-label={`Room code ${code.split('').join(' ')}`}>
              {code}
            </p>
            <p className="text-soft">{set?.title}</p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="sky"
                size="sm"
                icon={<LinkSimple weight="bold" />}
                onClick={async () => {
                  const link = showdownLink(code)
                  try {
                    await navigator.clipboard.writeText(link)
                    toast('Join link copied. Anyone who opens it lands on the join screen with the code filled in.', 'good')
                  } catch {
                    void copyDialog('Copy this join link', link)
                  }
                }}
              >
                Copy join link
              </Button>
              <span className="text-sm text-soft">Or share the code above.</span>
            </div>
            <InviteFriends what="your Showdown" onInvite={(f) => inviteFriend(f.id, { kind: 'showdown', code, title: set?.title ?? 'Showdown' })} />
            <Button size="lg" className="self-start" disabled={party ? players.length < 2 : !players.length} onClick={() => ask(0)}>
              {(party ? players.length >= 2 : players.length) ? `Start with ${players.length} ${players.length === 1 ? 'player' : 'players'}` : 'Waiting for players'}
            </Button>
          </>
        )}

        {(phase === 'question' || phase === 'reveal') && question && (
          <>
            <div className="flex items-center gap-3">
              <span className="font-display text-lg tabular">
                {q + 1}/{questions.length}
              </span>
              <div className="flex-1">
                <Meter value={phase === 'question' ? left / QUESTION_MS : 0} tone="sakura" label="Time left" />
              </div>
              <span className="font-display text-lg tabular">
                {answered}/{players.length} in
              </span>
            </div>
            <h2 className="font-display text-3xl leading-tight md:text-4xl">{question.question}</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {question.options.map((opt, i) => {
                const S = SHAPES[i]
                // Only with no central host, where the host plays on their own screen. A shared screen never shows it.
                const known = seesAnswers && party && phase === 'question'
                const marked = known && i === question.answerIndex
                const dim = known ? !marked : phase === 'reveal' ? i !== question.answerIndex : party && hostChoice !== null && hostChoice !== i
                const cls = `flex min-h-16 items-center gap-3 rounded-control border-(length:--bw) border-line px-4 py-3 text-left text-lg font-bold text-on-accent transition-[opacity,transform] ${S.bg} ${dim ? (known ? fadeRest : 'opacity-35') : ''} ${marked ? answerRing : ''} ${lastOdd(i, question.options.length, 'sm:col-span-2')}`
                const inner = (
                  <>
                    {marked ? <CheckCircle weight="fill" size={36} className="shrink-0" aria-hidden /> : <S.icon weight="fill" size={24} className="shrink-0" aria-hidden />}
                    <FitText className="flex-1">{opt}</FitText>
                  </>
                )
                return party ? (
                  <button key={i} type="button" disabled={phase !== 'question' || hostChoice !== null} onClick={() => hostAnswer(i)} className={cls}>
                    {inner}
                  </button>
                ) : (
                  <div key={i} className={cls}>
                    {inner}
                  </div>
                )
              })}
            </div>
            {phase === 'reveal' && party && reveal && (
              <p className="text-lg font-bold" role="status">
                {(() => {
                  const mine = reveal.board.find((p) => p.id === hostId)
                  const right = hostChoice === reveal.answerIndex
                  return `${right ? 'Correct' : hostChoice === null ? 'Too slow' : 'Not this time'}${mine ? `, +${mine.delta}` : ''}. `
                })()}
                {q + 1 < questions.length ? (
                  <>
                    Next question in <Countdown key={q} ms={REVEAL_MS} />
                  </>
                ) : (
                  'Final results coming up.'
                )}
              </p>
            )}
            {phase === 'reveal' && !party && (
              <Button size="lg" className="self-end" onClick={() => (q + 1 < questions.length ? ask(q + 1) : end())}>
                {q + 1 < questions.length ? 'Next question' : 'Show the podium'}
              </Button>
            )}
          </>
        )}

        {phase === 'end' && (
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <Noodly mood="cheer" size={96} />
            <h2 className="font-display text-5xl">{players[0]?.name ?? 'Nobody'} wins</h2>
            <p className="text-soft">{party ? 'Good game.' : 'Thanks for hosting.'} You earned {earned} XP.</p>
          </div>
        )}
      </section>

      <aside className="flex flex-col gap-3">
        <h2 className="flex items-center gap-2 font-display text-2xl">
          <UsersThree weight="fill" aria-hidden /> Leaderboard
        </h2>
        <Board board={reveal?.board ?? players} />
      </aside>
    </div>
  )
}

// ---------------------------------------------------------------- player

type PlayerPhase = 'join' | 'waiting' | 'question' | 'locked' | 'reveal' | 'end'

function Player({ initialCode }: { initialCode: string | null }) {
  const profile = useApp((s) => s.profile)
  const award = useApp((s) => s.award)
  const avatar = useSettings((s) => s.avatar)
  const setAvatar = useSettings((s) => s.setAvatar)
  const myOutfit = useMemo(() => (profile ? ownedOutfit(profile) : {}), [profile])
  const seesAnswers = useFeature('showdown-answers') === true
  // The answer to the open question, opened from the sealed one sent with it.
  const [peek, setPeek] = useState<{ q: number; answerIndex: number } | null>(null)
  const [code, setCode] = useState(initialCode ?? '')
  const [name, setName] = useState(profile?.displayName ?? '')
  const [phase, setPhase] = useState<PlayerPhase>('join')
  const [title, setTitle] = useState('')
  const [question, setQuestion] = useState<QuestionPayload | null>(null)
  const [choice, setChoice] = useState<number | null>(null)
  const [reveal, setReveal] = useState<RevealPayload | null>(null)
  const [final, setFinal] = useState<ShowdownPlayer[]>([])
  const [error, setError] = useState<string | null>(null)
  const [party, setParty] = useState(false)
  const [left, setLeft] = useState(QUESTION_MS)
  const id = useMemo(() => crypto.randomUUID(), [])
  const channel = useRef<ShowdownChannel | null>(null)
  const askedAt = useRef(0)
  const choiceRef = useRef<number | null>(null)
  const correctCount = useRef(0)
  const joinTimer = useRef<number | undefined>(undefined)

  useEffect(
    () => () => {
      window.clearInterval(joinTimer.current)
      channel.current?.close()
    },
    [],
  )

  // Time limit on every question: answers lock when it runs out, or when the host ends it early.
  const timing = (phase === 'question' || phase === 'locked') && !!question
  useEffect(() => {
    if (!timing || !question) return
    const t = window.setInterval(() => {
      const remaining = question.durationMs - (performance.now() - askedAt.current)
      setLeft(Math.max(0, remaining))
      if (remaining <= 0) setPhase((p) => (p === 'question' ? 'locked' : p))
    }, 200)
    return () => window.clearInterval(t)
  }, [timing, question])

  async function join() {
    const room = code.trim().toUpperCase()
    if (room.length !== 4 || !name.trim()) {
      setError('Enter the 4-letter code and a name.')
      return
    }
    setError(null)
    channel.current?.close()
    channel.current = openShowdown(room, {
      lobby: (l) => {
        if (l.players.some((p) => p.id === id)) {
          window.clearInterval(joinTimer.current)
          setTitle(l.title)
          setParty(!!l.party)
          setPhase((p) => (p === 'join' ? 'waiting' : p))
        }
      },
      question: (qp) => {
        if (seesAnswers && qp.sealed) {
          const sealed = qp.sealed
          void answerKey()
            .then((key) => key && openAnswer(sealed, qp.q, key))
            .then((answerIndex) => typeof answerIndex === 'number' && setPeek({ q: qp.q, answerIndex }))
        }
        askedAt.current = performance.now()
        setQuestion(qp)
        setLeft(qp.durationMs)
        choiceRef.current = null
        setChoice(null)
        setPhase('question')
        sfx.countdown()
      },
      reveal: (r) => {
        setReveal(r)
        setPhase('reveal')
        if (choiceRef.current === r.answerIndex) {
          correctCount.current++
          sfx.correct()
        } else sfx.wrong()
      },
      end: (e) => {
        setFinal(e.board)
        setPhase('end')
        const rank = e.board.findIndex((p) => p.id === id)
        const xp = correctCount.current * 8 + (rank === 0 ? 20 : rank > 0 && rank < 3 ? 10 : 0)
        if (xp > 0) void award(xp, 'showdown')
        if (rank === 0) sfx.levelUp()
      },
    })
    try {
      await channel.current.ready
      const payload = { id, name: name.trim(), avatar, outfit: profile ? ownedOutfit(profile) : undefined }
      channel.current.send('join', payload)
      // Keep knocking until the host lists us (the host may open the room a moment later).
      joinTimer.current = window.setInterval(() => channel.current?.send('join', payload), 2000)
      setPhase('waiting')
    } catch (err) {
      setError((err as Error).message)
    }
  }

  function answer(i: number) {
    if (!question || phase !== 'question') return
    choiceRef.current = i
    setChoice(i)
    setPhase('locked')
    channel.current?.send('answer', { id, q: question.q, choice: i, ms: performance.now() - askedAt.current })
  }

  if (phase === 'join') {
    return (
      <form
        className="panel mx-auto flex w-full max-w-md flex-col gap-4 p-6"
        onSubmit={(e) => {
          e.preventDefault()
          void join()
        }}
      >
        <h2 className="font-display text-3xl">Join a Showdown</h2>
        {initialCode && <p className="-mt-2 text-soft">You were invited to room {initialCode}. Pick a name and a character, then join.</p>}
        <label className="flex flex-col gap-2">
          <span className="font-extrabold">Room code</span>
          <input className="field text-center font-display text-3xl uppercase tracking-[0.3em]" maxLength={4} value={code} onChange={(e) => setCode(e.target.value.replace(/[^a-z]/gi, ''))} autoComplete="off" />
        </label>
        <label className="flex flex-col gap-2">
          <span className="font-extrabold">Your name</span>
          <input className="field" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <AvatarPicker value={avatar} onChange={setAvatar} outfit={myOutfit} footer={<OutfitNote outfit={myOutfit} />} />
        {error && <p className="font-bold text-bad">{error}</p>}
        <Button type="submit" size="lg">
          Join
        </Button>
      </form>
    )
  }

  const me = (reveal?.board ?? final).find((p) => p.id === id)
  const rank = (reveal?.board ?? final).findIndex((p) => p.id === id) + 1

  return (
    <section className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      {phase === 'waiting' && (
        <div className="panel flex flex-col items-center gap-4 px-6 py-12 text-center">
          <Avatar look={lookOf(avatar, profile ? ownedOutfit(profile) : undefined)} size={88} />
          <h2 className="font-display text-3xl">You're in</h2>
          <p className="text-soft">{title ? `${title}. ` : ''}Watch the host screen. The first question is coming.</p>
        </div>
      )}

      {(phase === 'question' || phase === 'locked') && question && (
        <>
          <div className="flex items-center gap-3">
            <p className="font-display text-lg">
              Question {question.q + 1} of {question.total}
            </p>
            <div className="flex-1">
              <Meter value={left / question.durationMs} tone={left < 5000 ? 'bad' : 'sakura'} label="Time left" />
            </div>
            <span className="w-8 text-right font-display text-lg tabular">{Math.ceil(left / 1000)}</span>
          </div>
          <h2 className="font-display text-2xl leading-tight md:text-3xl">{question.question}</h2>
          <div className="grid grid-cols-2 gap-3">
            {question.options.map((opt, i) => {
              const S = SHAPES[i]
              const known = seesAnswers && peek?.q === question.q
              const marked = known && peek.answerIndex === i
              return (
                <button
                  key={i}
                  type="button"
                  disabled={phase === 'locked'}
                  onClick={() => answer(i)}
                  className={`flex min-h-28 flex-col items-center justify-center gap-2 rounded-control border-(length:--bw) border-line p-3 font-bold text-on-accent shadow-(--sh-lift-l) transition-[transform,opacity] active:translate-y-1 active:shadow-none ${S.bg} ${known && !marked ? fadeRest : phase === 'locked' && choice !== i ? 'opacity-35' : ''} ${marked ? answerRing : ''} ${lastOdd(i, question.options.length)}`}
                >
                  {marked ? <CheckCircle weight="fill" size={44} aria-hidden /> : <S.icon weight="fill" size={30} aria-hidden />}
                  <FitText className="w-full text-center">{opt}</FitText>
                </button>
              )
            })}
          </div>
          {phase === 'locked' && <p className="text-center font-bold text-soft">{choice === null ? "Time's up. Waiting for the results." : 'Answer locked in. Waiting for everyone else.'}</p>}
        </>
      )}

      {phase === 'reveal' && reveal && (
        <>
          <div className={`panel flex flex-col items-center gap-3 px-6 py-10 text-center ${choice === reveal.answerIndex ? 'bg-good-soft' : 'bg-bad-soft'}`}>
            <Noodly mood={choice === reveal.answerIndex ? 'cheer' : 'sad'} size={72} />
            <h2 className="font-display text-4xl">{choice === reveal.answerIndex ? 'Correct' : choice === null ? 'Too slow' : 'Not this time'}</h2>
            <p className="text-lg font-bold">
              {me ? `${me.score} points. You're #${rank}.` : 'Waiting for the next question.'}
            </p>
            {reveal.nextMs && reveal.q + 1 < (question?.total ?? 0) && (
              <p className="font-bold text-soft">
                Next question in <Countdown key={reveal.q} ms={reveal.nextMs} />
              </p>
            )}
          </div>
          {party && (
            <>
              <h2 className="font-display text-2xl">Leaderboard</h2>
              <Board board={reveal.board} highlight={id} />
            </>
          )}
        </>
      )}

      {phase === 'end' && (
        <div className="flex flex-col gap-4">
          <div className="panel flex flex-col items-center gap-3 px-6 py-10 text-center">
            <Trophy size={56} weight="fill" className={rank === 1 ? 'text-broth' : 'text-soft'} aria-hidden />
            <h2 className="font-display text-4xl">{rank === 1 ? 'You won' : rank > 0 ? `You placed #${rank}` : 'Game over'}</h2>
            <p className="text-soft">XP for your correct answers has been added to your bowl.</p>
          </div>
          <Board board={final} highlight={id} />
        </div>
      )}
    </section>
  )
}

// ---------------------------------------------------------------- page

export function Showdown() {
  const [params] = useSearchParams()
  const initialSet = params.get('set')
  // A join link (?code=ABCD) skips the choice and opens the join screen with the code filled in.
  const linkCode = codeFromParam(params.get('code'))
  const [role, setRole] = useState<'host' | 'player' | null>(initialSet ? 'host' : linkCode ? 'player' : null)

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-4xl md:text-6xl">Noodle Showdown</h1>
        <p className="mt-2 max-w-2xl text-lg text-soft">A live quiz race. The host puts the code on a big screen and everyone answers from their phone. Faster correct answers score more.</p>
        {!isCloudShowdown && <p className="mt-2 max-w-2xl text-sm text-soft">Cloud multiplayer is off, so Showdown only connects tabs on this device. Add your Supabase keys to play across phones.</p>}
      </div>

      {role === null && (
        <div className="grid gap-4 md:grid-cols-2">
          <button type="button" onClick={() => setRole('host')} className="panel flex min-h-48 flex-col justify-between gap-4 bg-sakura p-6 text-left text-on-accent transition-transform hover:-translate-y-1">
            <Trophy size={40} weight="fill" aria-hidden />
            <span>
              <span className="block font-display text-3xl">Host a game</span>
              <span className="font-semibold">Pick a study set and get a room code.</span>
            </span>
          </button>
          <button type="button" onClick={() => setRole('player')} className="panel flex min-h-48 flex-col justify-between gap-4 bg-sky p-6 text-left text-on-accent transition-transform hover:-translate-y-1">
            <UsersThree size={40} weight="fill" aria-hidden />
            <span>
              <span className="block font-display text-3xl">Join a game</span>
              <span className="font-semibold">Enter the code from the host screen.</span>
            </span>
          </button>
        </div>
      )}
      {role === 'host' && <Host initialSetId={initialSet} />}
      {role === 'player' && <Player initialCode={linkCode} />}
    </div>
  )
}
