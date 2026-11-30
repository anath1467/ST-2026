// Peer review in a Lecture Room: questions, the answers classmates post, and the comments on those answers.
// Pure functions over the room's notes, so the rules are easy to test.
import type { PeerReview, RoomNote } from './rooms'

export interface AnswerView {
  note: RoomNote
  votes: number
  reviews: PeerReview[]
}

export interface Thread {
  question: RoomNote
  /** Most helpful first, then oldest. */
  answers: AnswerView[]
  /** The answer this person already gave, if they did. */
  mine: AnswerView | null
}

/** Questions oldest first, each with its answers and their comments. Plain notes are left out. */
export function threads(notes: RoomNote[], reviews: PeerReview[], voteCount: Record<string, number>, meId: string | null): Thread[] {
  const byNote = new Map<string, PeerReview[]>()
  for (const r of reviews) byNote.set(r.note_id, [...(byNote.get(r.note_id) ?? []), r])
  for (const list of byNote.values()) list.sort((a, b) => a.created_at.localeCompare(b.created_at))

  return notes
    .filter((n) => n.kind === 'question')
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
    .map((question) => {
      const answers = notes
        .filter((n) => n.kind === 'answer' && n.parent_id === question.id)
        .map<AnswerView>((note) => ({ note, votes: voteCount[note.id] ?? 0, reviews: byNote.get(note.id) ?? [] }))
        .sort((a, b) => b.votes - a.votes || a.note.created_at.localeCompare(b.note.created_at))
      return { question, answers, mine: answers.find((a) => a.note.author_id === meId) ?? null }
    })
}

/**
 * Whether this person sees what classmates answered. Answering first, before reading anyone else's, is what makes
 * the exercise work, so answers stay folded away until you have given your own. The person who asked and the host
 * always see them. This is about how the page behaves, not a secret: room members can read every note.
 */
export function canSeeAnswers(thread: Thread, meId: string | null, isHost: boolean): boolean {
  return isHost || thread.question.author_id === meId || thread.mine !== null
}

/** Classmates' answers (not yours) that this person can comment on. */
export const reviewable = (answer: AnswerView, meId: string | null) => answer.note.author_id !== meId
