import { ArrowLeft, FilePdf, GraduationCap, ImageSquare, PencilSimpleLine, Plus, Trash } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/Button'
import { confirmDialog } from '../components/Dialog'
import { toast } from '../components/Toaster'
import { paperStyle } from '../lib/boardView'
import { downloadBoard } from '../lib/boardExport'
import { accountOn, boards as saved } from '../lib/tutorBoardSync'
import { TEMPLATES, type TutorBoardRecord } from '../lib/tutorBoards'

const when = (ms: number) => new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Where the personal tutor starts: a new board, a new board on a kind of paper, or one of the boards already saved. */
export function TutorStart() {
  const { setId = '' } = useParams()
  const navigate = useNavigate()
  const [boards, setBoards] = useState<TutorBoardRecord[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [account, setAccount] = useState(false)

  useEffect(() => {
    let alive = true
    void saved.list().then((list) => alive && setBoards(list))
    void accountOn().then((on) => alive && setAccount(on))
    return () => {
      alive = false
    }
  }, [])

  const base = `/app/set/${setId}/tutor`

  async function exportBoard(board: TutorBoardRecord, kind: 'png' | 'pdf') {
    setBusy(`${board.id}:${kind}`)
    try {
      await downloadBoard(board, kind)
    } catch (err) {
      toast((err as Error).message || 'Could not export that board.', 'bad')
    } finally {
      setBusy(null)
    }
  }

  async function remove(board: TutorBoardRecord) {
    const ok = await confirmDialog({ title: `Delete "${board.title}"?`, message: account ? 'The whiteboard and its question are removed from this device and from your account, so it goes from your other devices too. This cannot be undone.' : 'The whiteboard and its question are removed from this device. This cannot be undone.', confirm: 'Delete', danger: true })
    if (!ok) return
    const gone = await saved.remove(board.id)
    if (!gone) toast('Removed from this device, but your account could not be reached, so it may come back. Try deleting it again later.', 'bad')
    setBoards((prev) => prev?.filter((b) => b.id !== board.id) ?? null)
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <Link to={`/app/set/${setId}`} className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Back to the set
        </Link>
        <h1 className="mt-3 flex items-center gap-3 font-display text-4xl md:text-5xl">
          <GraduationCap weight="fill" aria-hidden /> Personal tutor
        </h1>
        <p className="mt-1 max-w-2xl text-soft">Paste a question onto a whiteboard, work it out beside it, and ask for a hint when you are stuck. {account ? 'Boards you save are kept on your account too, so you can open them on any device you sign in on.' : 'Boards are kept on this device when you save them.'}</p>
      </div>

      <section aria-labelledby="new-board" className="flex flex-col gap-3">
        <h2 id="new-board" className="font-display text-2xl">
          Start a new board
        </h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {TEMPLATES.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate(`${base}/new?template=${t.id}`)}
              className="flex flex-col gap-3 rounded-panel border-(length:--bw) border-line bg-surface p-3 text-left shadow-(--sh-offset-m) transition-transform duration-150 hover:-translate-y-0.5"
            >
              <span className="block h-24 rounded-small border-2 border-line bg-white" style={paperStyle(t.id, { x: 8, y: 8, k: 0.45 })} aria-hidden />
              <span>
                <span className="block font-display text-lg leading-tight">{t.id === 'blank' ? 'New blank board' : t.name}</span>
                <span className="block text-sm text-soft">{t.id === 'blank' ? t.blurb : `New board on ${t.name.toLowerCase()}`}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <section aria-labelledby="your-boards" className="flex flex-col gap-3">
        <h2 id="your-boards" className="font-display text-2xl">
          Your whiteboards
        </h2>
        {boards === null ? (
          <div className="h-24 animate-pulse rounded-panel bg-surface" aria-label="Loading" />
        ) : boards.length === 0 ? (
          <p className="panel p-5 text-soft">Nothing saved yet. When you close a board you will be asked whether to keep it, and it shows up here to edit or export.</p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {boards.map((b) => (
              <li key={b.id} className="panel flex flex-col gap-3 p-4">
                <div className="flex items-start gap-3">
                  <span className="grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-small border-2 border-line bg-white" style={b.question ? undefined : paperStyle(b.template, { x: 4, y: 4, k: 0.3 })}>
                    {b.question && <img src={b.question.image} alt="" className="size-full object-cover" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="truncate font-display text-xl leading-tight">{b.title}</h3>
                    <p className="text-sm text-soft">
                      {b.strokes.length} mark{b.strokes.length === 1 ? '' : 's'}
                      {b.question ? ', with a question' : ''}. Saved {when(b.updatedAt)}.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" icon={<PencilSimpleLine weight="bold" />} onClick={() => navigate(`${base}/${b.id}`)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="plain" icon={<ImageSquare weight="bold" />} disabled={busy !== null} onClick={() => void exportBoard(b, 'png')}>
                    PNG
                  </Button>
                  <Button size="sm" variant="plain" icon={<FilePdf weight="bold" />} disabled={busy !== null} onClick={() => void exportBoard(b, 'pdf')}>
                    PDF
                  </Button>
                  <Button size="sm" variant="plain" icon={<Trash weight="bold" />} aria-label={`Delete ${b.title}`} onClick={() => void remove(b)} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <div>
          <Button variant="plain" icon={<Plus weight="bold" />} onClick={() => navigate(`${base}/new?template=blank`)}>
            New blank board
          </Button>
        </div>
      </section>
    </div>
  )
}
