import { ArrowLeft, CheckCircle, Circle } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import type { GenerateOptions } from '../../shared/types'
import { Button } from '../components/Button'
import { ChipGroup } from '../components/Chip'
import { CookingLoader } from '../components/CookingLoader'
import { ModeOptions } from '../components/ModeOptions'
import { Noodly } from '../components/Noodly'
import { SubjectEditor } from '../components/SubjectField'
import { toast } from '../components/Toaster'
import { bySubject, cookFusion, isFusionSet, MAX_FUSE, MIN_FUSE } from '../lib/fusion'
import type { StudySet } from '../lib/repo/types'
import { useApp } from '../store/app'

export function FusePage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const repo = useApp((s) => s.repo)
  const [sets, setSets] = useState<StudySet[] | null>(null)
  const [subject, setSubject] = useState(params.get('subject') ?? '')
  const [picked, setPicked] = useState<string[]>(() => (params.get('set') ? [params.get('set')!] : []))
  const [options, setOptions] = useState<GenerateOptions>({})
  const [cooking, setCooking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const controller = useRef<AbortController | null>(null)

  useEffect(() => {
    let alive = true
    repo.listSets().then((s) => alive && setSets(s), (e: Error) => alive && setError(e.message))
    return () => {
      alive = false
    }
  }, [repo])

  const groups = useMemo(() => bySubject(sets ?? []), [sets])
  const fusable = groups.filter((g) => g.sets.length >= MIN_FUSE)
  // Sets that cannot join a fusion yet because they have no subject.
  const unassigned = (sets ?? []).filter((s) => !s.subject?.trim() && !isFusionSet(s))
  const current = fusable.find((g) => g.subject.toLowerCase() === subject.toLowerCase()) ?? fusable[0]
  const chosen = current ? current.sets.filter((s) => picked.includes(s.id)) : []

  function toggle(id: string) {
    setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : p.length < MAX_FUSE ? [...p, id] : p))
  }

  async function assign(set: StudySet, value: string) {
    try {
      const updated = await repo.setSubject(set.id, value)
      setSets((all) => (all ?? []).map((s) => (s.id === updated.id ? updated : s)))
    } catch (err) {
      toast((err as Error).message || 'Could not save the subject.', 'bad')
      throw err
    }
  }

  async function fuse() {
    setError(null)
    setCooking(true)
    controller.current = new AbortController()
    try {
      const { set } = await cookFusion(chosen, options, controller.current.signal)
      navigate(`/app/set/${set.id}/play/fusion`, { replace: true })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') setError((err as Error).message)
      setCooking(false)
    }
  }

  if (cooking) {
    return (
      <CookingLoader
        what="your fusion"
        onCancel={() => {
          controller.current?.abort()
          setCooking(false)
        }}
      />
    )
  }

  const subjects = groups.map((g) => g.subject)

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <div>
        <Link to="/app" className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Home
        </Link>
        <h1 className="mt-3 font-display text-4xl md:text-5xl">Fusion</h1>
        <p className="mt-2 text-lg text-soft">Pick topics from the same subject. Noodle writes questions that need ideas from several of them at once, with hints and analogies if you get stuck.</p>
      </div>

      {sets === null && !error && <div className="h-40 animate-pulse rounded-panel bg-surface" aria-label="Loading your sets" />}

      {sets !== null && !fusable.length && (
        <div className="inset flex flex-col items-center gap-3 px-6 py-10 text-center">
          <Noodly mood="think" size={64} />
          <p className="max-w-md font-bold">Fusion needs at least two sets with the same subject.{unassigned.length ? ' Give your sets a subject below.' : ' Make a couple of sets and give them a subject first.'}</p>
        </div>
      )}

      {current && (
        <section className="panel flex flex-col gap-5 p-5 md:p-6" aria-label="Choose what to fuse">
          {fusable.length > 1 && (
            <ChipGroup
              label="Subject"
              value={current.subject}
              options={fusable.map((g) => ({ value: g.subject, label: `${g.subject} (${g.sets.length})` }))}
              onChange={(v) => {
                setSubject(v)
                setPicked([])
              }}
            />
          )}
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 font-extrabold">
              {current.subject}: pick {MIN_FUSE} to {MAX_FUSE} topics
            </legend>
            <ul className="flex flex-col gap-2">
              {current.sets.map((s) => {
                const on = picked.includes(s.id)
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={on}
                      onClick={() => toggle(s.id)}
                      className={`flex min-h-14 w-full items-center gap-3 rounded-control border-(length:--bw) border-line px-4 py-2 text-left font-bold transition-colors ${on ? 'bg-sky text-on-accent' : 'bg-surface hover:bg-surface-2'}`}
                    >
                      {on ? <CheckCircle size={24} weight="fill" aria-hidden /> : <Circle size={24} aria-hidden />}
                      <span className="min-w-0 flex-1 truncate">{s.title}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </fieldset>
          <ModeOptions mode="fusion" value={options} onChange={setOptions} />
          {error && (
            <p role="alert" className="rounded-control border-(length:--bw) border-line bg-bad-soft px-4 py-3 font-bold">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <Button size="lg" onClick={fuse} disabled={chosen.length < MIN_FUSE}>
              {chosen.length < MIN_FUSE ? `Pick ${MIN_FUSE - chosen.length} more` : `Fuse ${chosen.length} topics`}
            </Button>
          </div>
        </section>
      )}

      {unassigned.length > 0 && (
        <section className="flex flex-col gap-3" aria-labelledby="no-subject">
          <h2 id="no-subject" className="font-display text-2xl">
            Sets without a subject
          </h2>
          <ul className="flex flex-col gap-3">
            {unassigned.map((s) => (
              <li key={s.id} className="inset flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0 flex-1 truncate font-bold">{s.title}</span>
                <SubjectEditor label="Subject" value={s.subject} suggestions={subjects} onSave={(v) => assign(s, v)} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
