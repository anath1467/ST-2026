import type { TutorReply } from '../shared/types.js'
import { normalizeTutor } from './normalize.js'

export const quietWatch: TutorReply = { ok: true, read: '', progress: '', hint: '', solved: false, offTrack: false }
export interface WatchAssessment {
  reply: TutorReply
  line: string
  category: string
}

/** Automatic warnings require explicit evidence; omitted/coerced fields never count as certainty. */
export function assessWatch(data: unknown): WatchAssessment {
  const d = data && typeof data === 'object' ? data as Record<string, unknown> : {}
  const e = d.evidence && typeof d.evidence === 'object' ? d.evidence as Record<string, unknown> : {}
  const text = (v: unknown) => typeof v === 'string' ? v.trim() : ''
  const line = text(e.line)
  const category = text(e.category)
  const accepted = d.ok === true && d.offTrack === true && d.solved !== true &&
    e.readable === true && e.complete === true && e.alternativeChecked === true &&
    e.certainty === 'certain' && ['invalid_method', 'invalid_inference', 'conceptual_error'].includes(category) &&
    line.length > 0 && line.length <= 400 && text(e.reason).length > 0 && text(d.hint).length > 0
  return { reply: accepted ? normalizeTutor(data, 'watch') : { ...quietWatch }, line, category }
}

/** Two independent reads must identify the same visible line and kind of substantive error. */
export function confirmedWatch(first: WatchAssessment, second: WatchAssessment): TutorReply {
  const key = (line: string) => line.replace(/[\s$]/g, '')
  return first.reply.offTrack && second.reply.offTrack && first.category === second.category && key(first.line) === key(second.line)
    ? second.reply : { ...quietWatch }
}
