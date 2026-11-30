// The personal tutor's whiteboards on the account as well as on the device. The browser's copy (files.ts) is the working copy and works
// offline; the copy in the database is what the account's other devices read. Saving writes both, and opening the list or a board
// reads both and keeps the newer. Nothing here ever stops a board being saved on the device: a failed upload is reported, not thrown.
import type { TutorSubjectId } from '../../shared/tutor'
import { tutorBoards as device } from './files'
import { supabase } from './supabase'
import { isTemplate, type TutorBoardRecord } from './tutorBoards'

const TABLE = 'tutor_boards'
/** How long to wait for the account before carrying on with the device's copy. */
const WAIT_MS = 8_000
/** The most boards one list asks the account for. */
const FETCH_LIMIT = 300
/** A board bigger than this (a very long session of marks) stays on the device only. */
export const MAX_BOARD_BYTES = 6_000_000

/** How a board is stored in the database. The times are the device's milliseconds. */
export interface BoardRow {
  id: string
  set_id: string
  title: string
  template: string
  subject: string
  data: { strokes?: unknown; question?: unknown; hints?: unknown; ignore?: unknown }
  created_ms: number | string
  updated_ms: number | string
}

export function toRow(b: TutorBoardRecord): BoardRow {
  return {
    id: b.id,
    set_id: b.setId,
    title: b.title,
    template: b.template,
    subject: b.subject,
    data: { strokes: b.strokes, question: b.question, hints: b.hints, ignore: b.ignore },
    created_ms: b.createdAt,
    updated_ms: b.updatedAt,
  }
}

/** A row read back as a board, or null when it is not one this version of the app can open. */
export function fromRow(r: BoardRow): TutorBoardRecord | null {
  if (!r || typeof r.id !== 'string' || !isTemplate(r.template)) return null
  const data = r.data ?? {}
  return {
    id: r.id,
    title: String(r.title ?? ''),
    template: r.template,
    subject: r.subject as TutorSubjectId,
    setId: String(r.set_id ?? ''),
    strokes: Array.isArray(data.strokes) ? (data.strokes as TutorBoardRecord['strokes']) : [],
    question: data.question && typeof data.question === 'object' ? (data.question as TutorBoardRecord['question']) : null,
    hints: Array.isArray(data.hints) ? (data.hints as TutorBoardRecord['hints']) : [],
    ignore: Array.isArray(data.ignore) ? (data.ignore as string[]) : [],
    createdAt: Number(r.created_ms) || 0,
    updatedAt: Number(r.updated_ms) || 0,
  }
}

/**
 * Two lists of the same boards, one from this device and one from the account. The newer copy of each board wins. `toDevice` are the
 * boards the device is missing or has an older copy of, and `toAccount` the ones the account is missing or has an older copy of (which
 * is how boards saved before this existed get uploaded). A board the device marks as already on the account, which the account no longer
 * has, was deleted from another device, so it is in `gone` and left out of `all`. That only counts when `complete` says the account's list
 * was not cut short.
 */
export function mergeBoards(mine: TutorBoardRecord[], theirs: TutorBoardRecord[], complete = true): { all: TutorBoardRecord[]; toDevice: TutorBoardRecord[]; toAccount: TutorBoardRecord[]; gone: TutorBoardRecord[] } {
  const byId = new Map(mine.map((b) => [b.id, b]))
  const remote = new Map(theirs.map((b) => [b.id, b]))
  const toDevice: TutorBoardRecord[] = []
  const toAccount: TutorBoardRecord[] = []
  const gone: TutorBoardRecord[] = []
  for (const b of theirs) {
    const have = byId.get(b.id)
    if (!have || b.updatedAt > have.updatedAt) {
      const copy = { ...b, synced: true }
      toDevice.push(copy)
      byId.set(b.id, copy)
    }
  }
  for (const b of mine) {
    const there = remote.get(b.id)
    if (!there && b.synced && complete) {
      gone.push(b)
      byId.delete(b.id)
    } else if (!there || b.updatedAt > there.updatedAt) toAccount.push(b)
  }
  return { all: [...byId.values()].sort((a, b) => b.updatedAt - a.updatedAt), toDevice, toAccount, gone }
}

const within = <T,>(work: PromiseLike<T>): Promise<T> =>
  Promise.race([Promise.resolve(work), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The account did not answer.')), WAIT_MS))])

/** Is there an account to keep boards on? False with no cloud, and before anyone has signed in or continued as a guest. */
export async function accountOn(): Promise<boolean> {
  if (!supabase) return false
  const session = await supabase.auth.getSession().catch(() => null)
  return !!session?.data.session
}

async function fetchAll(): Promise<TutorBoardRecord[] | null> {
  if (!supabase || !(await accountOn())) return null
  try {
    const { data, error } = await within(supabase.from(TABLE).select('*').order('updated_ms', { ascending: false }).limit(FETCH_LIMIT))
    if (error || !data) return null
    return (data as BoardRow[]).map(fromRow).filter((b): b is TutorBoardRecord => !!b)
  } catch {
    return null
  }
}

async function fetchOne(id: string): Promise<TutorBoardRecord | null> {
  if (!supabase || !(await accountOn())) return null
  try {
    const { data, error } = await within(supabase.from(TABLE).select('*').eq('id', id).maybeSingle())
    return error || !data ? null : fromRow(data as BoardRow)
  } catch {
    return null
  }
}

async function upload(board: TutorBoardRecord): Promise<boolean> {
  if (!supabase) return false
  const row = toRow(board)
  if (JSON.stringify(row).length > MAX_BOARD_BYTES) return false
  try {
    const { error } = await within(supabase.from(TABLE).upsert(row, { onConflict: 'id' }))
    return !error
  } catch {
    return false
  }
}

/** Where a saved board went: onto the account as well, only the device (no account to use), or only the device because the account could not be reached. */
export type SavedTo = 'account' | 'device' | 'failed'

export const boards = {
  /** The boards on this device and the account together. Boards only one side has are copied to the other. */
  async list(): Promise<TutorBoardRecord[]> {
    const mine = await device.list()
    const theirs = await fetchAll()
    if (!theirs) return mine
    const { all, toDevice, toAccount, gone } = mergeBoards(mine, theirs, theirs.length < FETCH_LIMIT)
    await Promise.all([...toDevice.map((b) => device.put(b).catch(() => undefined)), ...gone.map((b) => device.remove(b.id).catch(() => undefined))])
    void Promise.all(toAccount.map(async (b) => ((await upload(b)) ? device.put({ ...b, synced: true }).catch(() => undefined) : undefined)))
    return all
  },

  /** A board by id: whichever of the device's copy and the account's is newer, so a board saved on another device opens here. */
  async get(id: string): Promise<TutorBoardRecord | undefined> {
    const mine = await device.get(id)
    const theirs = await fetchOne(id)
    if (theirs && (!mine || theirs.updatedAt > mine.updatedAt)) {
      await device.put(theirs).catch(() => undefined)
      return theirs
    }
    return mine
  },

  /** Saves to the device, which has to work, and then to the account. */
  async put(board: TutorBoardRecord): Promise<SavedTo> {
    await device.put(board)
    if (!(await accountOn())) return 'device'
    if (!(await upload(board))) return 'failed'
    await device.put({ ...board, synced: true }).catch(() => undefined)
    return 'account'
  },

  /** Removes it from the device and the account. A board whose removal from the account fails comes back at the next list, which is why that is reported. */
  async remove(id: string): Promise<boolean> {
    await device.remove(id)
    if (!supabase || !(await accountOn())) return true
    try {
      const { error } = await within(supabase.from(TABLE).delete().eq('id', id))
      return !error
    } catch {
      return false
    }
  },
}
