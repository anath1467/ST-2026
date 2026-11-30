// The last quick look at everything Noodle writes. Games, summaries, explanations, slide notes and the rest are checked on the free hosted
// Qwen before they are sent back: only the lines that look wrong (a box where a symbol belongs, a LaTeX command outside dollar signs, a
// formula with no dollar signs) are sent, so an answer with nothing wrong costs no extra request and no extra time. The model reads each
// line and decides what it was meant to be; a mended line is taken only if it is still the same line.
import { balanceBraces, hasStrayMaths, keepsLine } from '../shared/markup.js'

/** Characters that never belong in text a student reads: control characters, a replacement character, a box, and private-use symbols. */
// eslint-disable-next-line no-control-regex
const ODD_SYMBOLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f■-▢�-]/

/** Fields that hold something other than words, which are never proofread. */
const NOT_WORDS = new Set(['id', 'kind', 'type', 'style', 'color', 'url', 'src', 'image', 'provider', 'mode'])

/** Lines per request, requests at once, and the most lines one answer sends, so a bad answer cannot make this run long. */
export const POLISH_BATCH = 12
export const POLISH_REQUESTS = 2
const LONGEST_LINE = 600

export function needsPolish(text: string): boolean {
  return ODD_SYMBOLS.test(text) || hasStrayMaths(text)
}

interface Slot {
  readonly text: string
  put: (value: string) => void
}

/** Every line of words in the answer that looks wrong, found anywhere in it, with a way to put a mended one back. */
function slots(value: unknown, out: Slot[] = [], depth = 0): Slot[] {
  if (depth > 8 || !value || typeof value !== 'object') return out
  const holder = value as Record<string, unknown>
  for (const key of Object.keys(holder)) {
    const item = holder[key]
    if (typeof item === 'string') {
      if (!NOT_WORDS.has(key) && item.length >= 2 && item.length <= LONGEST_LINE && needsPolish(item)) out.push({ get text() { return holder[key] as string }, put: (v) => (holder[key] = v) })
    } else slots(item, out, depth + 1)
  }
  return out
}

/** Is the mended line one that can be used: the same line, with its dollar signs and braces closed? */
function usable(before: string, after: string): boolean {
  return keepsLine(before, after) && (after.match(/\$/g) ?? []).length % 2 === 0 && balanceBraces(after) === after
}

/**
 * Proofreads the text in `value`, changing it in place, and says how many lines were mended. `ask` sends some lines to the model and gets
 * them back in the same order. A request that fails leaves its lines as they were; this never throws.
 */
export async function polishValue(value: unknown, ask: (texts: string[]) => Promise<string[]>): Promise<number> {
  const flagged = slots(value).slice(0, POLISH_BATCH * POLISH_REQUESTS)
  if (!flagged.length) return 0
  const groups: Slot[][] = []
  for (let at = 0; at < flagged.length; at += POLISH_BATCH) groups.push(flagged.slice(at, at + POLISH_BATCH))
  let fixed = 0
  await Promise.all(
    groups.map(async (group) => {
      try {
        const reply = await ask(group.map((s) => s.text))
        group.forEach((slot, k) => {
          const mended = reply[k]?.trim()
          if (mended && mended !== slot.text && usable(slot.text, mended)) {
            slot.put(mended)
            fixed++
          }
        })
      } catch {
        // The answer is already good enough to use; the check is a nicety.
      }
    }),
  )
  return fixed
}
