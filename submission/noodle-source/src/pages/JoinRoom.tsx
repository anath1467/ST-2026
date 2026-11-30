import { UsersThree } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/Button'
import { Noodly } from '../components/Noodly'
import { colorFor, normaliseCode, rooms } from '../lib/rooms'
import { useApp } from '../store/app'

export function JoinRoom() {
  const { code = '' } = useParams()
  const navigate = useNavigate()
  const profile = useApp((s) => s.profile)
  const repoKind = useApp((s) => s.repo.kind)
  const [preview, setPreview] = useState<{ room_id: string; title: string; host_name: string | null; members: number } | null | undefined>(undefined)
  const [name, setName] = useState(profile?.displayName ?? '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [typed, setTyped] = useState('')

  useEffect(() => {
    if (repoKind !== 'supabase' || !code) return
    rooms
      .preview(code)
      .then(setPreview)
      .catch((e: Error) => {
        setError(e.message)
        setPreview(null)
      })
  }, [code, repoKind])

  async function join() {
    setBusy(true)
    setError(null)
    try {
      const uid = (await rooms.me()) ?? code
      const id = await rooms.join(code, name.trim() || 'Classmate', colorFor(uid))
      navigate(`/app/room/${id}`, { replace: true })
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }

  if (repoKind !== 'supabase') {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
        <Noodly mood="sad" size={72} />
        <p className="text-lg font-bold">Lecture rooms need cloud sync, and it is off in this browser. Ask whoever runs Noodle to turn on anonymous sign-ins in Supabase.</p>
      </div>
    )
  }

  // No code in the address: ask for one, the way Showdown does.
  if (!code) {
    const clean = normaliseCode(typed)
    return (
      <form
        className="panel mx-auto flex w-full max-w-md flex-col gap-4 p-6"
        onSubmit={(e) => {
          e.preventDefault()
          if (clean.length >= 6) navigate(`/app/join/${clean.length === 6 ? clean : typed.trim()}`)
        }}
      >
        <UsersThree size={40} weight="duotone" className="text-sky" aria-hidden />
        <h1 className="font-display text-3xl">Join a lecture room</h1>
        <label className="flex flex-col gap-2">
          <span className="font-extrabold">Join code</span>
          <input
            className="field text-center font-display text-3xl uppercase tracking-[0.3em]"
            maxLength={40}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            placeholder="ABC-DEF"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-describedby="join-code-help"
          />
          <span id="join-code-help" className="text-sm text-soft">
            The host sees it at the top of their room. Capitals and dashes do not matter.
          </span>
        </label>
        <Button type="submit" size="lg" disabled={clean.length < 6}>
          Find the room
        </Button>
      </form>
    )
  }

  if (preview === undefined) return <div className="mx-auto h-48 max-w-md animate-pulse rounded-panel bg-surface" aria-label="Checking invite" />

  if (!preview) {
    return (
      <div className="mx-auto flex max-w-md flex-col items-center gap-4 py-16 text-center">
        <Noodly mood="sad" size={72} />
        <p className="text-lg font-bold">{error ?? 'That code or link is not valid any more. Check it, or ask the host for a new one.'}</p>
        <div className="flex gap-4">
          <Link to="/app/join" className="font-bold underline">
            Try another code
          </Link>
          <Link to="/app" className="font-bold underline">
            Go home
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-5 py-8">
      <div className="panel flex flex-col items-center gap-4 p-6 text-center">
        <UsersThree size={40} weight="duotone" className="text-sky" aria-hidden />
        <div>
          <p className="text-soft">{preview.host_name ?? 'A classmate'} invited you to annotate</p>
          <h1 className="mt-1 font-display text-3xl">{preview.title}</h1>
          <p className="mt-1 text-soft">
            {preview.members} {preview.members === 1 ? 'person' : 'people'} in the room
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 text-left">
          <label htmlFor="join-name" className="font-extrabold">
            Name your classmates will see
          </label>
          <input id="join-name" className="field" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && join()} />
        </div>
        {error && (
          <p role="alert" className="w-full rounded-control border-(length:--bw) border-line bg-bad-soft px-4 py-3 font-bold">
            {error}
          </p>
        )}
        <Button size="lg" className="w-full" onClick={join} disabled={busy || !name.trim()}>
          {busy ? 'Joining...' : 'Join the room'}
        </Button>
        <p className="text-sm text-soft">The host can see your name and remove you. Only people with this link can join.</p>
      </div>
    </div>
  )
}
