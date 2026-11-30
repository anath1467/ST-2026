import type { GenerateOptions } from '../../shared/types'
import { generate } from './api'
import type { Generation, StudySet } from './repo/types'
import { MODES } from '../modes/registry'
import { useApp } from '../store/app'

/** A fusion is an ordinary set whose notes hold each source set under a marker line like this. */
const MARKER = /^=== Topic: (.+) ===$/gm
const BUDGET = 58_000
export const MIN_FUSE = 2
export const MAX_FUSE = 4

const marker = (title: string) => `=== Topic: ${title.replace(/\s+/g, ' ').trim()} ===`

/** The topic titles inside a fused set's notes. Empty for a normal set. */
export function topicsOf(notes: string): string[] {
  return [...notes.matchAll(MARKER)].map((m) => m[1])
}

export const isFusionSet = (set: Pick<StudySet, 'notes'>): boolean => topicsOf(set.notes).length >= MIN_FUSE

/** Joins the notes of several sets, giving each an equal share so one long set cannot crowd out the rest. */
export function fuseNotes(sets: Pick<StudySet, 'title' | 'notes'>[]): string {
  const share = Math.floor(BUDGET / sets.length)
  return sets.map((s) => `${marker(s.title)}\n${s.notes.trim().slice(0, share)}`).join('\n\n')
}

export function fusionTitle(sets: Pick<StudySet, 'title'>[]): string {
  return `Fusion: ${sets.map((s) => s.title).join(' + ')}`.slice(0, 120)
}

/** Groups sets by subject, ignoring case. Sets that are fusions already, or have no subject, are left out. */
export function bySubject(sets: StudySet[]): { subject: string; sets: StudySet[] }[] {
  const groups = new Map<string, { subject: string; sets: StudySet[] }>()
  for (const s of sets) {
    const subject = s.subject?.trim()
    if (!subject || isFusionSet(s)) continue
    const group = groups.get(subject.toLowerCase())
    if (group) group.sets.push(s)
    else groups.set(subject.toLowerCase(), { subject, sets: [s] })
  }
  return [...groups.values()].sort((a, b) => b.sets.length - a.sets.length || a.subject.localeCompare(b.subject))
}

/** Cooks fusion questions from several sets of one subject, then saves them as a new set. */
export async function cookFusion(parts: StudySet[], options: GenerateOptions | undefined, signal?: AbortSignal): Promise<{ set: StudySet; generation: Generation<'fusion'> }> {
  if (parts.length < MIN_FUSE || parts.length > MAX_FUSE) throw new Error(`Pick between ${MIN_FUSE} and ${MAX_FUSE} sets to fuse.`)
  const subjects = new Set(parts.map((p) => p.subject?.trim().toLowerCase()))
  if (subjects.size !== 1 || subjects.has(undefined)) throw new Error('Fusion only works on sets that share the same subject.')
  const opts = { ...MODES.fusion.defaults, ...options }
  const notes = fuseNotes(parts)
  const result = await generate({ mode: 'fusion', notes, options: opts }, signal)
  const repo = useApp.getState().repo
  const set = await repo.createSet({ title: fusionTitle(parts), notes, subject: parts[0].subject ?? undefined })
  const generation = await repo.saveGeneration(set.id, 'fusion', opts, result.content)
  return { set, generation }
}
