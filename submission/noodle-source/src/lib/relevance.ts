// Picks which textbook pages and which bit of the lecture transcript go with each slide, in the
// browser, so only a few short excerpts per slide are sent to the AI instead of a whole book.

const STOP = new Set(
  'the and for are but not you all any can had her was one our out has his how its may new now old see two way who did get let put say she too use that this with from have they been were what when will your than then them these those into over such only also each which their there about would could should because while where other more most some very just like'.split(
    ' ',
  ),
)

export function terms(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((t) => !STOP.has(t))
}

export interface Index {
  docs: Map<string, number>[]
  lengths: number[]
  idf: Map<string, number>
}

export function buildIndex(texts: string[]): Index {
  const docs = texts.map((t) => {
    const tf = new Map<string, number>()
    for (const w of terms(t)) tf.set(w, (tf.get(w) ?? 0) + 1)
    return tf
  })
  const df = new Map<string, number>()
  for (const d of docs) for (const w of d.keys()) df.set(w, (df.get(w) ?? 0) + 1)
  const idf = new Map<string, number>()
  for (const [w, n] of df) idf.set(w, Math.log(1 + docs.length / n))
  return { docs, lengths: docs.map((d) => Math.sqrt([...d.values()].reduce((a, b) => a + b, 0)) || 1), idf }
}

/** The best matches for a query, best first. A match must share at least `minShared` distinct keywords. */
export function best(index: Index, query: string, k: number, minShared = 2): { at: number; score: number }[] {
  const q = [...new Set(terms(query))]
  if (!q.length) return []
  return index.docs
    .map((d, at) => {
      let score = 0
      let shared = 0
      for (const w of q) {
        const tf = d.get(w)
        if (!tf) continue
        shared++
        score += (1 + Math.log(tf)) * (index.idf.get(w) ?? 0)
      }
      return { at, score: score / index.lengths[at], shared }
    })
    .filter((m) => m.shared >= Math.min(minShared, q.length))
    .sort((a, b) => b.score - a.score)
    .slice(0, k)
}

/** The stretch of about `max` characters with the most query words in it. For text with no sentence breaks. */
function densestWindow(flat: string, q: Set<string>, max: number): string {
  const words = flat.split(' ')
  const size = Math.max(8, Math.round(max / (flat.length / words.length)))
  if (words.length <= size) return flat
  const hit = words.map((w) => (terms(w).some((t) => q.has(t)) ? 1 : 0))
  let sum = hit.slice(0, size).reduce((a: number, b: number) => a + b, 0)
  let bestAt = 0
  let bestSum = sum
  for (let i = 1; i + size <= words.length; i++) {
    sum += hit[i + size - 1] - hit[i - 1]
    if (sum > bestSum) {
      bestSum = sum
      bestAt = i
    }
  }
  return `${bestAt > 0 ? '... ' : ''}${words.slice(bestAt, bestAt + size).join(' ')}${bestAt + size < words.length ? ' ...' : ''}`
}

/** Cut a long page down to the sentences that talk about the slide, in their original order. */
export function excerpt(text: string, query: string, max = 600): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (flat.length <= max) return flat
  const q = new Set(terms(query))
  const sentences = flat.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [flat]
  // Captions and run-on text have no sentences to choose between, so look for the densest stretch instead.
  if (sentences.length <= 2) return densestWindow(flat, q, max)
  const scored = sentences.map((s, i) => ({ s: s.trim(), i, n: terms(s).filter((w) => q.has(w)).length }))
  const picked: typeof scored = []
  let size = 0
  for (const x of [...scored].sort((a, b) => b.n - a.n || a.i - b.i)) {
    if (size + x.s.length > max) continue
    picked.push(x)
    size += x.s.length + 1
  }
  return picked.sort((a, b) => a.i - b.i).map((x) => x.s).join(' ') || flat.slice(0, max)
}

/** Strip subtitle file scaffolding (WEBVTT, cue numbers, timestamps) and speaker tags. */
export function cleanTranscript(raw: string): string {
  return raw
    .replace(/^WEBVTT.*$/gim, '')
    .replace(/^\s*\d+\s*$/gm, '')
    .replace(/^\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?\s*-->.*$/gm, '')
    .replace(/\[(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?\]/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** A transcript read from a file: its text, and when each stretch was said if the file carried timestamps. */
export interface ParsedTranscript {
  text: string
  /** [word index, seconds] at the start of each caption, in order. Missing for plain text. */
  cues?: [number, number][]
}

const CUE_TIME = /^\s*((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\s*-->/

function toSeconds(stamp: string): number {
  return stamp
    .replace(',', '.')
    .split(':')
    .map(Number)
    .reduce((total, part) => total * 60 + part, 0)
}

/** Like {@link cleanTranscript}, but for .vtt and .srt files it also remembers when each caption starts. */
export function parseTranscript(raw: string): ParsedTranscript {
  const cues: [number, number][] = []
  const pieces: string[] = []
  let words = 0
  for (const block of raw.split(/\r?\n\s*\r?\n/)) {
    const lines = block.split(/\r?\n/)
    const at = lines.findIndex((l) => CUE_TIME.test(l))
    if (at < 0) continue
    const text = cleanTranscript(lines.slice(at + 1).join(' '))
    if (!text) continue
    cues.push([words, toSeconds(lines[at].match(CUE_TIME)![1])])
    pieces.push(text)
    words += text.split(/\s+/).length
  }
  // A few stray arrows do not make a subtitle file.
  if (cues.length < 3) return { text: cleanTranscript(raw) }
  return { text: pieces.join(' '), cues }
}

/** 83 seconds as 1:23, 3725 as 1:02:05. */
export function clock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`
}

export const CHUNK_WORDS = 130
/** How many words each transcript chunk moves on from the one before it. */
export const CHUNK_STEP = Math.round(CHUNK_WORDS * 0.7)

/** Overlapping chunks of about `words` words, so a thought split across a boundary still matches. */
export function chunkTranscript(text: string, words = CHUNK_WORDS): string[] {
  const all = text.split(/\s+/).filter(Boolean)
  const step = Math.round(words * 0.7)
  const chunks: string[] = []
  for (let i = 0; i < all.length; i += step) {
    chunks.push(all.slice(i, i + words).join(' '))
    if (i + words >= all.length) break
  }
  return chunks
}

export interface SlideSources {
  textbook: { page: number; text: string }[]
  transcript?: string
}

export interface Sources {
  textbookPages?: string[]
  /** 1-based textbook pages to search. Empty or missing means the whole book. */
  textbookRange?: number[]
  transcript?: string
}

/**
 * Turns "42-67, 80" into the page numbers it names. Blank means the whole book, which comes back as
 * an empty list. Numbers are the file's own page numbers, counting from 1.
 */
export function parsePageRange(input: string, total: number): { pages: number[] } | { error: string } {
  const text = input.trim()
  if (!text) return { pages: [] }
  const pages = new Set<number>()
  for (const part of text.split(/[,;]+/)) {
    const token = part.trim()
    if (!token) continue
    const match = token.match(/^(\d+)(?:\s*(?:-|–|—|to)\s*(\d+))?$/i)
    if (!match) return { error: `"${token}" is not a page or a range. Try something like 42-67, 80.` }
    const from = Number(match[1])
    const to = match[2] ? Number(match[2]) : from
    if (from < 1 || to < from) return { error: `"${token}" is not a valid page range.` }
    if (to > total) return { error: `The textbook file only has ${total} pages.` }
    for (let p = from; p <= to; p++) pages.add(p)
  }
  return { pages: [...pages].sort((a, b) => a - b) }
}

/** Builds a lookup from slide text to the textbook pages and lecture passage that go with it. */
export function sourceFinder(sources: Sources): (slideText: string) => SlideSources {
  const all = sources.textbookPages ?? []
  const numbers = sources.textbookRange?.length
    ? sources.textbookRange.filter((p) => p >= 1 && p <= all.length)
    : all.map((_, i) => i + 1)
  const book = numbers.length ? buildIndex(numbers.map((p) => all[p - 1])) : null
  const talk = sources.transcript ? chunkTranscript(cleanTranscript(sources.transcript)) : []
  const talkIndex = talk.length ? buildIndex(talk) : null
  return (slideText) => ({
    textbook: book
      ? best(book, slideText, 2).map((m) => ({ page: numbers[m.at], text: excerpt(all[numbers[m.at] - 1], slideText, 650) }))
      : [],
    transcript: talkIndex ? best(talkIndex, slideText, 1, 2).map((m) => excerpt(talk[m.at], slideText, 800))[0] : undefined,
  })
}
