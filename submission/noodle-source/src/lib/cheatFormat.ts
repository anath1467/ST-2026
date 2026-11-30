// The last proofread of a finished cheat sheet: the lines whose symbols or LaTeX look wrong are sent to the AI, which reads each one and
// decides what it was meant to be, and a mended line is taken only if it is still the same words and KaTeX can typeset it. What counts
// as "looks wrong" is only a first look (see latexCheck.ts); the AI makes the call, and a line it finds right comes back unchanged.
import { keepsLine } from '../../shared/markup'
import type { CheatSection } from '../../shared/types'
import { latexState, needsLatexFix } from './latexCheck'

/**
 * Characters that never belong on a printed sheet: control characters, a replacement character, a box, and the private-use range where a
 * symbol font's glyphs land when slides are read. Seeing one means a symbol was lost on the way, and the AI can tell from the words around
 * it what it was.
 */
// eslint-disable-next-line no-control-regex
const ODD_SYMBOLS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f■-▢�-]/

/** Is this line worth sending to be proofread? */
export function needsFormatCheck(text: string): boolean {
  return ODD_SYMBOLS.test(text) || needsLatexFix(text)
}

/** Lines per request (the server takes the same), and how many lines one sheet sends at most, so a bad sheet cannot run on for ever. */
export const FORMAT_BATCH = 12
export const FORMAT_MAX_LINES = 240
/** Requests in flight together. */
const PARALLEL = 3

/** Every piece of text on the sheet, with a way to put a mended one back. */
interface Slot {
  readonly text: string
  put: (value: string) => void
}

function slots(sections: CheatSection[]): Slot[] {
  const out: Slot[] = []
  const add = (holder: Record<string, unknown> | unknown[], key: string | number) => {
    const cell = holder as Record<string | number, unknown>
    if (typeof cell[key] === 'string' && cell[key]) out.push({ get text() { return cell[key] as string }, put: (v) => (cell[key] = v) })
  }
  for (const section of sections) {
    add(section as unknown as Record<string, unknown>, 'title')
    for (const item of section.items) {
      const it = item as unknown as Record<string, unknown>
      add(it, 'label')
      add(it, 'text')
      add(it, 'comment')
      for (const line of item.lines ?? []) {
        add(line as unknown as Record<string, unknown>, 'text')
        add(line as unknown as Record<string, unknown>, 'comment')
      }
      item.header?.forEach((_, i) => add(item.header!, i))
      item.rows?.forEach((row) => row.forEach((_, i) => add(row, i)))
    }
  }
  return out
}

export { keepsLine }

export interface FormatCheck {
  sections: CheatSection[]
  /** Lines the AI mended. */
  fixed: number
  /** Lines that still look wrong: the AI left them, or its answer was refused, or they could not be sent. */
  left: number
  /** How many requests were sent, and how many of them failed. */
  requests: number
  failed: number
}

/**
 * Proofreads the sheet. `ask` sends some lines to the AI and returns them mended, in the same order; one that throws leaves its lines as
 * they were (an abort is the exception and is rethrown). The sheet passed in is not changed.
 */
export async function proofreadSheet(
  sections: CheatSection[],
  ask: (texts: string[]) => Promise<string[]>,
  onProgress?: (done: number, total: number) => void,
): Promise<FormatCheck> {
  const copy = structuredClone(sections)
  const all = slots(copy)
  const flagged = all.filter((s) => needsFormatCheck(s.text))
  const send = flagged.slice(0, FORMAT_MAX_LINES)
  const groups: Slot[][] = []
  for (let at = 0; at < send.length; at += FORMAT_BATCH) groups.push(send.slice(at, at + FORMAT_BATCH))

  let fixed = 0
  let failed = 0
  let done = 0
  onProgress?.(0, groups.length)
  const work = async (group: Slot[]) => {
    try {
      const reply = await ask(group.map((s) => s.text))
      group.forEach((slot, k) => {
        const mended = reply[k]?.trim()
        if (mended && mended !== slot.text && keepsLine(slot.text, mended) && !latexState(mended).broken) {
          slot.put(mended)
          fixed++
        }
      })
    } catch (err) {
      if ((err as Error).name === 'AbortError') throw err
      failed++
    }
    onProgress?.(++done, groups.length)
  }
  for (let at = 0; at < groups.length; at += PARALLEL) await Promise.all(groups.slice(at, at + PARALLEL).map(work))

  return { sections: copy, fixed, left: all.filter((s) => needsFormatCheck(s.text)).length, requests: groups.length, failed }
}
