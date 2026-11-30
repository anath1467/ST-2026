import { ArrowLeft, FilePdf, FloppyDisk, ImageSquare, X } from '@phosphor-icons/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useBlocker, useNavigate, useParams, useSearchParams } from 'react-router'
import { guessSubject } from '../../shared/tutor'
import { BoardToolbar } from '../components/BoardToolbar'
import { Button } from '../components/Button'
import type { Drawing } from '../components/InkLayer'
import { PersonalTutor, TutorToggle } from '../components/PersonalTutor'
import { SaveBoardDialog } from '../components/SaveBoardDialog'
import { toast } from '../components/Toaster'
import { Whiteboard } from '../components/Whiteboard'
import { downloadBoard } from '../lib/boardExport'
import { tutorBoards } from '../lib/files'
import { boards, type SavedTo } from '../lib/tutorBoardSync'
import { cleanBrush, DEFAULT_BRUSH, type Brush } from '../lib/ink'
import { defaultTitle, isTemplate, type TutorBoardRecord } from '../lib/tutorBoards'
import { useApp } from '../store/app'
import { useTutor } from '../store/tutor'

const PEN_KEY = 'noodle:pen'
/** The author of every mark on this board. It is only ever the one person, on their own device. */
const ME = 'me'

/** The pen used last time, shared with the lecture room whiteboard. Per-device only, so any failure means the default. */
function savedBrush(): Brush {
  try {
    return cleanBrush(JSON.parse(localStorage.getItem(PEN_KEY) ?? 'null') as Partial<Brush> | null)
  } catch {
    return DEFAULT_BRUSH
  }
}

/**
 * One personal tutor whiteboard. Paste a picture of a question and it lands on the board. Work it out beside it with
 * the pen, and press Hint when stuck. How the tutor helps depends on the subject, which starts as the set's own.
 * The board is yours alone and is kept, on this device and on your account, only if you save it; leaving with changes asks first.
 */
export function Tutor() {
  const { setId = '', boardId = 'new' } = useParams()
  const [search] = useSearchParams()
  const navigate = useNavigate()
  const repo = useApp((s) => s.repo)
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing'>('loading')
  const [tool, setTool] = useState<'draw' | 'erase' | 'pan'>('draw')
  const [brush, setBrush] = useState<Brush>(savedBrush)
  const [askToSave, setAskToSave] = useState(false)
  const [saving, setSaving] = useState(false)
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null)
  const board = useTutor((s) => s.board)
  const question = useTutor((s) => s.question)
  const template = useTutor((s) => s.template)
  const title = useTutor((s) => s.title)
  const dirty = useTutor((s) => s.dirty)
  const canRedo = useTutor((s) => s.undone.length > 0)
  const { draw, erase, undo, redo, clearBoard, setBox, clear } = useTutor.getState()

  // Opening a board: a new one starts empty on the chosen paper, a saved one is read back from this device or, if another device saved it, your account.
  useEffect(() => {
    let alive = true
    const store = useTutor.getState()
    if (boardId !== 'new' && store.boardId === boardId) {
      // Just saved under this name: what is on the board is already right, so the view is left as it is.
      setStatus('ready')
      return
    }
    setStatus('loading')
    if (boardId === 'new') {
      const wanted = search.get('template')
      void repo.getSet(setId).then((set) => {
        if (!alive) return
        store.reset(isTemplate(wanted) ? wanted : 'blank', guessSubject(set?.subject))
        setStatus('ready')
      })
    } else {
      void boards.get(boardId).then((record) => {
        if (!alive) return
        if (!record) return setStatus('missing')
        store.load(record)
        setStatus('ready')
      })
    }
    return () => {
      alive = false
    }
    // The paper and subject are read once, when the board opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [boardId, setId])

  useEffect(() => {
    try {
      localStorage.setItem(PEN_KEY, JSON.stringify(brush))
    } catch {
      // Not remembered in a private window. Nothing else changes.
    }
  }, [brush])

  // Going anywhere else with changes asks first. This catches the links on the page, the menu and the back button.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => useTutor.getState().dirty && currentLocation.pathname !== nextLocation.pathname)
  const leaving = blocker.state === 'blocked'

  // Closing the tab cannot show our own box, but the browser can at least say there is unsaved work.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  /** Writes the board to this device and your account, and returns the id it is kept under and where it went. */
  async function persist(name: string): Promise<{ id: string; to: SavedTo }> {
    const s = useTutor.getState()
    const now = Date.now()
    const id = s.boardId ?? crypto.randomUUID()
    const before = s.boardId ? await tutorBoards.get(id) : undefined
    const record: TutorBoardRecord = {
      id,
      title: name,
      template: s.template,
      subject: s.subject,
      setId,
      strokes: s.board,
      question: s.question,
      hints: s.hints,
      ignore: s.ignore,
      createdAt: before?.createdAt ?? now,
      updatedAt: now,
    }
    const to = await boards.put(record)
    s.saved(id, name)
    return { id, to }
  }

  async function save(name: string) {
    setSaving(true)
    try {
      const { id, to } = await persist(name)
      if (to === 'account') toast('Whiteboard saved to your account and this device.', 'good')
      else if (to === 'failed') toast('Whiteboard saved on this device. Your account could not be reached, so it will not show on other devices yet. Save it again later.', 'bad')
      else toast('Whiteboard saved on this device.', 'good')
      setAskToSave(false)
      if (leaving) blocker.proceed()
      // A new board now has a name in its address, so reloading the page finds it.
      else if (boardId === 'new') navigate(`/app/set/${setId}/tutor/${id}`, { replace: true })
    } catch (err) {
      toast((err as Error).message || 'Could not save the whiteboard.', 'bad')
    } finally {
      setSaving(false)
    }
  }

  /** The Save button: a saved board is saved again straight away, a new one is named first. */
  function saveClicked() {
    const s = useTutor.getState()
    if (s.boardId) void save(s.title || defaultTitle())
    else setAskToSave(true)
  }

  async function exportBoard(kind: 'png' | 'pdf') {
    const s = useTutor.getState()
    setExporting(kind)
    try {
      await downloadBoard({ title: s.title || 'whiteboard', template: s.template, strokes: s.board, question: s.question }, kind)
    } catch (err) {
      toast((err as Error).message || 'Could not export the whiteboard.', 'bad')
    } finally {
      setExporting(null)
    }
  }

  // Ctrl or Cmd + Z takes back the last mark, Ctrl or Cmd + Y (or Shift + Z) puts it back, Ctrl or Cmd + S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      if (!(e.ctrlKey || e.metaKey)) return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault()
        redo()
      } else if (key === 's') {
        e.preventDefault()
        saveClicked()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // saveClicked only reads the store and the address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undo, redo, boardId, setId])

  const hidden = useMemo(() => new Set<string>(), [])
  const drawing: Drawing | undefined =
    tool === 'pan'
      ? undefined
      : {
          brush: tool === 'draw' ? brush : null,
          live: [],
          hidden,
          canErase: () => true,
          onDraw: (page, d) => draw({ ...d, room_id: '', author_id: ME, author_name: 'You', page }),
          onProgress: () => {},
          onErase: (s) => erase(s.id),
        }

  const tools = (
    <BoardToolbar
      brush={brush}
      onBrush={(next) => {
        setBrush(next)
        // Choosing a pen while erasing or moving around goes back to drawing.
        setTool('draw')
      }}
      onEraser={() => setTool('erase')}
      erasing={tool === 'erase'}
      onHand={() => setTool('pan')}
      panning={tool === 'pan'}
      canUndo={board.length > 0}
      onUndo={undo}
      canRedo={canRedo}
      onRedo={redo}
      mine={board.length}
      onClearMine={clearBoard}
    />
  )

  if (status === 'loading') return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />
  if (status === 'missing') {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <p className="max-w-md text-lg font-bold">That whiteboard could not be found. It may have been deleted, or saved in another browser before you had an account.</p>
        <Button onClick={() => navigate(`/app/set/${setId}/tutor`)}>See your whiteboards</Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Link to={`/app/set/${setId}/tutor`} className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
            <ArrowLeft weight="bold" /> All whiteboards
          </Link>
          <h1 className="mt-2 font-display text-3xl md:text-4xl">
            {title || 'New whiteboard'}
            {dirty && <span className="ml-2 align-middle text-base font-bold text-soft">Unsaved changes</span>}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button icon={<FloppyDisk weight="fill" />} onClick={saveClicked} disabled={saving}>
            Save
          </Button>
          <Button size="sm" variant="plain" icon={<ImageSquare weight="bold" />} onClick={() => void exportBoard('png')} disabled={exporting !== null} title="Export as a picture">
            {exporting === 'png' ? 'Exporting...' : 'PNG'}
          </Button>
          <Button size="sm" variant="plain" icon={<FilePdf weight="bold" />} onClick={() => void exportBoard('pdf')} disabled={exporting !== null} title="Export as a PDF">
            {exporting === 'pdf' ? 'Exporting...' : 'PDF'}
          </Button>
          <Button size="sm" variant="plain" icon={<X weight="bold" />} onClick={() => navigate(`/app/set/${setId}/tutor`)}>
            Close board
          </Button>
        </div>
      </div>

      <Whiteboard
        strokes={board}
        drawing={drawing}
        hand={tool === 'pan'}
        paper={template}
        tools={tools}
        picture={question ? { src: question.image, aspect: question.aspect, alt: 'The question you pasted', label: 'Question', box: question.box } : null}
        onPictureBox={setBox}
        onPictureRemove={() => clear(board.map((s) => s.id))}
        toolbar={<TutorToggle />}
        overlay={<PersonalTutor strokes={board} />}
      />

      {(leaving || askToSave) && (
        <SaveBoardDialog
          mode={leaving ? 'leave' : 'save'}
          initialTitle={title || defaultTitle()}
          busy={saving}
          onSave={(name) => void save(name)}
          onDiscard={leaving ? () => blocker.proceed() : undefined}
          onCancel={() => (leaving ? blocker.reset() : setAskToSave(false))}
        />
      )}
    </div>
  )
}
