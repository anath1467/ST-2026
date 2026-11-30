import { create } from 'zustand'
import type { TutorReply } from '../../shared/types'
import type { TutorSubjectId } from '../../shared/tutor'
import type { Stroke } from '../lib/ink'
import type { BoardQuestion, BoardTemplate, TutorBoardRecord } from '../lib/tutorBoards'

/** One hint the tutor gave. A reply that could not read the picture is not kept as a hint. */
export interface TutorHint extends TutorReply {
  id: number
  /** 'unasked': the tutor stepped in because the working was heading the wrong way. 'answer': the student asked to see it. */
  kind?: 'unasked' | 'answer'
}

/** Where the question sits on the board, in world pixels. `w` is its width; its height follows the picture's shape. */
export interface PictureBox {
  x: number
  y: number
  w: number
}

interface TutorState {
  revision: number
  /** Whether the tutor's panel is showing on the board. */
  open: boolean
  subject: TutorSubjectId
  /** The saved board being edited, or null for one that has not been saved yet. */
  boardId: string | null
  title: string
  template: BoardTemplate
  /** Changes since it was last saved or opened. Leaving with this set asks whether to save. */
  dirty: boolean
  /** The pasted question: the picture, its width over height, how the tutor read it, and where it is on the board. */
  question: BoardQuestion | null
  hints: TutorHint[]
  /**
   * The student's pen marks that were already on the board before the current question. Only marks drawn since
   * count as working on it, so an earlier question's sums are not shown to the tutor again.
   */
  ignore: string[]
  /** The marks on the board being edited. */
  board: Stroke[]
  /** Marks taken back with undo, most recent last. Drawing something new empties it. */
  undone: Stroke[]
  draw: (stroke: Stroke) => void
  erase: (id: string) => void
  undo: () => void
  redo: () => void
  clearBoard: () => void
  setOpen: (open: boolean) => void
  setSubject: (subject: TutorSubjectId) => void
  /** Starts a question. `ownStrokeIds` are the student's marks on the board right now. */
  setQuestion: (image: string, aspect: number, ownStrokeIds: string[]) => void
  setBox: (box: PictureBox) => void
  clear: (ownStrokeIds: string[]) => void
  addHint: (reply: TutorReply, kind?: TutorHint['kind'], revision?: number) => void
  /** Opens a saved board for editing. */
  load: (record: TutorBoardRecord) => void
  /** Starts an empty board on a kind of paper. */
  reset: (template: BoardTemplate, subject: TutorSubjectId) => void
  /** The board was written to disk under this id and name. */
  saved: (id: string, title: string) => void
}

let nextId = 1

// The board being edited lives here while the page is open. Saving it (see lib/files.ts) is what keeps it.
export const useTutor = create<TutorState>((set) => ({
  revision: 0,
  open: false,
  subject: 'general',
  boardId: null,
  title: '',
  template: 'blank',
  dirty: false,
  question: null,
  hints: [],
  ignore: [],
  board: [],
  undone: [],
  draw: (stroke) => set((s) => ({ board: s.board.some((x) => x.id === stroke.id) ? s.board : [...s.board, stroke], undone: [], dirty: true })),
  erase: (id) => set((s) => ({ board: s.board.filter((x) => x.id !== id), dirty: true })),
  undo: () => set((s) => (s.board.length ? { board: s.board.slice(0, -1), undone: [...s.undone, s.board[s.board.length - 1]], dirty: true } : {})),
  redo: () => set((s) => (s.undone.length ? { board: [...s.board, s.undone[s.undone.length - 1]], undone: s.undone.slice(0, -1), dirty: true } : {})),
  clearBoard: () => set({ board: [], undone: [], dirty: true }),
  setOpen: (open) => set({ open }),
  setSubject: (subject) => set((s) => subject === s.subject ? {} : { subject, hints: [], revision: s.revision + 1, dirty: true }),
  setQuestion: (image, aspect, ownStrokeIds) =>
    set((s) => ({ revision: s.revision + 1, question: { image, aspect, read: '', box: null }, hints: [], open: true, dirty: true, ignore: s.question ? ownStrokeIds : s.ignore })),
  setBox: (box) => set((s) => (s.question ? { question: { ...s.question, box }, dirty: true } : {})),
  clear: (ownStrokeIds) => set((s) => ({ revision: s.revision + 1, question: null, hints: [], ignore: ownStrokeIds, dirty: true })),
  addHint: (reply, kind, revision) =>
    set((s) => !s.question || !reply.ok || (revision !== undefined && revision !== s.revision) ? {} : ({
      question: s.question ? { ...s.question, read: reply.read || s.question.read } : s.question,
      hints: [...s.hints, { ...reply, id: nextId++, ...(kind ? { kind } : {}) }],
      dirty: true,
    })),
  load: (r) => {
    // Hint ids only need to be unique among the board's own, so carry on after the highest one.
    nextId = Math.max(nextId, ...r.hints.map((h) => h.id + 1))
    set((s) => ({ revision: s.revision + 1, boardId: r.id, title: r.title, template: r.template, subject: r.subject, board: r.strokes, undone: [], question: r.question, hints: r.hints, ignore: r.ignore, dirty: false, open: true }))
  },
  reset: (template, subject) =>
    set((s) => ({ revision: s.revision + 1, boardId: null, title: '', template, subject, board: [], undone: [], question: null, hints: [], ignore: [], dirty: false, open: true })),
  saved: (id, title) => set({ boardId: id, title, dirty: false }),
}))
