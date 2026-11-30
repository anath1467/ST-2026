// Turns cooked study material into a file Anki can import (File > Import). Anki's text import is a plain,
// tab-separated file with a few "#" header lines, so there is nothing to install and no database to build.
// Cards use the built-in "Basic" note type: field 1 is the front, field 2 the back, column 3 the tags.
import type { Content, FillSegment, ModeId } from '../../shared/types'

export interface AnkiCard {
  front: string
  back: string
  /** Anki tags cannot contain spaces. */
  tags: string[]
}

/** The modes that can become Anki cards. */
export const ANKI_MODES = ['flashcards', 'layered', 'match', 'quiz', 'fillblanks'] as const satisfies readonly ModeId[]
export type AnkiMode = (typeof ANKI_MODES)[number]

const MODE_TAG: Record<AnkiMode, string> = {
  flashcards: 'flashcards',
  layered: 'layered_cards',
  match: 'match',
  quiz: 'quiz',
  fillblanks: 'fill_blanks',
}

/** Escapes text for a field that Anki will read as HTML (the file says #html:true). */
export function ankiHtml(text: string): string {
  return escapeHtml(text.trim())
}

/** Like ankiHtml but keeps leading and trailing spaces, for the pieces of a sentence that are joined back together. */
function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>')
}

/** A tag Anki accepts: no spaces or commas. */
export function ankiTag(text: string): string {
  return text.trim().replace(/[\s,:;"'<>]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40)
}

function blanked(segments: FillSegment[]): { front: string; back: string } {
  let front = ''
  let back = ''
  for (const s of segments) {
    if (s.kind === 'text') {
      front += escapeHtml(s.text)
      back += escapeHtml(s.text)
    } else {
      front += '<b>[...]</b>'
      back += `<b>${escapeHtml(s.answer.trim())}</b>`
    }
  }
  return { front, back }
}

const LETTERS = 'ABCDEFGHIJ'

/** Every card a set's cooked activities can give, in a stable order. `generations` maps mode to its content. */
export function ankiCards(setTitle: string, generations: Partial<{ [M in AnkiMode]: Content<M> }>): AnkiCard[] {
  const base = ['noodle', ankiTag(setTitle)].filter(Boolean)
  const tags = (mode: AnkiMode) => [...base, MODE_TAG[mode]]
  const out: AnkiCard[] = []

  for (const c of generations.flashcards?.cards ?? []) {
    if (!c.front?.trim() || !c.back?.trim()) continue
    const trick = c.mnemonic?.trim() ? `<br><br><i>Memory trick: ${ankiHtml(c.mnemonic)}</i>` : ''
    out.push({ front: ankiHtml(c.front), back: ankiHtml(c.back) + trick, tags: tags('flashcards') })
  }

  for (const c of generations.layered?.cards ?? []) {
    if (!c.term?.trim() || !c.definition?.trim()) continue
    const trick = c.mnemonic?.trim() ? `<br><br><i>Memory trick: ${ankiHtml(c.mnemonic)}</i>` : ''
    out.push({ front: ankiHtml(c.term), back: ankiHtml(c.definition) + trick, tags: tags('layered') })
  }

  for (const p of generations.match?.pairs ?? []) {
    if (!p.term?.trim() || !p.def?.trim()) continue
    out.push({ front: ankiHtml(p.term), back: ankiHtml(p.def), tags: tags('match') })
  }

  for (const q of generations.quiz?.questions ?? []) {
    const answer = q.options?.[q.answerIndex]
    if (!q.question?.trim() || !answer) continue
    const options = q.options.map((o, i) => `${LETTERS[i] ?? i + 1}. ${ankiHtml(o)}`).join('<br>')
    const why = q.explanation?.trim() ? `<br><br>${ankiHtml(q.explanation)}` : ''
    out.push({
      front: `${ankiHtml(q.question)}<br><br>${options}`,
      back: `<b>${LETTERS[q.answerIndex] ?? q.answerIndex + 1}. ${ankiHtml(answer)}</b>${why}`,
      tags: tags('quiz'),
    })
  }

  for (const paragraph of generations.fillblanks?.paragraphs ?? []) {
    if (!paragraph.some((s) => s.kind === 'blank')) continue
    const { front, back } = blanked(paragraph)
    out.push({ front, back, tags: tags('fillblanks') })
  }

  return out
}

/** How many cards each mode would add, for showing before the export. */
export function ankiCounts(setTitle: string, generations: Partial<{ [M in AnkiMode]: Content<M> }>): Partial<Record<AnkiMode, number>> {
  const out: Partial<Record<AnkiMode, number>> = {}
  for (const mode of ANKI_MODES) {
    const n = ankiCards(setTitle, { [mode]: generations[mode] } as typeof generations).length
    if (n) out[mode] = n
  }
  return out
}

/** A double-quoted field, which is how Anki's importer takes tabs, quotes and line breaks inside a value. */
function field(value: string): string {
  return `"${value.replace(/"/g, '""')}"`
}

/**
 * The text of an Anki import file. The "#" lines tell Anki the separator, that fields are HTML, which deck and
 * note type to use, and that column 3 holds tags, so File > Import is one click.
 */
export function ankiText(deck: string, cards: AnkiCard[]): string {
  const header = [
    '#separator:tab',
    '#html:true',
    '#notetype:Basic',
    `#deck:${deck.replace(/[\r\n\t]+/g, ' ').trim() || 'Noodle'}`,
    '#tags column:3',
  ]
  const rows = cards.map((c) => [field(c.front), field(c.back), field(c.tags.join(' '))].join('\t'))
  return [...header, ...rows].join('\n') + '\n'
}
