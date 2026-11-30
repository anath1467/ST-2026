// The original uploaded file for each study set, kept in this browser's IndexedDB.
// Files can be tens of MB, which is too big for localStorage or the notes column.
// This is the device's own copy. accountSync.ts wraps these stores to keep the same records on the account too, and is what the pages use.
import type { ExamSubjectId } from '../../shared/examSubjects'
import type { CheatSection, ExamDocument, ExamPaper, SlideNotes } from '../../shared/types'
import type { Stroke } from './ink'
import type { RoomNote } from './rooms'
import type { TutorBoardRecord } from './tutorBoards'

export interface SetFile {
  setId: string
  name: string
  type: string
  blob: Blob
  /** Text of each page or slide, used to annotate them. */
  pages: string[]
  annotations?: SlideNotes[]
  /** Slide numbers the AI judged are not study content (admin, reading lists, dividers), so they are not annotated. */
  skipped?: number[]
  /** Extra sources to annotate from, kept so a later run can reuse them. */
  textbook?: { name: string; pages: string[]; /** Pages to search, as typed, like "42-67, 80". Blank means all. */ range?: string }
  /** `cues` are [word index, seconds] pairs when the file had timestamps, so a reference can say "Lecture 23:10". */
  transcript?: { name: string; text: string; cues?: [number, number][] }
  /** When this was last changed (ms), so the newer of this device's copy and the account's can be told apart. */
  updatedAt?: number
}

const DB = 'noodle-files'
const STORE = 'files'
const SAVED = 'saved-rooms'
const CHEATS = 'cheatsheets'
const BOARDS = 'tutor-boards'
const PAPERS = 'exam-papers'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 5)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'setId' })
      if (!db.objectStoreNames.contains(SAVED)) db.createObjectStore(SAVED, { keyPath: 'roomId' })
      if (!db.objectStoreNames.contains(CHEATS)) db.createObjectStore(CHEATS, { keyPath: 'setId' })
      if (!db.objectStoreNames.contains(BOARDS)) db.createObjectStore(BOARDS, { keyPath: 'id' })
      if (!db.objectStoreNames.contains(PAPERS)) db.createObjectStore(PAPERS, { keyPath: 'setId' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const req = fn(db.transaction(store, mode).objectStore(store))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** A lecture room frozen at a moment, kept on this device and the account so it outlives the room. */
export interface SavedRoom {
  roomId: string
  title: string
  savedAt: number
  /** Text of each page, or the notes cut into pages for lectures without a slide file. */
  pages: string[]
  file?: { name: string; blob: Blob }
  notes: RoomNote[]
  /** Everyone's pen strokes. Copies saved before drawing existed do not have this. */
  strokes?: Stroke[]
  /** Helpful votes per note id. */
  votes: Record<string, number>
  contributors: string[]
}

export const savedRooms = {
  get: (roomId: string) => run<SavedRoom | undefined>('readonly', (s) => s.get(roomId), SAVED).catch(() => undefined),
  put: (saved: SavedRoom) => run('readwrite', (s) => s.put(saved), SAVED),
  remove: (roomId: string) => run('readwrite', (s) => s.delete(roomId), SAVED).catch(() => undefined),
  list: () => run<SavedRoom[]>('readonly', (s) => s.getAll(), SAVED).then((all) => all.sort((a, b) => b.savedAt - a.savedAt)).catch(() => [] as SavedRoom[]),
}

/** The ways of changing a set's file that are built from reading and writing it whole, for whichever store holds it. */
export function fileEdits(base: { get(setId: string): Promise<SetFile | undefined>; put(file: SetFile): Promise<unknown> }) {
  return {
    async saveAnnotations(setId: string, annotations: SlideNotes[], skipped: number[]) {
      const file = await base.get(setId)
      if (file) await base.put({ ...file, annotations, skipped })
    },
    async patch(setId: string, changes: Partial<Pick<SetFile, 'textbook' | 'transcript'>>) {
      const file = await base.get(setId)
      if (file) await base.put({ ...file, ...changes })
    },
    /**
     * Like patch, but for a set that has no file yet (notes that were typed or pasted): the notes are kept as a
     * small text file so the textbook and transcript have somewhere to live.
     */
    async attach(setId: string, notes: string, changes: Partial<Pick<SetFile, 'textbook' | 'transcript'>>) {
      const file = await base.get(setId)
      if (file) return base.put({ ...file, ...changes })
      // No pages: lecture rooms and cheat sheets then split the notes themselves, as they do for any pasted set.
      return base.put({ setId, name: 'Notes.txt', type: 'text/plain', blob: new Blob([notes], { type: 'text/plain' }), pages: [], ...changes })
    },
  }
}

const deviceSetFiles = {
  get: (setId: string) => run<SetFile | undefined>('readonly', (s) => s.get(setId)).catch(() => undefined),
  put: (file: SetFile) => run('readwrite', (s) => s.put(file)),
  remove: (setId: string) => run('readwrite', (s) => s.delete(setId)).catch(() => undefined),
  list: () => run<SetFile[]>('readonly', (s) => s.getAll()).catch(() => [] as SetFile[]),
}

export const setFiles = { ...deviceSetFiles, ...fileEdits(deviceSetFiles) }

export const isSlideFile = (file: Pick<SetFile, 'name'>) => /\.(pdf|pptx)$/i.test(file.name)
export const isPdf = (file: Pick<SetFile, 'name'>) => /\.pdf$/i.test(file.name)

/** A cheat sheet in progress or finished. Batches are kept as they arrive, so a long deck can stop and pick up again. */
export interface CheatsheetRecord {
  setId: string
  /** Which version of the reading this is. Older ones read less and are not reused. */
  v?: number
  /** Fingerprint of the slides this was made from. Work for different slides is thrown away. */
  source: string
  /** What the AI pulled from each batch of slides, by batch key. */
  batches: Record<string, { title: string; sections: CheatSection[] }>
  /** The run claimed for this sheet. The server only answers cheat sheet requests that carry a live one. */
  runId?: string
  /** When that run was claimed (ms). A run can be picked up again for about two days. */
  runStartedAt?: number
  /** The finished, organised sheet: every section before any trimming to fit the page. */
  sheet?: { title: string; sections: CheatSection[]; dropped: number; /** What the last formatting check did, when it has run. */ format?: { fixed: number; left: number } }
  updatedAt: number
}

export const cheatsheets = {
  get: (setId: string) => run<CheatsheetRecord | undefined>('readonly', (s) => s.get(setId), CHEATS).catch(() => undefined),
  put: (record: CheatsheetRecord) => run('readwrite', (s) => s.put(record), CHEATS),
  remove: (setId: string) => run('readwrite', (s) => s.delete(setId), CHEATS).catch(() => undefined),
  list: () => run<CheatsheetRecord[]>('readonly', (s) => s.getAll(), CHEATS).catch(() => [] as CheatsheetRecord[]),
}

/** The personal tutor's whiteboards, newest first. This is the device's copy; tutorBoardSync.ts keeps them on the account too. */
export const tutorBoards = {
  get: (id: string) => run<TutorBoardRecord | undefined>('readonly', (s) => s.get(id), BOARDS).catch(() => undefined),
  put: (board: TutorBoardRecord) => run('readwrite', (s) => s.put(board), BOARDS),
  remove: (id: string) => run('readwrite', (s) => s.delete(id), BOARDS).catch(() => undefined),
  list: () => run<TutorBoardRecord[]>('readonly', (s) => s.getAll(), BOARDS).then((all) => all.sort((a, b) => b.updatedAt - a.updatedAt)).catch(() => [] as TutorBoardRecord[]),
}

/** The documents a student gave for a set (past papers, the specification, notes), and the practice paper made from them. Kept on this device, and on the account when there is one (see accountSync.ts). */
export interface ExamPaperRecord {
  setId: string
  /** The text read out of each past paper. */
  documents: ExamDocument[]
  focus: string
  /** The subject picked for the paper. Missing is the same as "Not sure". */
  subject?: ExamSubjectId
  /** The newest practice papers: one, or Paper 1 and Paper 2 and so on. Making them again replaces them. */
  papers?: ExamPaper[]
  /** How many papers the exam has, which is more than `papers` holds when writing stopped partway. */
  count?: number
  /** Questions in it that follow a past paper question word for word. */
  reused?: number
  /** What the papers took from the allowance, in pounds. */
  spentGbp?: number
  madeAt?: number
  updatedAt: number
}

export const examPapers = {
  get: (setId: string) => run<ExamPaperRecord | undefined>('readonly', (s) => s.get(setId), PAPERS).catch(() => undefined),
  put: (record: ExamPaperRecord) => run('readwrite', (s) => s.put(record), PAPERS),
  remove: (setId: string) => run('readwrite', (s) => s.delete(setId), PAPERS).catch(() => undefined),
  list: () => run<ExamPaperRecord[]>('readonly', (s) => s.getAll(), PAPERS).catch(() => [] as ExamPaperRecord[]),
}
