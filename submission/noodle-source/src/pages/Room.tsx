import { ArrowLeft, ChalkboardSimple, Copy, Eraser, HandGrabbing, HighlighterCircle, PaperPlaneTilt, PencilSimpleLine, Presentation, PushPin, Trash, UserMinus, X } from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { confirmDialog, copyDialog } from '../components/Dialog'
import type { Drawing } from '../components/InkLayer'
import { LectureActions, useLectureExport } from '../components/LectureActions'
import { LecturePaper, useLecture } from '../components/LecturePaper'
import { Noodly } from '../components/Noodly'
import { PenPanel } from '../components/PenPanel'
import { toast } from '../components/Toaster'
import { Whiteboard } from '../components/Whiteboard'
import { savedRooms } from '../lib/accountSync'
import { BoardToolbar } from '../components/BoardToolbar'
import { cleanBrush, DEFAULT_BRUSH, isShape, WHITEBOARD_PAGE, type Brush, type LiveStroke, type Stroke } from '../lib/ink'
import { applyInk, chunkNotes, colorFor, openLive, prettyCode, rooms, type Cursor, type PeerReview, type Rect, type Room as RoomData, type RoomInvite, type RoomMember, type RoomNote, type RoomVote } from '../lib/rooms'
import { threads } from '../lib/peerReview'
import { PeerReviewPanel } from '../components/PeerReviewPanel'
import { InviteFriends } from '../components/InviteFriends'
import { inviteFriend, roomInvitedFriends } from '../lib/liveInvites'

const CURSOR_TTL = 4000
/** A classmate's half-drawn stroke is dropped if nothing new arrives for this long. */
const INK_TTL = 6000
const PEN_KEY = 'noodle:pen'

/** The pen the viewer used last time. Per-device only, so any failure just means the default. */
function savedBrush(): Brush {
  try {
    return cleanBrush(JSON.parse(localStorage.getItem(PEN_KEY) ?? 'null') as Partial<Brush> | null)
  } catch {
    return DEFAULT_BRUSH
  }
}

/** A classmate's pen on the slide. */
function Pen({ c, w, h, at }: { c: Cursor; w: number; h: number; at?: { left: number; top: number } }) {
  return (
    <div className="absolute transition-[left,top] duration-75 ease-linear" style={at ?? { left: c.x * w, top: c.y * h }}>
      <svg width="18" height="18" viewBox="0 0 18 18" className="-translate-x-0.5 -translate-y-0.5">
        <path d="M2 2 L15 7 L8.5 9 L6.5 15.5 Z" fill={c.color} stroke="#fff" strokeWidth="1.4" strokeLinejoin="round" />
      </svg>
      <span className="ml-3 -mt-1 inline-block rounded-full px-2 py-0.5 font-sans text-[11px] font-extrabold text-white" style={{ background: c.color }}>
        {c.name}
      </span>
    </div>
  )
}

export function Room() {
  const { roomId = '' } = useParams()
  const navigate = useNavigate()
  const [room, setRoom] = useState<RoomData | null | undefined>(undefined)
  const [me, setMe] = useState<{ userId: string; name: string; color: string } | null>(null)
  const [members, setMembers] = useState<RoomMember[]>([])
  const [online, setOnline] = useState<Set<string>>(new Set())
  // Every post in the room: notes on slides, and the questions and answers of peer review.
  const [everyNote, setNotes] = useState<RoomNote[]>([])
  const [reviews, setReviews] = useState<PeerReview[]>([])
  const [votes, setVotes] = useState<RoomVote[]>([])
  const [source, setSource] = useState<{ file: { name: string; blob: Blob } | null; pages: string[]; notes: string } | null>(null)
  const [cursors, setCursors] = useState<Record<string, Cursor>>({})
  const [, tick] = useState(0)
  const [pin, setPin] = useState<{ page: number; x: number; y: number; rects?: Rect[]; quote?: string } | null>(null)
  const [tool, setTool] = useState<'pin' | 'highlight' | 'draw' | 'erase' | 'pan'>('highlight')
  // The slides, or a blank board everyone can draw on together.
  const [view, setView] = useState<'slides' | 'board'>('slides')
  const [brush, setBrush] = useState<Brush>(savedBrush)
  const [strokes, setStrokes] = useState<Stroke[]>([])
  // Strokes taken back with undo, most recent last, so Ctrl+Y can put them back. A new stroke empties it.
  const [undone, setUndone] = useState<Stroke[]>([])
  const [liveInk, setLiveInk] = useState<Record<string, LiveStroke>>({})
  // Strokes just erased here that the list has not caught up with yet.
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [draft, setDraft] = useState('')
  const [invite, setInvite] = useState<RoomInvite | null>(null)
  // Friends the host has invited from inside the app, so the picker shows them as invited.
  const [invitedFriends, setInvitedFriends] = useState<string[]>([])
  // How many points of each stroke have already gone out to classmates.
  const sentPoints = useRef<Record<string, number>>({})
  const [error, setError] = useState<string | null>(null)
  // What was last kept on this device: a fingerprint of the notes and votes, and when.
  const [saved, setSaved] = useState<{ stamp: string; at: number } | null>(null)
  const [saving, setSaving] = useState(false)
  const live = useRef<ReturnType<typeof openLive> | null>(null)
  const composer = useRef<HTMLInputElement>(null)

  const isHost = !!room && !!me && room.owner_id === me.userId
  const notes = useMemo(() => everyNote.filter((n) => n.kind === 'note'), [everyNote])
  const { slides, total, error: lectureError } = useLecture(source)

  useEffect(() => {
    let alive = true
    let session: ReturnType<typeof openLive> | null = null
    ;(async () => {
      try {
        const [userId, r] = await Promise.all([rooms.me(), rooms.get(roomId)])
        if (!alive) return
        setRoom(r)
        if (!r || !userId) return
        // Drawing is an extra: if it cannot load, the notes still work.
        const [m, n, v, ink, rev] = await Promise.all([rooms.members(roomId), rooms.notes(roomId), rooms.votes(roomId), rooms.strokes(roomId).catch(() => [] as Stroke[]), rooms.reviews(roomId)])
        if (!alive) return
        const mine = m.find((x) => x.user_id === userId)
        const identity = { userId, name: mine?.display_name ?? 'Classmate', color: mine?.color ?? colorFor(userId) }
        setMe(identity)
        setMembers(m)
        setNotes(n)
        setReviews(rev)
        setVotes(v)
        setStrokes(ink)
        if (r.owner_id === userId) {
          rooms.invite(r.id).then((c) => alive && setInvite(c))
          roomInvitedFriends(r.id).then((ids) => alive && setInvitedFriends(ids), () => {})
        }

        session = openLive(roomId, identity, {
          onNote: (c) =>
            setNotes((prev) => (c.type === 'add' ? (prev.some((x) => x.id === c.note.id) ? prev : [...prev, c.note]) : prev.filter((x) => x.id !== c.id))),
          onReview: (c) =>
            setReviews((prev) => (c.type === 'add' ? (prev.some((x) => x.id === c.review.id) ? prev : [...prev, c.review]) : prev.filter((x) => x.id !== c.id))),
          onVote: (c) =>
            setVotes((prev) =>
              c.type === 'add'
                ? prev.some((x) => x.note_id === c.vote.note_id && x.user_id === c.vote.user_id)
                  ? prev
                  : [...prev, c.vote]
                : prev.filter((x) => !(x.note_id === c.noteId && x.user_id === c.userId)),
            ),
          onStroke: (c) => {
            if (c.type === 'add') {
              setStrokes((prev) => (prev.some((x) => x.id === c.stroke.id) ? prev : [...prev, c.stroke]))
              // The finished stroke replaces the half-drawn copy.
              setLiveInk((prev) => {
                if (!(c.stroke.id in prev)) return prev
                const { [c.stroke.id]: _gone, ...rest } = prev
                return rest
              })
            } else setStrokes((prev) => prev.filter((x) => x.id !== c.id))
          },
          onInk: (m) => {
            if (m.userId === userId || typeof m.id !== 'string') return
            setLiveInk((prev) => {
              const now = Date.now()
              const next: Record<string, LiveStroke> = {}
              for (const [id, l] of Object.entries(prev)) if (now - l.at < INK_TTL && id !== m.id) next[id] = l
              if (m.done) return next
              const merged = applyInk(prev[m.id], m)
              if (merged) next[m.id] = merged
              return next
            })
          },
          onMembers: () => void rooms.members(roomId).then((next) => alive && setMembers(next)),
          onPresence: (list) => setOnline(new Set(list.map((p) => p.userId))),
          onCursor: (c) => setCursors((prev) => ({ ...prev, [c.userId]: c })),
        })
        live.current = session

        // Has this device already kept a copy? Then show it as saved and keep it up to date.
        const existing = await savedRooms.get(roomId)
        if (alive && existing) setSaved({ stamp: fingerprint(n.filter((x) => x.kind === 'note'), v, ink), at: existing.savedAt })

        const file = await rooms.file(r).catch(() => null)
        if (alive) setSource({ file, pages: r.pages.length ? r.pages : chunkNotes(r.notes), notes: r.notes })
      } catch (err) {
        if (alive) setError((err as Error).message)
      }
    })()
    // Cursors fade a few seconds after the pen stops moving.
    const fade = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => {
      alive = false
      session?.close()
      live.current = null
      window.clearInterval(fade)
    }
  }, [roomId])

  const voteCount = useMemo(() => {
    const out: Record<string, number> = {}
    for (const v of votes) out[v.note_id] = (out[v.note_id] ?? 0) + 1
    return out
  }, [votes])
  const myVotes = useMemo(() => new Set(votes.filter((v) => v.user_id === me?.userId).map((v) => v.note_id)), [votes, me])

  const stamp = fingerprint(notes, votes, strokes)
  const contributors = useMemo(() => [...new Set(notes.filter((n) => !n.ai).map((n) => n.author_name))], [notes])

  const exp = useLectureExport({ title: room?.title ?? 'Lecture', pages: source?.pages ?? [], notes, votes: voteCount, contributors })

  const keepCopy = useCallback(
    async (quiet = false) => {
      if (!room || !source) return
      setSaving(true)
      try {
        const at = Date.now()
        await savedRooms.put({
          roomId: room.id,
          title: room.title,
          savedAt: at,
          pages: source.pages,
          file: source.file ?? undefined,
          notes,
          strokes,
          votes: voteCount,
          contributors,
        })
        setSaved({ stamp, at })
        if (!quiet) toast('Saved to your account. It stays even if the room closes.', 'good')
      } catch (err) {
        toast(`Could not save: ${(err as Error).message}`, 'bad')
      } finally {
        setSaving(false)
      }
    },
    [room, source, notes, strokes, voteCount, contributors, stamp],
  )

  // Once a copy exists, keep it current as classmates add notes.
  useEffect(() => {
    if (!saved || saved.stamp === stamp || saving) return
    const t = window.setTimeout(() => void keepCopy(true), 2500)
    return () => window.clearTimeout(t)
  }, [saved, stamp, saving, keepCopy])

  const addNote = useCallback(async () => {
    if (!pin || !me || !draft.trim()) return
    const body = draft.trim().slice(0, 500)
    try {
      const [note] = await rooms.addNotes([{ room_id: roomId, author_name: me.name, color: me.color, page: pin.page, x: pin.x, y: pin.y, body, ai: false, quote: pin.quote ?? null, rects: pin.rects ?? null }])
      setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : [...prev, note]))
      setDraft('')
      setPin(null)
    } catch (err) {
      toast((err as Error).message, 'bad')
    }
  }, [pin, me, draft, roomId])

  async function post(kind: 'question' | 'answer', body: string, question?: RoomNote) {
    if (!me) return
    try {
      const [note] = await rooms.addNotes([{ room_id: roomId, author_name: me.name, color: me.color, page: question?.page ?? 0, x: 0.5, y: 0.5, body: body.slice(0, 500), ai: false, kind, parent_id: question?.id ?? null }])
      setNotes((prev) => (prev.some((n) => n.id === note.id) ? prev : [...prev, note]))
    } catch (err) {
      toast((err as Error).message, 'bad')
      throw err
    }
  }

  async function postReview(answer: RoomNote, body: string) {
    if (!me) return
    try {
      const review = await rooms.addReview({ note_id: answer.id, room_id: roomId, author_name: me.name, body: body.slice(0, 300) })
      setReviews((prev) => (prev.some((r) => r.id === review.id) ? prev : [...prev, review]))
    } catch (err) {
      toast((err as Error).message, 'bad')
      throw err
    }
  }

  /** Deleting a question takes its answers and their reviews with it, as the database does. */
  async function deletePeerNote(note: RoomNote) {
    try {
      await rooms.deleteNote(note.id)
      const gone = new Set([note.id, ...everyNote.filter((n) => n.parent_id === note.id).map((n) => n.id)])
      setNotes((prev) => prev.filter((n) => !gone.has(n.id)))
      setReviews((prev) => prev.filter((r) => !gone.has(r.note_id)))
    } catch (err) {
      toast((err as Error).message, 'bad')
    }
  }

  async function removeReview(review: PeerReview) {
    try {
      await rooms.deleteReview(review.id)
      setReviews((prev) => prev.filter((r) => r.id !== review.id))
    } catch (err) {
      toast((err as Error).message, 'bad')
    }
  }

  async function toggleVote(note: RoomNote) {
    if (!me) return
    const has = myVotes.has(note.id)
    // Show it straight away; the live update confirms it.
    setVotes((prev) => (has ? prev.filter((v) => !(v.note_id === note.id && v.user_id === me.userId)) : [...prev, { note_id: note.id, room_id: roomId, user_id: me.userId }]))
    try {
      if (has) await rooms.unvote(note.id, me.userId)
      else await rooms.vote(note.id, roomId)
    } catch (err) {
      toast((err as Error).message, 'bad')
    }
  }

  async function copy(text: string, done: string, what: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast(done, 'good')
    } catch {
      await copyDialog(`Copy this ${what}`, text)
    }
  }

  const copyInvite = () => invite && copy(`${location.origin}/app/join/${invite.short_code}`, 'Invite link copied. Send it to classmates you trust.', 'invite link')
  const copyCode = () => invite && copy(invite.short_code, 'Code copied. Read it out or paste it in a chat.', 'code')

  async function newInvite() {
    if (!room || !(await confirmDialog({ title: 'Make a new code and link?', message: 'The old ones stop working straight away. People already in the room stay in.', confirm: 'Make new ones' }))) return
    try {
      setInvite(await rooms.resetInvite(room.id))
      toast('New code and link ready.')
    } catch (err) {
      toast((err as Error).message, 'bad')
    }
  }

  // ---------------------------------------------------------------- drawing
  async function saveStroke(page: number, d: { id: string; kind: Stroke['kind']; style: Stroke['style']; color: string; width: number; points: Stroke['points'] }) {
    if (!me) return
    const stroke: Stroke = { ...d, room_id: roomId, author_id: me.userId, author_name: me.name, page }
    // Show it straight away; the live update confirms it.
    setStrokes((prev) => (prev.some((x) => x.id === stroke.id) ? prev : [...prev, stroke]))
    try {
      await rooms.addStroke(stroke)
    } catch (err) {
      setStrokes((prev) => prev.filter((x) => x.id !== stroke.id))
      toast((err as Error).message || 'Could not save that stroke.', 'bad')
    }
  }

  function sendProgress(page: number, d: { id: string; kind: Stroke['kind']; style: Stroke['style']; color: string; width: number; points: Stroke['points'] }, finished: boolean) {
    const shape = isShape(d.kind)
    const from = shape ? 0 : Math.max(0, (sentPoints.current[d.id] ?? 0) - 1)
    sentPoints.current[d.id] = d.points.length
    if (finished) delete sentPoints.current[d.id]
    live.current?.sendInk({ id: d.id, page, kind: d.kind, style: d.style, color: d.color, width: d.width, points: shape ? d.points : d.points.slice(from), replace: shape || from === 0, done: finished })
  }

  async function eraseStroke(s: Stroke) {
    setHidden((prev) => new Set(prev).add(s.id))
    try {
      await rooms.deleteStrokes([s.id])
      setStrokes((prev) => prev.filter((x) => x.id !== s.id))
    } catch (err) {
      toast((err as Error).message || 'Could not erase that.', 'bad')
    } finally {
      setHidden((prev) => {
        const next = new Set(prev)
        next.delete(s.id)
        return next
      })
    }
  }

  // Slides and the whiteboard keep their own ink, so undo and the counts only look at the one on screen.
  const onBoard = view === 'board'
  const inView = (s: Stroke) => (s.page === WHITEBOARD_PAGE) === onBoard
  const myLast = me ? [...strokes].reverse().find((s) => s.author_id === me.userId && inView(s) && !hidden.has(s.id)) : undefined
  const undo = useCallback(() => {
    if (!myLast) return
    setUndone((prev) => [...prev, myLast])
    void eraseStroke(myLast)
    // eraseStroke only reads state through setters and the room id.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [myLast])
  // The last undone stroke that belongs to what is on screen (slides keep their own ink apart from the board's).
  const nextRedo = [...undone].reverse().find(inView)
  const redo = useCallback(() => {
    if (!nextRedo) return
    setUndone((prev) => prev.filter((s) => s.id !== nextRedo.id))
    void saveStroke(nextRedo.page, { id: nextRedo.id, kind: nextRedo.kind, style: nextRedo.style, color: nextRedo.color, width: nextRedo.width, points: nextRedo.points })
    // saveStroke only reads state through setters, the room id and who is drawing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextRedo])

  // Ctrl or Cmd + Z takes back your last stroke, unless you are typing a note.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      if (!(e.ctrlKey || e.metaKey) || tool === 'pin' || tool === 'highlight') return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault()
        undo()
      } else if (key === 'y' || (key === 'z' && e.shiftKey)) {
        e.preventDefault()
        redo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tool, undo, redo])

  useEffect(() => {
    try {
      localStorage.setItem(PEN_KEY, JSON.stringify(brush))
    } catch {
      // The pen just resets next time.
    }
  }, [brush])

  async function clearInk(everyone: boolean) {
    if (!me) return
    const where = onBoard ? 'the whiteboard' : 'the slides'
    const ok = await confirmDialog({
      title: everyone ? "Erase everyone's drawing on " + where + '?' : 'Erase all of your drawing on ' + where + '?',
      message: everyone ? "Every classmate's ink there is removed for everyone." : "Only your own ink is removed. Your classmates' drawing stays.",
      confirm: 'Erase',
      danger: true,
    })
    if (!ok) return
    try {
      await rooms.clearStrokes(roomId, everyone ? undefined : me.userId, onBoard ? 'board' : 'slides')
      setStrokes((prev) => prev.filter((s) => !(inView(s) && (everyone || s.author_id === me.userId))))
    } catch (err) {
      toast((err as Error).message, 'bad')
    }
  }

  async function closeRoom() {
    if (!room) return
    if (!(await confirmDialog({ title: `Close "${room.title}"?`, message: 'All notes from everyone are deleted from the room. A copy is saved to your account first.', confirm: 'Close room', danger: true }))) return
    await keepCopy(true)
    await rooms.remove(room)
    toast('Room closed. Your copy is saved on the Home page.', 'good')
    navigate('/app')
  }

  if (room === undefined) return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading room" />
  if (room === null || !me) {
    return (
      <div className="flex flex-col items-center gap-4 py-16 text-center">
        <Noodly mood="sad" size={72} />
        <p className="max-w-md text-lg font-bold">{error ?? "This room isn't here, or you haven't been invited. Ask the host for an invite link."}</p>
        <Button onClick={() => navigate('/app')}>Go home</Button>
      </div>
    )
  }

  const fresh = Object.values(cursors).filter((c) => c.userId !== me.userId && Date.now() - c.at < CURSOR_TTL)
  const others = members.filter((m) => m.user_id !== me.userId)
  const drawingOn = tool === 'draw' || tool === 'erase'
  const drawing: Drawing | undefined = drawingOn
    ? {
        brush: tool === 'draw' ? brush : null,
        live: Object.values(liveInk).filter((l) => l.userId !== me.userId && Date.now() - l.at < INK_TTL),
        hidden,
        canErase: (s) => s.author_id === me.userId || isHost,
        onDraw: (page, d) => {
          setUndone([])
          void saveStroke(page, d)
        },
        onProgress: sendProgress,
        onErase: (s) => void eraseStroke(s),
        onMove: (page, p) => p && live.current?.sendCursor(page, p.x, p.y),
      }
    : undefined
  const mine = strokes.filter((s) => s.author_id === me.userId && inView(s)).length

  const penPanel = (
    <PenPanel
      brush={brush}
      onBrush={(next) => {
        setBrush(next)
        // Choosing a pen while erasing or moving around goes back to drawing.
        if (tool === 'erase' || tool === 'pan') setTool('draw')
      }}
      onEraser={() => setTool('erase')}
      erasing={tool === 'erase'}
      onHand={onBoard ? () => setTool('pan') : undefined}
      panning={tool === 'pan'}
      canUndo={!!myLast}
      onUndo={undo}
      mine={mine}
      onClearMine={() => void clearInk(false)}
      onClearAll={isHost && strokes.some(inView) ? () => void clearInk(true) : undefined}
    />
  )

  // On the whiteboard the same tools sit in a column down the board's left edge, like Miro's.
  const boardTools = (
    <BoardToolbar
      brush={brush}
      onBrush={(next) => {
        setBrush(next)
        if (tool === 'erase' || tool === 'pan') setTool('draw')
      }}
      onEraser={() => setTool('erase')}
      erasing={tool === 'erase'}
      onHand={() => setTool('pan')}
      panning={tool === 'pan'}
      canUndo={!!myLast}
      onUndo={undo}
      canRedo={!!nextRedo}
      onRedo={redo}
      mine={mine}
      onClearMine={() => void clearInk(false)}
      onClearAll={isHost && strokes.some(inView) ? () => void clearInk(true) : undefined}
    />
  )

  function show(next: 'slides' | 'board') {
    setView(next)
    // The board is only for drawing and moving around, so start with a pen rather than a tool that does nothing there.
    if (next === 'board' && tool !== 'draw' && tool !== 'erase' && tool !== 'pan') setTool('draw')
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link to="/app" className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Home
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl md:text-5xl">{room.title}</h1>
            <p className="mt-1 text-soft">Highlight text, drop a dot or draw right on a slide, then add a note. Everyone sees it the moment you post.</p>
          </div>
          {isHost && (
            <Button variant="plain" size="sm" icon={<Trash weight="bold" />} onClick={closeRoom}>
              Close room
            </Button>
          )}
        </div>
      </div>

      {isHost && (
        <section className="panel flex flex-wrap items-center gap-x-5 gap-y-3 p-4" aria-label="Invite classmates">
          <div>
            <p className="text-sm font-bold text-soft">Join code</p>
            <p className="font-display text-4xl leading-none tracking-[0.18em]" aria-label={invite ? `Join code ${invite.short_code.split('').join(' ')}` : 'Join code loading'}>
              {invite ? prettyCode(invite.short_code) : '...'}
            </p>
          </div>
          <p className="min-w-52 flex-1 text-sm text-soft">Classmates choose Join a room on Home and type the code, or you send them the link. Only people with one of them can get in.</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="sky" size="sm" icon={<Copy weight="bold" />} onClick={copyCode} disabled={!invite}>
              Copy code
            </Button>
            <Button variant="plain" size="sm" icon={<Copy weight="bold" />} onClick={copyInvite} disabled={!invite}>
              Copy link
            </Button>
            <Button variant="plain" size="sm" onClick={newInvite}>
              New code
            </Button>
          </div>
          <InviteFriends what="this room" invited={invitedFriends} exclude={members.map((m) => m.user_id)} onInvite={(f) => inviteFriend(f.id, { kind: 'room', roomId: room.id })} />
        </section>
      )}

      <section className="panel flex flex-wrap items-center gap-3 p-4" aria-label="Who is in this room">
        <span className="font-bold text-soft">In the room</span>
        {[{ user_id: me.userId, display_name: `${me.name} (you)`, color: me.color, room_id: roomId }, ...others].map((m) => {
          const here = m.user_id === me.userId || online.has(m.user_id)
          return (
            <span key={m.user_id} className={`inline-flex items-center gap-2 rounded-full border-(length:--bw) border-line bg-surface-2 py-1 pl-2 pr-3 font-bold ${here ? '' : 'opacity-50'}`} title={here ? 'Here now' : 'Away'}>
              <span className="size-3 rounded-full" style={{ background: m.color }} />
              {m.display_name}
              {room.owner_id === m.user_id && <span className="text-xs text-soft">host</span>}
              {isHost && m.user_id !== me.userId && (
                <button
                  type="button"
                  aria-label={`Remove ${m.display_name}`}
                  className="text-soft hover:text-bad"
                  onClick={async () => {
                    if (!(await confirmDialog({ title: `Remove ${m.display_name}?`, message: 'They are taken out of the room. They need the code or link again to rejoin.', confirm: 'Remove', danger: true }))) return
                    await rooms.removeMember(roomId, m.user_id)
                    setMembers((prev) => prev.filter((x) => x.user_id !== m.user_id))
                  }}
                >
                  <UserMinus size={16} weight="bold" />
                </button>
              )}
            </span>
          )
        })}
        {members.length === 1 && isHost && <span className="text-sm text-soft">Just you so far. Copy the invite link to bring classmates in.</span>}
      </section>

      <PeerReviewPanel
        threads={threads(everyNote, reviews, voteCount, me.userId)}
        meId={me.userId}
        isHost={isHost}
        myVotes={myVotes}
        onAsk={(body) => post('question', body)}
        onAnswer={(question, body) => post('answer', body, question)}
        onReview={postReview}
        onVote={(note) => void toggleVote(note)}
        onDelete={(note) => void deletePeerNote(note)}
        onDeleteReview={(review) => void removeReview(review)}
      />

      {!onBoard && <LectureActions exp={exp} save={{ saved: !!saved && saved.stamp === stamp, savedAt: saved?.at, busy: saving, onSave: () => void keepCopy() }} />}

      {(error || lectureError) && (
        <p role="alert" className="rounded-control border-(length:--bw) border-line bg-bad-soft px-4 py-3 font-bold">
          {error ?? lectureError}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="What to look at">
        <Chip selected={!onBoard} onClick={() => show('slides')}>
          <span className="inline-flex items-center gap-1.5">
            <Presentation size={18} weight="bold" aria-hidden /> Slides
          </span>
        </Chip>
        <Chip selected={onBoard} onClick={() => show('board')}>
          <span className="inline-flex items-center gap-1.5">
            <ChalkboardSimple size={18} weight="bold" aria-hidden /> Whiteboard
          </span>
        </Chip>
        {onBoard && <span className="text-sm text-soft">A blank board for the whole room. Everyone draws on it at the same time.</span>}
      </div>

      {/* The whiteboard has its tools on the board itself. On slides they stay under the top bar while the page scrolls, so they are always one click away. */}
      {!onBoard && (
        <div className="sticky top-[calc(4rem+var(--bw))] z-20 -mx-2 flex flex-col gap-2 bg-bg px-2 py-2" data-annotation-bar>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Annotation tool">
          <span className="mr-1 font-bold text-soft">{onBoard ? 'Draw by' : 'Annotate by'}</span>
          {!onBoard && (
            <>
              <Chip selected={tool === 'highlight'} onClick={() => setTool('highlight')}>
                <span className="inline-flex items-center gap-1.5">
                  <HighlighterCircle size={18} weight="bold" aria-hidden /> Highlighting text
                </span>
              </Chip>
              <Chip selected={tool === 'pin'} onClick={() => setTool('pin')}>
                <span className="inline-flex items-center gap-1.5">
                  <PushPin size={18} weight="bold" aria-hidden /> Dropping a dot
                </span>
              </Chip>
            </>
          )}
          <Chip selected={tool === 'draw'} onClick={() => setTool('draw')}>
            <span className="inline-flex items-center gap-1.5">
              <PencilSimpleLine size={18} weight="bold" aria-hidden /> Drawing
            </span>
          </Chip>
          <Chip selected={tool === 'erase'} onClick={() => setTool('erase')}>
            <span className="inline-flex items-center gap-1.5">
              <Eraser size={18} weight="bold" aria-hidden /> Erasing
            </span>
          </Chip>
          {onBoard && (
            <Chip selected={tool === 'pan'} onClick={() => setTool('pan')}>
              <span className="inline-flex items-center gap-1.5">
                <HandGrabbing size={18} weight="bold" aria-hidden /> Moving around
              </span>
            </Chip>
          )}
          <span className="text-sm text-soft">
            {tool === 'pan'
              ? 'Drag to move the board. Scroll to zoom in and out where the pointer is.'
              : tool === 'highlight'
              ? 'Drag across the words you want to point at.'
              : tool === 'pin'
                ? 'Click anywhere on a slide.'
                : tool === 'draw'
                  ? 'Draw on a slide. Everyone watches as you go. Pick another tool to scroll on a phone.'
                  : isHost
                    ? 'Drag across any stroke to erase it, yours or a classmate\'s.'
                    : 'Drag across your own strokes to erase them.'}
          </span>
        </div>
          {drawingOn && penPanel}
        </div>
      )}

      {onBoard && (
        <Whiteboard
          strokes={strokes}
          drawing={drawing}
          hand={tool === 'pan'}
          tools={boardTools}
          cursors={(place) => (
            <>
              {fresh.filter((c) => c.page === WHITEBOARD_PAGE).map((c) => (
                <Pen key={c.userId} c={c} w={0} h={0} at={place(c.x, c.y)} />
              ))}
            </>
          )}
        />
      )}

      <div className={onBoard ? 'hidden' : undefined}>
      <LecturePaper
        paperRef={exp.paperRef}
        tool={drawingOn || tool === 'pan' ? 'pin' : tool}
        strokes={strokes}
        drawing={drawing}
        onHighlight={(page, sel) => {
          setPin({ page, x: sel.x, y: sel.y, rects: sel.rects, quote: sel.quote })
          setTimeout(() => composer.current?.focus(), 0)
        }}
        still={exp.still}
        slides={slides}
        total={total}
        error={error ?? lectureError}
        notes={notes}
        voteCount={voteCount}
        myVotes={myVotes}
        canDelete={(n) => n.author_id === me.userId || isHost}
        onVote={toggleVote}
        onDelete={(n) => rooms.deleteNote(n.id).then(() => setNotes((prev) => prev.filter((x) => x.id !== n.id))).catch((e) => toast((e as Error).message, 'bad'))}
        onPick={(page, x, y) => {
          setPin({ page, x, y })
          setTimeout(() => composer.current?.focus(), 0)
        }}
        onMove={(page, p) => p && live.current?.sendCursor(page, p.x, p.y)}
        overlay={(page, { w, h }) => (
          <>
            {fresh.filter((c) => c.page === page).map((c) => (
              <Pen key={c.userId} c={c} w={w} h={h} />
            ))}
            {pin?.page === page && pin.rects?.map((r, i) => (
              <span key={i} className="absolute rounded-[3px] mix-blend-multiply" style={{ left: r.x * w - 2, top: r.y * h - 1, width: r.w * w + 4, height: r.h * h + 2, background: me.color, opacity: 0.35 }} />
            ))}
            {pin?.page === page && !pin.rects && <span className="absolute size-4 -translate-x-1/2 -translate-y-1/2 animate-pulse rounded-full border-2 border-white" style={{ left: pin.x * w, top: pin.y * h, background: me.color }} />}
          </>
        )}
      />
      </div>

      {pin && (
        <form
          className="sticky bottom-20 z-20 flex flex-col gap-2 rounded-[20px] border-(length:--bw) border-line bg-surface p-3 shadow-(--sh-offset-m) md:bottom-4"
          onSubmit={(e) => {
            e.preventDefault()
            void addNote()
          }}
        >
          {pin.quote && (
            <p className="truncate text-sm text-soft">
              On <mark className="rounded px-1 font-bold text-text" style={{ background: `${me.color}55` }}>{pin.quote}</mark>
            </p>
          )}
          <div className="flex items-center gap-2">
            <span className="size-4 shrink-0 rounded-full" style={{ background: me.color }} aria-hidden />
            <input ref={composer} className="field min-w-0 flex-1" placeholder={pin.quote ? 'What should classmates know about this?' : `Note for slide ${pin.page + 1}. What should classmates know here?`} value={draft} maxLength={500} onChange={(e) => setDraft(e.target.value)} />
            <Button type="submit" icon={<PaperPlaneTilt weight="fill" />} disabled={!draft.trim()}>
              Post
            </Button>
            <Button variant="plain" aria-label="Cancel note" icon={<X weight="bold" />} onClick={() => setPin(null)} />
          </div>
        </form>
      )}
    </div>
  )
}

/** Changes whenever a note or vote is added or removed. */
function fingerprint(notes: RoomNote[], votes: RoomVote[], strokes: Stroke[]) {
  return `${notes.map((n) => n.id).sort().join(',')}|${votes.length}|${strokes.map((s) => s.id).sort().join(',')}`
}
