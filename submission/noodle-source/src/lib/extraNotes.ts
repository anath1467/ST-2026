import { stripUnsafe } from '../../shared/sanitize'

export const NOTES_LIMIT = 60_000
export function appendNotes(existing: string, extra: string): string {
  const cleaned = stripUnsafe(extra).trim()
  if (!cleaned) throw new Error('Add some text or a readable file first.')
  const combined = [existing.trimEnd(), cleaned].filter(Boolean).join('\n\n')
  if (combined.length > NOTES_LIMIT) throw new Error(`This set can hold ${NOTES_LIMIT.toLocaleString()} characters. Add a shorter extract or make another set.`)
  return combined
}
