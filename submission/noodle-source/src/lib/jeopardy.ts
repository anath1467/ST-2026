import { answersMatch } from './util'

const CLEAN = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '')

/** Drops the "What is the ...?" a player types, because the answer is the part after it. */
export function stripQuestion(text: string): string {
  return text
    .trim()
    .replace(/[?.!]+$/, '')
    .replace(/^(?:what|who|where|when|which)\s*(?:'s|is|are|was|were)?\s+/i, '')
    .replace(/^(?:a|an|the)\s+/i, '')
    .trim()
}

/**
 * Whether what the player typed is the response, or one of the other accepted wordings.
 * Forgiving on case, spacing, punctuation, "What is" and one typo. A longer answer that holds the response also counts.
 */
export function responseMatches(given: string, response: string, accepts: string[] = []): boolean {
  const answer = stripQuestion(given)
  if (!CLEAN(answer)) return false
  return [response, ...accepts].some((target) => {
    const expected = stripQuestion(target)
    if (answersMatch(answer, expected)) return true
    const g = CLEAN(answer)
    const e = CLEAN(expected)
    return e.length >= 5 && g.includes(e) && g.length <= e.length * 3
  })
}

/** XP for a tile: harder rows pay more, each help step costs, and the special tile pays double. */
export function clueXp(row: number, helpUsed: number, special: boolean): number {
  const base = 4 + row * 2
  const xp = Math.max(1, base - helpUsed * 2)
  return special ? xp * 2 : xp
}
