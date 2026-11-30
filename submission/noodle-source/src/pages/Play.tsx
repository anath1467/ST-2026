import { X } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { Suspense, useCallback, useEffect, useRef, useState, type ComponentType } from 'react'
import { lazyWithReload } from '../lib/lazyPage'
import { useLocation, useNavigate, useParams } from 'react-router'
import { MODE_IDS, type GenerateOptions, type ModeId } from '../../shared/types'
import { Button, ButtonLink } from '../components/Button'
import { CookingLoader } from '../components/CookingLoader'
import { Noodly } from '../components/Noodly'
import { SessionComplete } from '../components/SessionComplete'
import { SourcesProvider } from '../components/SourceRefs'
import { cookForSet } from '../lib/cook'
import { XP_BOOST } from '../lib/progress'
import type { Generation, StudySet } from '../lib/repo/types'
import { MODES } from '../modes/registry'
import type { FinishResult, ModeProps } from '../modes/types'
import { useApp, type AwardResult } from '../store/app'

const VIEWS: Record<ModeId, ComponentType<ModeProps<any>>> = {
  flashcards: lazyWithReload(() => import('../modes/Flashcards')),
  layered: lazyWithReload(() => import('../modes/Layered')),
  fillblanks: lazyWithReload(() => import('../modes/FillBlanks')),
  match: lazyWithReload(() => import('../modes/Match')),
  quiz: lazyWithReload(() => import('../modes/Quiz')),
  speed: lazyWithReload(() => import('../modes/Rapid')),
  aim: lazyWithReload(() => import('../modes/Aim')),
  cram: lazyWithReload(() => import('../modes/Rapid')),
  errors: lazyWithReload(() => import('../modes/ErrorCheck')),
  summary: lazyWithReload(() => import('../modes/Summary')),
  mindmap: lazyWithReload(() => import('../modes/Untangle')),
  podcast: lazyWithReload(() => import('../modes/Podcast')),
  jeopardy: lazyWithReload(() => import('../modes/Jeopardy')),
  fusion: lazyWithReload(() => import('../modes/Fusion')),
}

type Phase = { kind: 'loading' } | { kind: 'cooking' } | { kind: 'error'; message: string } | { kind: 'playing' } | { kind: 'done'; finish: FinishResult; xp: number; result: AwardResult | null }

export function Play() {
  const { setId = '', mode: modeParam = '' } = useParams()
  const mode = modeParam as ModeId
  const navigate = useNavigate()
  const location = useLocation()
  const navState = (location.state ?? {}) as { fresh?: boolean; options?: GenerateOptions }
  const repo = useApp((s) => s.repo)
  const award = useApp((s) => s.award)

  const [set, setSet] = useState<StudySet | null>(null)
  const [generation, setGeneration] = useState<Generation | null>(null)
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' })
  const [sessionXp, setSessionXp] = useState(0)
  const [round, setRound] = useState(0)
  const [floaters, setFloaters] = useState<{ id: number; xp: number }[]>([])
  const xpRef = useRef(0)
  const savedRef = useRef(false)
  const controller = useRef<AbortController | null>(null)
  // Read through a ref so a rebuilt repo (for example after the session refreshes) never restarts a cook.
  const repoRef = useRef(repo)
  repoRef.current = repo

  const load = useCallback(
    async (fresh: boolean) => {
      controller.current?.abort()
      controller.current = new AbortController()
      const repo = repoRef.current
      try {
        const s = await repo.getSet(setId)
        if (!s) throw new Error('That study set no longer exists.')
        setSet(s)
        const existing = fresh ? undefined : (await repo.listGenerations(setId)).find((g) => g.mode === mode)
        if (existing) {
          setGeneration(existing)
        } else {
          setPhase({ kind: 'cooking' })
          setGeneration(await cookForSet(s, mode, navState.options, controller.current.signal))
        }
        setPhase({ kind: 'playing' })
      } catch (err) {
        if ((err as Error).name === 'AbortError') return
        setPhase({ kind: 'error', message: (err as Error).message })
      }
    },
    // navState is read once per load on purpose.
    [setId, mode],
  )

  useEffect(() => {
    if (!MODE_IDS.includes(mode)) return
    void load(!!navState.fresh)
    return () => controller.current?.abort()
  }, [load, mode, navState.fresh])

  // Save partial XP if the player leaves mid-session.
  useEffect(
    () => () => {
      if (!savedRef.current && xpRef.current > 0) void award(xpRef.current, `${mode}-partial`, setId)
    },
    [award, mode, setId],
  )

  const earn = useCallback((xp: number) => {
    if (xp <= 0) return
    // Every game pays out more, so bowl ingredients come sooner.
    const gained = Math.round(xp * XP_BOOST)
    xpRef.current += gained
    setSessionXp(xpRef.current)
    const id = Date.now() + Math.random()
    setFloaters((f) => [...f, { id, xp: gained }])
    window.setTimeout(() => setFloaters((f) => f.filter((x) => x.id !== id)), 900)
  }, [])

  const finish = useCallback(
    async (result: FinishResult) => {
      savedRef.current = true
      const xp = xpRef.current
      let awarded: AwardResult | null = null
      try {
        awarded = xp > 0 ? await award(xp, mode, setId) : null
      } catch (err) {
        console.error('[noodle] could not save XP', err)
      }
      setPhase({ kind: 'done', finish: result, xp, result: awarded })
    },
    [award, mode, setId],
  )

  const saveProgress = useCallback(
    (progress: Record<string, unknown>) => {
      if (generation) void repo.saveProgress(generation.id, progress).catch(() => {})
    },
    [generation, repo],
  )

  function again() {
    xpRef.current = 0
    savedRef.current = false
    setSessionXp(0)
    setRound((r) => r + 1)
    setPhase({ kind: 'playing' })
  }

  if (!MODE_IDS.includes(mode)) {
    return (
      <div className="flex flex-col items-center gap-4 py-16">
        <Noodly mood="sad" size={72} />
        <p className="font-bold">That activity does not exist.</p>
        <ButtonLink to={`/app/set/${setId}`}>Back to the set</ButtonLink>
      </div>
    )
  }

  const meta = MODES[mode]
  const View = VIEWS[mode]

  if (phase.kind === 'loading') return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading activity" />
  if (phase.kind === 'cooking') return <CookingLoader what={meta.name} onCancel={() => navigate(`/app/set/${setId}`)} />
  if (phase.kind === 'error') {
    return (
      <div className="panel mx-auto flex max-w-xl flex-col items-center gap-4 px-6 py-12 text-center">
        <Noodly mood="sad" size={72} />
        <h2 className="font-display text-3xl">That batch did not cook</h2>
        <p className="text-soft">{phase.message}</p>
        <div className="flex gap-3">
          <Button onClick={() => load(true)}>Try again</Button>
          <ButtonLink to={`/app/set/${setId}`} variant="plain">
            Back to the set
          </ButtonLink>
        </div>
      </div>
    )
  }
  if (phase.kind === 'done') {
    return <SessionComplete headline={phase.finish.headline} detail={phase.finish.detail} xp={phase.xp} result={phase.result} onAgain={again} onDone={() => navigate(`/app/set/${setId}`)} />
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(`/app/set/${setId}`)}
          aria-label="Quit and go back to the set"
          className="grid size-11 shrink-0 place-items-center rounded-full border-(length:--bw) border-line bg-surface hover:bg-surface-2"
        >
          <X size={20} weight="bold" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-soft">{set?.title}</p>
          <h1 className="truncate font-display text-2xl md:text-3xl">{meta.name}</h1>
        </div>
        <div className="relative">
          <span className="inline-flex min-h-11 items-center rounded-full border-(length:--bw) border-line bg-broth px-4 font-display text-lg text-on-accent tabular" aria-live="polite">
            {sessionXp} XP
          </span>
          <AnimatePresence>
            {floaters.map((f) => (
              <motion.span
                key={f.id}
                className="pointer-events-none absolute right-2 top-0 font-display text-xl text-broth [text-shadow:2px_2px_0_var(--line)]"
                initial={{ opacity: 0, y: 0, scale: 0.7 }}
                animate={{ opacity: 1, y: -34, scale: 1 }}
                exit={{ opacity: 0, y: -48 }}
                transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
                aria-hidden
              >
                +{f.xp}
              </motion.span>
            ))}
          </AnimatePresence>
        </div>
      </div>

      {set && generation && (
        <SourcesProvider setId={setId}>
          <Suspense fallback={<div className="h-64 animate-pulse rounded-panel bg-surface" />}>
            <View key={`${generation.id}-${round}`} content={generation.content} generation={generation} set={set} earn={earn} finish={finish} saveProgress={saveProgress} />
          </Suspense>
        </SourcesProvider>
      )}
    </div>
  )
}
