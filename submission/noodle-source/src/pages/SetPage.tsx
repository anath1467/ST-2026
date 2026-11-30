import { ArrowLeft, ChalkboardTeacher, CheckCircle, Exam, GraduationCap, Hourglass, Intersect, PencilSimpleLine, Scroll, Trash, UsersThree, type Icon as PhosphorIcon } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import type { GenerateOptions, ModeId } from '../../shared/types'
import { Button, ButtonLink } from '../components/Button'
import { AnkiExport } from '../components/AnkiExport'
import { ExtraNotes } from '../components/ExtraNotes'
import { ModeOptions } from '../components/ModeOptions'
import { SourceFiles } from '../components/SourceFiles'
import { SubjectEditor } from '../components/SubjectField'
import { Noodly } from '../components/Noodly'
import { confirmDialog } from '../components/Dialog'
import { toast } from '../components/Toaster'
import { bySubject, topicsOf } from '../lib/fusion'
import { useCheatJobs } from '../lib/cheatJobs'
import { cheatsheets, examPapers, setFiles, setSyncing } from '../lib/accountSync'
import { isPdf, isSlideFile, type CheatsheetRecord, type SetFile } from '../lib/files'
import { rooms, type Room } from '../lib/rooms'
import { isDeviceOnly, isTemporary, keepSet, setDeviceOnly } from '../lib/temporary'
import type { Generation, StudySet } from '../lib/repo/types'
import { GROUPS, MODES } from '../modes/registry'
import { supabase } from '../lib/supabase'
import { useApp } from '../store/app'

function ModePanel({ set, mode, ready, onClose }: { set: StudySet; mode: ModeId; ready: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const [options, setOptions] = useState<GenerateOptions>({})
  const m = MODES[mode]
  const play = (fresh: boolean) => navigate(`/app/set/${set.id}/play/${mode}`, { state: { fresh, options } })

  return (
    <motion.div
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0, transition: { duration: 0.15 } }}
      transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
      className="col-span-full overflow-hidden"
    >
      <div className="inset flex flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <m.icon size={32} weight="fill" className="shrink-0 text-accent-text" aria-hidden />
          <div className="flex-1">
            <h3 className="font-display text-2xl">{m.name}</h3>
            <p className="text-soft">{m.blurb}</p>
          </div>
        </div>
        {!ready && <ModeOptions mode={mode} value={options} onChange={setOptions} />}
        <div className="flex flex-wrap gap-3">
          {ready ? (
            <>
              <Button onClick={() => play(false)}>Play</Button>
              <Button variant="plain" onClick={() => play(true)}>
                Cook a fresh batch
              </Button>
            </>
          ) : (
            <Button onClick={() => play(true)}>Cook and play</Button>
          )}
          <Button variant="plain" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </motion.div>
  )
}

/**
 * One of the ways to use a set besides the games: a small card with an icon chip, a line of explanation and its
 * action. The chip is the only colour, so a page of them reads as a list and not as a wall of panels.
 */
function ToolCard({ icon: Icon, accent, title, text, status, children }: { icon: PhosphorIcon; accent: string; title: string; text: string; status?: boolean; children: ReactNode }) {
  return (
    <section className="panel flex flex-col gap-4 p-5">
      <div className="flex items-start gap-3">
        <span className={`grid size-11 shrink-0 place-items-center rounded-control border-(length:--bw) border-line ${accent}`}>
          <Icon size={24} weight="fill" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-2xl leading-tight">{title}</h2>
          <p className="mt-1 text-sm text-soft" role={status ? 'status' : undefined}>
            {text}
          </p>
        </div>
      </div>
      <div className="mt-auto flex flex-wrap items-center gap-2">{children}</div>
    </section>
  )
}

/** The cheat sheet entry on a set: making one, how a background one is getting on, or opening a finished one. */
function CheatsheetPanel({ setId, fromSlides, saved, busy, error }: { setId: string; fromSlides: boolean; saved: CheatsheetRecord | null; busy: { label: string; done: number; total: number } | null; error: string | null }) {
  const ready = !busy && !!saved?.sheet
  const paused = !busy && !saved?.sheet && !!saved && Object.keys(saved.batches).length > 0
  const text = busy
    ? `Being made now: ${busy.label.toLowerCase()} (step ${Math.min(busy.done + 1, busy.total)} of ${busy.total}). You can leave this page, it carries on in the background.`
    : ready
      ? 'Your cheat sheet is ready. Open it to see it, download the PDF or copy the LaTeX.'
      : paused
        ? 'This one stopped part of the way. Open it to carry on from where it got to.'
        : `A dense one or two page exam sheet in LaTeX and PDF, made only from ${fromSlides ? 'these slides' : 'these notes'}. For courses up to 1000 slides.`
  return (
    <ToolCard icon={Scroll} accent="bg-sky text-on-accent" title="Cheat sheet" text={text} status={!!busy}>
      <ButtonLink to={`/app/set/${setId}/cheatsheet`} variant="sky" size="sm">
        {busy ? 'See progress' : ready ? 'Open cheat sheet' : paused ? 'Carry on' : 'Make a cheat sheet'}
      </ButtonLink>
      {error && !busy && <span className="text-sm font-bold text-bad">{error}</span>}
    </ToolCard>
  )
}

export function SetPage() {
  const { setId = '' } = useParams()
  const navigate = useNavigate()
  const repo = useApp((s) => s.repo)
  // A cheat sheet may be being made in the background, or may be waiting from earlier. Both show on the panel below.
  const cheatJob = useCheatJobs((s) => s.jobs[setId])
  const [cheatSaved, setCheatSaved] = useState<CheatsheetRecord | null>(null)
  const cheatIdle = cheatJob?.busy == null
  useEffect(() => {
    let alive = true
    void cheatsheets.get(setId).then((r) => alive && setCheatSaved(r ?? null))
    return () => {
      alive = false
    }
  }, [setId, cheatIdle])
  const [set, setSet] = useState<StudySet | null | undefined>(undefined)
  const [generations, setGenerations] = useState<Generation[]>([])
  const [open, setOpen] = useState<ModeId | null>(null)
  const [file, setFile] = useState<SetFile | null>(null)
  const [fileUrl, setFileUrl] = useState<string | null>(null)
  const [showText, setShowText] = useState(false)
  const [room, setRoom] = useState<Room | null>(null)
  const [opening, setOpening] = useState(false)
  const [subjects, setSubjects] = useState<string[]>([])
  const [temporary, setTemporary] = useState(() => isTemporary(setId))
  const [deviceOnly, setDeviceOnlyShown] = useState(() => isDeviceOnly(setId))

  useEffect(() => {
    let alive = true
    repo.listSets().then((all) => alive && setSubjects(bySubject(all).map((g) => g.subject)), () => {})
    return () => {
      alive = false
    }
  }, [repo])

  useEffect(() => {
    if (!supabase || repo.kind !== 'supabase') return
    let alive = true
    rooms.forSet(setId).then((r) => alive && setRoom(r)).catch(() => {})
    return () => {
      alive = false
    }
  }, [repo, setId])

  async function openRoom() {
    if (room) return navigate(`/app/room/${room.id}`)
    setOpening(true)
    try {
      const made = await rooms.create({
        title: set!.title,
        notes: set!.notes,
        pages: file?.pages ?? [],
        setId: set!.id,
        file: file && isSlideFile(file) ? { name: file.name, blob: file.blob } : undefined,
      })
      navigate(`/app/room/${made.id}`)
    } catch (err) {
      toast((err as Error).message, 'bad')
      setOpening(false)
    }
  }

  useEffect(() => {
    let alive = true
    let url: string | null = null
    setFiles.get(setId).then((f) => {
      if (!alive || !f) return
      setFile(f)
      if (isPdf(f)) {
        url = URL.createObjectURL(new Blob([f.blob], { type: 'application/pdf' }))
        setFileUrl(url)
      }
    })
    return () => {
      alive = false
      if (url) URL.revokeObjectURL(url)
    }
  }, [setId])

  useEffect(() => {
    let alive = true
    Promise.all([repo.getSet(setId), repo.listGenerations(setId)])
      .then(([s, g]) => {
        if (!alive) return
        setSet(s)
        setGenerations(g)
      })
      .catch(() => alive && setSet(null))
    return () => {
      alive = false
    }
  }, [repo, setId])

  if (set === undefined) return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading set" />
  if (set === null) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Noodly mood="sad" size={72} />
        <p className="text-lg font-bold">That study set is not here. It may have been deleted.</p>
        <ButtonLink to="/app">Go home</ButtonLink>
      </div>
    )
  }

  const ready = new Set(generations.map((g) => g.mode))
  const fused = topicsOf(set.notes)

  /** Stops this set's files going to the account, or starts them. Files already on the account are taken off it when stopping. */
  async function chooseDeviceOnly(on: boolean) {
    if (on && !(await confirmDialog({ title: 'Keep this set’s files on this device only?', message: 'The file, annotations, textbook, transcript, cheat sheet and exam papers for this set are removed from your account, and your other devices drop their copies the next time Noodle starts there. This device keeps its own. The set’s notes and activities stay on your account.', confirm: 'Keep on this device only' }))) return
    setDeviceOnlyShown(on)
    await setSyncing(set!.id, !on)
    toast(on ? 'This set’s files now stay on this device only.' : 'This set’s files are being kept on your account too.', 'good')
  }

  /** Keeps the textbook or transcript with the set, making a small notes file for it when the set has none yet. */
  async function saveSources(changes: Partial<Pick<SetFile, 'textbook' | 'transcript'>>) {
    try {
      await setFiles.attach(set!.id, set!.notes, changes)
      setFile((await setFiles.get(set!.id)) ?? null)
    } catch {
      toast('Could not keep that on this device.', 'bad')
    }
  }

  async function remove() {
    if (!(await confirmDialog({ title: `Delete "${set!.title}"?`, message: 'This also deletes every activity cooked from it. It cannot be undone.', confirm: 'Delete set', danger: true }))) return
    await repo.deleteSet(set!.id)
    await setFiles.remove(set!.id)
    await cheatsheets.remove(set!.id)
    await examPapers.remove(set!.id)
    setDeviceOnly(set!.id, false)
    keepSet(set!.id)
    toast('Study set deleted.')
    navigate('/app')
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link to="/app" className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Home
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <h1 className="font-display text-4xl md:text-6xl">{set.title}</h1>
          <Button variant="plain" size="sm" icon={<Trash weight="bold" />} onClick={remove}>
            Delete set
          </Button>
        </div>
        {fused.length > 0 ? (
          <p className="mt-3 flex flex-wrap items-center gap-2 font-bold text-soft">
            Fused from
            {fused.map((t) => (
              <span key={t} className="rounded-full border-(length:--bw) border-line bg-surface-2 px-3 py-0.5 text-sm text-text">
                {t}
              </span>
            ))}
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <SubjectEditor
              label="Subject"
              value={set.subject}
              suggestions={subjects}
              onSave={async (v) => {
                try {
                  setSet(await repo.setSubject(set.id, v))
                } catch (err) {
                  toast((err as Error).message || 'Could not save the subject.', 'bad')
                  throw err
                }
              }}
            />
            {set.subject && (
              <Link to={`/app/fuse?subject=${encodeURIComponent(set.subject)}&set=${set.id}`} className="inline-flex items-center gap-1.5 text-sm font-bold underline underline-offset-4 hover:text-text">
                <Intersect weight="bold" aria-hidden /> Fuse with other {set.subject} sets
              </Link>
            )}
          </div>
        )}
        {temporary && (
          <div role="status" className="inset mt-3 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <span className="flex items-center gap-2 font-bold">
              <Hourglass size={20} weight="bold" aria-hidden /> Temporary. This set{file ? ' and its file' : ''} will be deleted once you close Noodle.
            </span>
            <Button
              size="sm"
              variant="plain"
              onClick={() => {
                keepSet(set.id)
                setTemporary(false)
                toast('Kept. This set will stay.', 'good')
              }}
            >
              Keep it instead
            </Button>
          </div>
        )}
        {!temporary && repo.kind === 'supabase' && (
          <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-soft">
            {deviceOnly ? 'This set’s files stay on this device only.' : 'This set’s files are kept on your account, so they open on your other devices.'}
            <button type="button" className="font-bold underline underline-offset-4 hover:text-text" onClick={() => void chooseDeviceOnly(!deviceOnly)}>
              {deviceOnly ? 'Keep them on my account too' : 'Keep them on this device only'}
            </button>
          </p>
        )}
        <details className="mt-3 text-soft">
          <summary className="cursor-pointer font-bold hover:text-text">Show notes{file ? ` (${file.name})` : ''}</summary>
          {fileUrl && !showText ? (
            <div className="mt-3 flex flex-col gap-2">
              <iframe src={fileUrl} title={file!.name} className="h-[75dvh] w-full rounded-control border-(length:--bw) border-line bg-surface" />
              <button type="button" className="self-start text-sm font-bold underline hover:text-text" onClick={() => setShowText(true)}>
                Show the text Noodle read instead
              </button>
            </div>
          ) : (
            <p className="mt-2 max-h-60 max-w-3xl overflow-y-auto whitespace-pre-line leading-relaxed">{set.notes}</p>
          )}
        </details>
      </div>

      <ExtraNotes key={set.id} set={set} onSaved={setSet} />

      {fused.length > 0 && (
        <section className="panel flex flex-wrap items-center gap-5 bg-sky p-5 text-on-accent">
          <Intersect size={36} weight="fill" aria-hidden />
          <div className="min-w-60 flex-1">
            <h2 className="font-display text-2xl">Fusion questions</h2>
            <p className="mt-1 text-sm font-semibold">Questions that need ideas from {fused.length} topics at once. Hints and analogies are there if you get stuck.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="plain" size="sm" onClick={() => navigate(`/app/set/${set.id}/play/fusion`, { state: { fresh: !ready.has('fusion') } })}>
              {ready.has('fusion') ? 'Play' : 'Cook and play'}
            </Button>
            {ready.has('fusion') && (
              <Button variant="plain" size="sm" onClick={() => navigate(`/app/set/${set.id}/play/fusion`, { state: { fresh: true } })}>
                Cook a fresh batch
              </Button>
            )}
          </div>
        </section>
      )}

      {/* The one focal card: the quickest way in. Broth is the app's action colour. */}
      <section className="panel flex flex-wrap items-center justify-between gap-5 bg-broth p-6 text-on-accent md:p-7" aria-labelledby="instant-ramen">
        <div className="min-w-60 flex-1">
          <h2 id="instant-ramen" className="font-display text-3xl md:text-4xl">
            Instant Ramen
          </h2>
          <p className="mt-1 text-lg font-semibold">3 minutes on the highest-yield ideas. Fast music, double XP, no pausing.</p>
        </div>
        <Button variant="plain" size="lg" onClick={() => navigate(`/app/set/${set.id}/play/cram`, { state: { fresh: !ready.has('cram') } })}>
          Start the timer
        </Button>
      </section>

      {GROUPS.map((group) => (
        <section key={group.id} aria-labelledby={`g-${group.id}`} className="flex flex-col gap-3">
          <h2 id={`g-${group.id}`} className="font-display text-2xl">
            {group.name}
          </h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-5">
            {group.modes.map((id, i) => {
              const m = MODES[id]
              const selected = open === id
              return (
                <motion.button
                  key={id}
                  initial={{ opacity: 0, y: 12 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  whileTap={{ scale: 0.97 }}
                  transition={{ delay: i * 0.04, type: 'spring', stiffness: 380, damping: 28 }}
                  type="button"
                  aria-expanded={selected}
                  onClick={() => setOpen(selected ? null : id)}
                  className={`relative flex min-h-28 flex-col justify-between gap-4 rounded-panel border-(length:--bw) border-line bg-surface p-4 text-left shadow-(--sh-offset-m) transition-transform duration-150 hover:-translate-y-0.5 ${selected ? 'ring-3 ring-broth ring-offset-2 ring-offset-bg' : ''}`}
                >
                  <span className={`grid size-10 place-items-center rounded-control border-(length:--bw) border-line text-on-accent ${group.id === 'learn' ? 'bg-sky' : 'bg-broth'}`}>
                    <m.icon size={22} weight="fill" aria-hidden />
                  </span>
                  <span className="font-display text-lg leading-tight">{m.name}</span>
                  {ready.has(id) && <CheckCircle size={20} weight="fill" className="absolute right-3 top-3 text-good" aria-label="Ready to play" />}
                </motion.button>
              )
            })}
            <AnimatePresence>{open && group.modes.includes(open) && <ModePanel key={open} set={set} mode={open} ready={ready.has(open)} onClose={() => setOpen(null)} />}</AnimatePresence>
          </div>
        </section>
      ))}

      <section aria-labelledby="more-ways" className="flex flex-col gap-3">
        <h2 id="more-ways" className="font-display text-2xl">
          More ways to study
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          <ToolCard icon={ChalkboardTeacher} accent="bg-sky text-on-accent" title="Teach Noodly" text="Explain a concept in your own words. Noodly plays a confused student and asks questions until it holds up.">
            <ButtonLink to={`/app/set/${set.id}/teach`} variant="sky" size="sm">
              Start teaching
            </ButtonLink>
          </ToolCard>

          <CheatsheetPanel setId={set.id} fromSlides={!!file && isSlideFile(file)} saved={cheatJob?.record ?? cheatSaved} busy={cheatJob?.busy ?? null} error={cheatJob?.error ?? null} />

          <ToolCard icon={Exam} accent="bg-sky text-on-accent" title="Practice paper" text="Add past papers and Noodle writes a brand new paper in the same format from your notes, with a mark scheme. Download it as LaTeX and PDF.">
            <ButtonLink to={`/app/set/${set.id}/paper`} variant="sky" size="sm">
              Make a practice paper
            </ButtonLink>
          </ToolCard>

          {file && isSlideFile(file) ? (
            <ToolCard icon={PencilSimpleLine} accent="bg-sky text-on-accent" title="Annotated slides" text="Every slide as a printout, with key points inked around it like a mind map. Earns XP for each new slide.">
              <ButtonLink to={`/app/set/${set.id}/slides`} variant="sky" size="sm">
                {file.annotations?.length ? 'Open annotations' : 'Annotate my slides'}
              </ButtonLink>
            </ToolCard>
          ) : (
            <ToolCard icon={PencilSimpleLine} accent="bg-sky text-on-accent" title="Annotated slides" text="Needs an uploaded PDF or PowerPoint. It will not run on pasted or sample text, because there are no slides to ink around.">
              <Button variant="sky" size="sm" disabled>
                Annotate my slides
              </Button>
            </ToolCard>
          )}

          {repo.kind === 'supabase' && (
            <ToolCard icon={UsersThree} accent="bg-sky text-on-accent" title="Annotate with classmates" text="Open a lecture room, send the invite link to people you choose, and pin notes on the slides together, live.">
              <Button variant="sky" size="sm" onClick={openRoom} disabled={opening}>
                {opening ? 'Setting up...' : room ? 'Open the room' : 'Start a lecture room'}
              </Button>
            </ToolCard>
          )}

          <ToolCard icon={GraduationCap} accent="bg-sky text-on-accent" title="Personal tutor" text="Paste a picture of a question and work it out on a board. Press Hint when you are stuck and the tutor explains the next move, in the way that suits your subject.">
            <ButtonLink to={`/app/set/${set.id}/tutor`} variant="sky" size="sm">
              Open the tutor
            </ButtonLink>
          </ToolCard>
        </div>
      </section>

      <AnkiExport set={set} generations={generations} />

      {fused.length === 0 && (
        <details className="panel group p-5">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
            <span>
              <span className="font-display text-2xl">Textbook and lecture</span>
              <span className="mt-1 block text-sm text-soft">Optional. Add them so every game and slide note says where each idea is covered.</span>
            </span>
            <span className="shrink-0 font-bold text-soft group-open:hidden">Add</span>
          </summary>
          <div className="mt-4 flex flex-col gap-4">
            <p className="text-sm text-soft">Add the course textbook and a lecture transcript. Every game, summary and slide note then says where each idea is covered, like Slide 12, Textbook p. 42 or Lecture 23:10.</p>
            <SourceFiles textbook={file?.textbook} transcript={file?.transcript} onTextbook={(textbook) => saveSources({ textbook })} onTranscript={(transcript) => saveSources({ transcript })} />
          </div>
        </details>
      )}
    </div>
  )
}
