// The personal tutor's whiteboards: what is kept for each, the paper they can start on, and the box that holds
// everything on one. Pure data and geometry, so it can be tested. Saving lives in files.ts, next to the other files
// this browser keeps.
import type { TutorSubjectId } from '../../shared/tutor'
import type { PictureBox, TutorHint } from '../store/tutor'
import type { Stroke } from './ink'
import { workBox, type Box } from './tutorImage'

export type BoardTemplate = 'blank' | 'dots' | 'lines' | 'grid'

export const TEMPLATES: { id: BoardTemplate; name: string; blurb: string }[] = [
  { id: 'blank', name: 'Blank', blurb: 'Plain white paper' },
  { id: 'lines', name: 'Notebook lines', blurb: 'Ruled lines for writing out working' },
  { id: 'grid', name: 'Squared paper', blurb: 'Graphs, tables and neat columns' },
  { id: 'dots', name: 'Dots', blurb: 'A light dotted grid' },
]

export const isTemplate = (v: unknown): v is BoardTemplate => TEMPLATES.some((t) => t.id === v)

/** The question pinned to a board, as kept with it. */
export interface BoardQuestion {
  image: string
  aspect: number
  read: string
  box: PictureBox | null
}

/** One saved whiteboard. Kept on this device, and on the account when there is one (see tutorBoardSync.ts). */
export interface TutorBoardRecord {
  id: string
  title: string
  template: BoardTemplate
  subject: TutorSubjectId
  /** The set it was opened from, for going back to it. */
  setId: string
  strokes: Stroke[]
  question: BoardQuestion | null
  hints: TutorHint[]
  /** Marks that were on the board before the current question, which the tutor is not shown. */
  ignore: string[]
  createdAt: number
  updatedAt: number
  /** Set on this device once the account has a copy. If the account later lacks it, it was deleted from another device. */
  synced?: boolean
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** A name to start with, like "Whiteboard 15 Oct, 14:32". */
export function defaultTitle(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `Whiteboard ${now.getDate()} ${MONTHS[now.getMonth()]}, ${pad(now.getHours())}:${pad(now.getMinutes())}`
}

/** The question's box on the board, with its height worked out from the picture's shape. */
export function questionBox(q: Pick<BoardQuestion, 'aspect' | 'box'>): Box | null {
  return q.box ? { x: q.box.x, y: q.box.y, w: q.box.w, h: q.box.w / q.aspect } : null
}

/** What a saved board looks like: the box that holds its marks and its question, or null when it is empty. */
export function contentBox(strokes: Pick<Stroke, 'points' | 'width'>[], question: Pick<BoardQuestion, 'aspect' | 'box'> | null): Box | null {
  const marks = workBox(strokes)
  const picture = question ? questionBox(question) : null
  if (!marks && !picture) return null
  if (!marks) return picture
  if (!picture) return marks
  const [x0, y0] = [Math.min(marks.x, picture.x), Math.min(marks.y, picture.y)]
  const [x1, y1] = [Math.max(marks.x + marks.w, picture.x + picture.w), Math.max(marks.y + marks.h, picture.y + picture.h)]
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}
