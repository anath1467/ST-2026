import type { GenerateOptions, ModeId } from '../../shared/types'
import { MODES } from '../modes/registry'
import { useApp } from '../store/app'
import { generate } from './api'
import type { Generation, StudySet } from './repo/types'

/** Generate an activity for an existing set and save it. */
export async function cookForSet<M extends ModeId>(set: StudySet, mode: M, options: GenerateOptions | undefined, signal?: AbortSignal): Promise<Generation<M>> {
  const opts = { ...MODES[mode].defaults, ...options }
  const result = await generate({ mode, notes: set.notes, instructions: set.instructions ?? undefined, options: opts }, signal)
  return useApp.getState().repo.saveGeneration(set.id, mode, opts, result.content)
}

/** Generate the first activity from fresh notes, then create the set using the AI's title. */
export async function cookNewSet<M extends ModeId>(notes: string, instructions: string, mode: M, options: GenerateOptions, signal?: AbortSignal, subject?: string) {
  const opts = { ...MODES[mode].defaults, ...options }
  const result = await generate({ mode, notes, instructions: instructions || undefined, options: opts }, signal)
  const repo = useApp.getState().repo
  const set = await repo.createSet({ title: result.title, notes: notes.slice(0, 60_000), instructions: instructions || undefined, subject })
  const generation = await repo.saveGeneration(set.id, mode, opts, result.content)
  return { set, generation }
}
