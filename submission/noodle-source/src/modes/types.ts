import type { Content, ModeId } from '../../shared/types'
import type { Generation, StudySet } from '../lib/repo/types'

export interface FinishResult {
  headline: string
  detail?: string
}

export interface ModeProps<M extends ModeId = ModeId> {
  content: Content<M>
  generation: Generation<M>
  set: StudySet
  /** Add XP to this session. Shown live, saved when the session ends. */
  earn(xp: number): void
  finish(result: FinishResult): void
  saveProgress(progress: Record<string, unknown>): void
}
