import type { StudySet } from './repo/types'

export interface SubjectGroup {
  /** Lower-cased subject, or an empty string for sets that have none. Stable, so it can be remembered. */
  key: string
  /** The subject as first written, or null for sets that have none. */
  name: string | null
  sets: StudySet[]
}

/**
 * Sets grouped by subject, ignoring case, like the courses on a learning platform. Groups are ordered by their
 * most recently changed set (the list comes newest first), and sets without a subject come last. Fusions
 * carry the subject of the sets they were fused from, so they sit with them.
 */
export function groupBySubject(sets: StudySet[]): SubjectGroup[] {
  const groups = new Map<string, SubjectGroup>()
  for (const s of sets) {
    const name = s.subject?.trim() || null
    const key = name ? name.toLowerCase() : ''
    const group = groups.get(key)
    if (group) group.sets.push(s)
    else groups.set(key, { key, name, sets: [s] })
  }
  const all = [...groups.values()]
  return [...all.filter((g) => g.name), ...all.filter((g) => !g.name)]
}
