// Lecture Rooms: a host shares a lecture with classmates they invite, and everyone pins notes
// on the slides together. Notes sync through Supabase Realtime; cursors and who is here use
// a broadcast and presence channel that never touches the database.
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js'
import { cleanStroke, WHITEBOARD_PAGE, type InkKind, type InkStyle, type LiveStroke, type Pt, type Stroke } from './ink'
import { supabase } from './supabase'

export interface Room {
  id: string
  owner_id: string
  set_id: string | null
  title: string
  notes: string
  pages: string[]
  file_name: string | null
  file_path: string | null
  created_at: string
}

export interface RoomMember {
  room_id: string
  user_id: string
  display_name: string
  color: string
}

/** A box on a slide, as fractions of its width and height. */
export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

export interface RoomNote {
  id: string
  room_id: string
  author_id: string
  author_name: string
  color: string
  page: number
  x: number
  y: number
  body: string
  ai: boolean
  created_at: string
  /** The text this note highlights, and the boxes to colour in. Null for a plain dot. */
  quote: string | null
  rects: Rect[] | null
  /** A plain note on a slide, a question to the room, or a classmate's answer to one (see peerReview.ts). */
  kind: NoteKind
  /** The question an answer belongs to. */
  parent_id: string | null
}

export type NoteKind = 'note' | 'question' | 'answer'

/** A comment on a classmate's answer. */
export interface PeerReview {
  id: string
  note_id: string
  room_id: string
  author_id: string
  author_name: string
  body: string
  created_at: string
}

/** Rows from before peer review existed have no kind. */
export function normaliseNote(n: RoomNote): RoomNote {
  return { ...n, kind: n.kind ?? 'note', parent_id: n.parent_id ?? null }
}

export interface RoomVote {
  note_id: string
  room_id: string
  user_id: string
}

/** The two ways into a room: a short code to read out, and the long one inside the invite link. */
export interface RoomInvite {
  code: string
  short_code: string
}

export interface Cursor {
  userId: string
  name: string
  color: string
  page: number
  x: number
  y: number
  at: number
}

/** Pen colours for classmates, bright enough on white paper. */
export const MEMBER_COLORS = ['#2563eb', '#059669', '#ea580c', '#7c3aed', '#0891b2', '#ca8a04', '#dc2626']

export function colorFor(userId: string) {
  let h = 0
  for (const ch of userId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return MEMBER_COLORS[h % MEMBER_COLORS.length]
}

function client(): SupabaseClient {
  if (!supabase) throw new Error('Lecture Rooms need cloud sync. Turn on anonymous sign-ins in Supabase.')
  return supabase
}

async function must<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p
  if (error) throw new Error(error.message)
  return data as T
}

export const rooms = {
  async me() {
    const { data } = await client().auth.getUser()
    return data.user?.id ?? null
  },

  async create(input: { title: string; notes: string; pages: string[]; setId?: string; file?: { name: string; blob: Blob } }): Promise<Room> {
    const db = client()
    const room = await must<Room>(
      db
        .from('rooms')
        .insert({ title: input.title.slice(0, 120), notes: input.notes.slice(0, 60_000), pages: input.pages.slice(0, 500), set_id: input.setId ?? null, file_name: input.file?.name ?? null })
        .select()
        .single(),
    )
    if (input.file) {
      const path = `${room.id}/${input.file.name.replace(/[^\w.-]+/g, '_')}`
      const up = await db.storage.from('room-files').upload(path, input.file.blob, { contentType: input.file.blob.type || undefined })
      if (up.error) {
        await db.from('rooms').delete().eq('id', room.id)
        throw new Error(`Could not upload the lecture file: ${up.error.message}`)
      }
      return must<Room>(db.from('rooms').update({ file_path: path }).eq('id', room.id).select().single())
    }
    return room
  },

  get: (id: string) => must<Room | null>(client().from('rooms').select('*').eq('id', id).maybeSingle()),

  /** The host's room for one of their study sets, if they made one. */
  async forSet(setId: string) {
    const me = await rooms.me()
    if (!me) return null
    return must<Room | null>(client().from('rooms').select('*').eq('set_id', setId).eq('owner_id', me).order('created_at', { ascending: false }).limit(1).maybeSingle())
  },

  /** Every room you host or have joined. */
  async mine() {
    const me = await rooms.me()
    if (!me) return []
    const memberships = await must<{ room_id: string }[]>(client().from('room_members').select('room_id').eq('user_id', me))
    if (!memberships.length) return []
    return must<Room[]>(
      client()
        .from('rooms')
        .select('*')
        .in(
          'id',
          memberships.map((m) => m.room_id),
        )
        .order('created_at', { ascending: false }),
    )
  },

  remove: async (room: Room) => {
    if (room.file_path) await client().storage.from('room-files').remove([room.file_path])
    await must(client().from('rooms').delete().eq('id', room.id))
  },

  async file(room: Room): Promise<{ name: string; blob: Blob } | null> {
    if (!room.file_path || !room.file_name) return null
    const { data, error } = await client().storage.from('room-files').download(room.file_path)
    if (error) throw new Error('Could not download the lecture file.')
    return { name: room.file_name, blob: data }
  },

  invite: (roomId: string) => must<RoomInvite | null>(client().from('room_invites').select('code,short_code').eq('room_id', roomId).maybeSingle()),

  /** A new long code. The database gives the short one a new value at the same time. */
  async resetInvite(roomId: string) {
    const bytes = crypto.getRandomValues(new Uint8Array(16))
    const code = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    await must(client().from('room_invites').update({ code }).eq('room_id', roomId))
    return (await rooms.invite(roomId)) as RoomInvite
  },

  preview: async (code: string) =>
    (await must<{ room_id: string; title: string; host_name: string | null; members: number }[]>(client().rpc('room_preview', { p_code: code })))[0] ?? null,

  async join(code: string, name: string, color: string) {
    const id = await must<string | null>(client().rpc('join_room', { p_code: code, p_name: name, p_color: color }))
    if (!id) throw new Error('That code is not valid any more. Check it, or ask the host for a new one.')
    return id
  },

  members: (roomId: string) => must<RoomMember[]>(client().from('room_members').select('room_id,user_id,display_name,color').eq('room_id', roomId).order('joined_at')),

  removeMember: (roomId: string, userId: string) => must(client().from('room_members').delete().eq('room_id', roomId).eq('user_id', userId)),

  async notes(roomId: string) {
    return (await must<RoomNote[]>(client().from('room_notes').select('*').eq('room_id', roomId).order('created_at'))).map(normaliseNote)
  },

  async addNotes(notes: (Omit<RoomNote, 'id' | 'author_id' | 'created_at' | 'quote' | 'rects' | 'kind' | 'parent_id'> & { quote?: string | null; rects?: Rect[] | null; kind?: NoteKind; parent_id?: string | null })[]) {
    // Plain notes leave kind out, so they still save before the peer review migration has run.
    const rows = notes.map(({ kind, parent_id, ...rest }) => (kind && kind !== 'note' ? { ...rest, kind, parent_id: parent_id ?? null } : rest))
    return (await must<RoomNote[]>(client().from('room_notes').insert(rows).select())).map(normaliseNote)
  },

  /** Comments on answers in this room. Empty (not an error) before the peer review migration has run. */
  async reviews(roomId: string) {
    const { data, error } = await client().from('peer_review').select('*').eq('room_id', roomId).order('created_at')
    return error ? ([] as PeerReview[]) : (data as PeerReview[])
  },

  addReview: async (review: { note_id: string; room_id: string; author_name: string; body: string }) =>
    must<PeerReview>(client().from('peer_review').insert(review).select().single()),

  deleteReview: (id: string) => must(client().from('peer_review').delete().eq('id', id)),

  deleteNote: (id: string) => must(client().from('room_notes').delete().eq('id', id)),

  votes: (roomId: string) => must<RoomVote[]>(client().from('room_note_votes').select('note_id,room_id,user_id').eq('room_id', roomId)),

  vote: (noteId: string, roomId: string) => must(client().from('room_note_votes').insert({ note_id: noteId, room_id: roomId })),

  unvote: (noteId: string, userId: string) => must(client().from('room_note_votes').delete().eq('note_id', noteId).eq('user_id', userId)),

  async strokes(roomId: string): Promise<Stroke[]> {
    const rows = await must<Partial<Stroke>[]>(client().from('room_strokes').select('*').eq('room_id', roomId).order('created_at'))
    return rows.map(cleanStroke).filter((s): s is Stroke => !!s)
  },

  /** The id is chosen on the drawing device, so classmates can swap their live copy for this one. */
  async addStroke(s: Omit<Stroke, 'author_id' | 'created_at'>): Promise<Stroke> {
    const row = await must<Partial<Stroke>>(
      client().from('room_strokes').insert({ id: s.id, room_id: s.room_id, author_name: s.author_name, page: s.page, kind: s.kind, style: s.style, color: s.color, width: s.width, points: s.points }).select().single(),
    )
    return cleanStroke(row) ?? { ...s, author_id: '' }
  },

  deleteStrokes: (ids: string[]) => (ids.length ? must(client().from('room_strokes').delete().in('id', ids)) : Promise.resolve(null)),

  /** Hosts can clear a whole room. Everyone else is limited to their own by the database. `scope` picks the slides or the whiteboard. */
  clearStrokes: (roomId: string, authorId?: string, scope: 'slides' | 'board' = 'slides') => {
    let q = client().from('room_strokes').delete().eq('room_id', roomId)
    q = scope === 'board' ? q.eq('page', WHITEBOARD_PAGE) : q.lt('page', WHITEBOARD_PAGE)
    return must(authorId ? q.eq('author_id', authorId) : q)
  },
}

/** What a classmate sends while still drawing. Shapes send both corners each time; paths send only what is new. */
export interface InkMessage {
  id: string
  userId: string
  name: string
  page: number
  kind: InkKind
  style: InkStyle
  color: string
  width: number
  points: Pt[]
  /** True when `points` is the whole stroke so far rather than the next few points. */
  replace: boolean
  /** The pen was lifted (or the stroke was dropped). */
  done: boolean
}

/** Turns a classmate's message into the stroke to show, adding to what we already have for that id. */
export function applyInk(prev: LiveStroke | undefined, m: InkMessage): LiveStroke | null {
  const clean = cleanStroke({ id: m.id, kind: m.kind, style: m.style, color: m.color, width: m.width, points: m.points, page: m.page, author_id: m.userId, author_name: m.name })
  if (!clean) return null
  const points = m.replace || !prev ? clean.points : [...prev.points, ...clean.points].slice(-800)
  return { id: m.id, userId: m.userId, name: clean.author_name, page: clean.page, kind: clean.kind, style: clean.style, color: clean.color, width: clean.width, points, at: Date.now() }
}

/** The characters of a code, from whatever was typed: any case, with spaces or dashes. */
export function normaliseCode(input: string): string {
  return input.replace(/[^a-z0-9]/gi, '').toUpperCase()
}

/** A short code is 6 characters; the long code in older links is 32. */
export function isShortCode(input: string): boolean {
  return normaliseCode(input).length === 6
}

/** Shown as ABC-DEF so it is easy to read out loud. */
export function prettyCode(code: string): string {
  return code.length === 6 ? `${code.slice(0, 3)}-${code.slice(3)}` : code
}

export interface LiveHandlers {
  onNote: (change: { type: 'add'; note: RoomNote } | { type: 'remove'; id: string }) => void
  onReview: (change: { type: 'add'; review: PeerReview } | { type: 'remove'; id: string }) => void
  onVote: (change: { type: 'add'; vote: RoomVote } | { type: 'remove'; noteId: string; userId: string }) => void
  onMembers: () => void
  onPresence: (online: { userId: string; name: string; color: string }[]) => void
  onCursor: (cursor: Cursor) => void
  onStroke: (change: { type: 'add'; stroke: Stroke } | { type: 'remove'; id: string }) => void
  onInk: (message: InkMessage) => void
}

/** Join the room's live channel. Returns a function to send your cursor, and one to leave. */
export function openLive(roomId: string, me: { userId: string; name: string; color: string }, h: LiveHandlers) {
  const db = client()
  const channel: RealtimeChannel = db.channel(`room-${roomId}`, { config: { presence: { key: me.userId }, broadcast: { self: false } } })
  const byRoom = `room_id=eq.${roomId}`

  channel
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_notes', filter: byRoom }, (p) => h.onNote({ type: 'add', note: normaliseNote(p.new as RoomNote) }))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'peer_review', filter: byRoom }, (p) => h.onReview({ type: 'add', review: p.new as PeerReview }))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'peer_review' }, (p) => h.onReview({ type: 'remove', id: (p.old as { id: string }).id }))
    // Deletes cannot be filtered by room, so they arrive with just the id.
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_notes' }, (p) => h.onNote({ type: 'remove', id: (p.old as { id: string }).id }))
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_note_votes', filter: byRoom }, (p) => h.onVote({ type: 'add', vote: p.new as RoomVote }))
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_note_votes' }, (p) => {
      const old = p.old as { note_id: string; user_id: string }
      h.onVote({ type: 'remove', noteId: old.note_id, userId: old.user_id })
    })
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_strokes', filter: byRoom }, (p) => {
      const stroke = cleanStroke(p.new as Partial<Stroke>)
      if (stroke) h.onStroke({ type: 'add', stroke })
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_strokes' }, (p) => h.onStroke({ type: 'remove', id: (p.old as { id: string }).id }))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'room_members', filter: byRoom }, () => h.onMembers())
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'room_members' }, () => h.onMembers())
    .on('presence', { event: 'sync' }, () => {
      const state = channel.presenceState<{ name: string; color: string }>()
      h.onPresence(Object.entries(state).map(([userId, metas]) => ({ userId, name: metas[0]?.name ?? 'Classmate', color: metas[0]?.color ?? '#2563eb' })))
    })
    .on('broadcast', { event: 'ink' }, ({ payload }) => h.onInk(payload as InkMessage))
    .on('broadcast', { event: 'cursor' }, ({ payload }) => h.onCursor({ ...(payload as Omit<Cursor, 'at'>), at: Date.now() }))
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') void channel.track({ name: me.name, color: me.color })
    })

  let last = 0
  return {
    sendCursor(page: number, x: number, y: number) {
      const now = Date.now()
      if (now - last < 50) return
      last = now
      void channel.send({ type: 'broadcast', event: 'cursor', payload: { userId: me.userId, name: me.name, color: me.color, page, x, y } })
    },
    sendInk(message: Omit<InkMessage, 'userId' | 'name'>) {
      void channel.send({ type: 'broadcast', event: 'ink', payload: { ...message, userId: me.userId, name: me.name } })
    },
    close: () => void db.removeChannel(channel),
  }
}

/** Plain notes split into pages, for rooms without a slide file. */
export function chunkNotes(notes: string, size = 900): string[] {
  const paras = notes.split(/\n{2,}|(?<=\.)\s+(?=\[Slide \d+\])/).map((p) => p.trim()).filter(Boolean)
  const pages: string[] = []
  let cur = ''
  for (const p of paras) {
    if (cur && cur.length + p.length > size) {
      pages.push(cur)
      cur = ''
    }
    cur = cur ? `${cur}\n\n${p}` : p
  }
  if (cur) pages.push(cur)
  return pages.length ? pages : [notes.slice(0, size)]
}
