// Finds where in the student's own material an item (a card, a question, a summary point) is covered:
// the slide, the textbook page and the stretch of lecture. It runs in the browser on text the student
// already gave Noodle, so nothing is sent anywhere and a page number is never invented.
import { adminPages } from './adminSlides'
import { best, buildIndex, CHUNK_STEP, CHUNK_WORDS, chunkTranscript, clock, excerpt, terms, type Index } from './relevance'

export interface SourceRef {
  kind: 'slide' | 'textbook' | 'lecture'
  /** Short and printable, like "Textbook p. 42". */
  label: string
  /** The passage that matched, so the student can check the reference. */
  excerpt: string
}

export interface SourceMaterial {
  /** Text of each slide. Only passed when the set came from a slide file. */
  slides?: string[]
  /** 1-based pages to search. Missing or empty means the whole book. */
  textbook?: { pages: string[]; range?: number[] }
  transcript?: { text: string; cues?: [number, number][] }
}

export const hasSources = (m: SourceMaterial | null | undefined): boolean => !!m && (!!m.slides?.length || !!m.textbook?.pages.length || !!m.transcript?.text)

/** At most this many references of each kind are shown for an item. */
const PER_KIND = { slide: 2, textbook: 2, lecture: 1 }
/** A reference has to score at least this share of the best one of its kind, so a weak second match is dropped. */
const KEEP = 0.5

function strong(index: Index, query: string, k: number) {
  const found = best(index, query, k, 2)
  if (!found.length) return found
  return found.filter((m) => m.score >= found[0].score * KEEP)
}

/** Builds the lookup once, then answers it for each item as it is shown. */
export function referenceFinder(material: SourceMaterial): (text: string) => SourceRef[] {
  const slides = material.slides ?? []
  // Housekeeping slides (agenda, deadlines) mention subject words too, but are never where something is taught.
  const skip = adminPages(slides)
  const slideIndex = slides.some((s) => s.trim()) ? buildIndex(slides.map((s, i) => (skip.has(i) ? '' : s))) : null

  const book = material.textbook?.pages ?? []
  const numbers = material.textbook?.range?.length ? material.textbook.range.filter((p) => p >= 1 && p <= book.length) : book.map((_, i) => i + 1)
  const bookIndex = numbers.length ? buildIndex(numbers.map((p) => book[p - 1])) : null

  const talk = material.transcript?.text ? chunkTranscript(material.transcript.text) : []
  const talkIndex = talk.length ? buildIndex(talk) : null
  const cues = material.transcript?.cues
  const talkWords = material.transcript?.text ? material.transcript.text.split(/\s+/).filter(Boolean) : []

  /** The caption inside a chunk that says the most about the item, so a time points at the moment, not the minute. */
  function momentIn(chunk: number, text: string): { seconds: number; passage: string } | null {
    if (!cues?.length) return null
    const from = chunk * CHUNK_STEP
    const wanted = new Set(terms(text))
    let pick = -1
    let most = 0
    for (let j = 0; j < cues.length; j++) {
      if (cues[j][0] < from) continue
      if (cues[j][0] >= from + CHUNK_WORDS) break
      const said = talkWords.slice(cues[j][0], cues[j + 1]?.[0] ?? talkWords.length)
      const shared = new Set(terms(said.join(' ')).filter((t) => wanted.has(t))).size
      if (shared > most) {
        most = shared
        pick = j
      }
    }
    if (pick < 0) return null
    // A little either side, so the caption is read in context.
    const start = Math.max(0, cues[pick][0] - 8)
    return { seconds: cues[pick][1], passage: talkWords.slice(start, start + 55).join(' ') }
  }

  return (text) => {
    const refs: SourceRef[] = []
    if (slideIndex) {
      for (const m of strong(slideIndex, text, PER_KIND.slide).sort((a, b) => a.at - b.at)) {
        refs.push({ kind: 'slide', label: `Slide ${m.at + 1}`, excerpt: excerpt(slides[m.at], text, 320) })
      }
    }
    if (bookIndex) {
      for (const m of strong(bookIndex, text, PER_KIND.textbook).sort((a, b) => a.at - b.at)) {
        refs.push({ kind: 'textbook', label: `Textbook p. ${numbers[m.at]}`, excerpt: excerpt(book[numbers[m.at] - 1], text, 420) })
      }
    }
    if (talkIndex) {
      const [m] = strong(talkIndex, text, PER_KIND.lecture)
      if (m) {
        const moment = momentIn(m.at, text)
        if (moment) refs.push({ kind: 'lecture', label: `Lecture ${clock(moment.seconds)}`, excerpt: `... ${moment.passage} ...` })
        else refs.push({ kind: 'lecture', label: `Lecture, ${Math.round((m.at / Math.max(1, talk.length)) * 100)}% in`, excerpt: excerpt(talk[m.at], text, 420) })
      }
    }
    return refs
  }
}
