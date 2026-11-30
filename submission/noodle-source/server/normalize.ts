// Models drift from the requested schema. These functions coerce what we get back into the
// exact shapes the UI expects, drop unusable items, and fail loudly only when nothing is left.
import type {
  CheatItem,
  CheatLine,
  CheatSection,
  ExamAnswer,
  ExamPaper,
  ExamPart,
  ExamPlan,
  ExamPlanQuestion,
  ExamPlanSection,
  ExamQuestion,
  ClaimSentence,
  ContentByMode,
  FillSegment,
  Flashcard,
  FusionQuestion,
  JeopardyCategory,
  JeopardyClue,
  LayeredCard,
  MatchPair,
  Metaphor,
  MindNode,
  ModeId,
  PodcastLine,
  QuizQuestion,
  SlideNotes,
  TeachReply,
  TutorReply,
} from '../shared/types.js'
import { EXAM_LIMITS } from '../shared/exam.js'
import { repairMarkup, stripControls } from '../shared/markup.js'
import { ProviderError } from './provider.js'

type Json = Record<string, unknown>

const str = (v: unknown, max = 600): string =>
  stripControls(typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
    .replace(/[–—]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)

const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const obj = (v: unknown): Json => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {})

/** Find the first array in the reply, whatever key the model chose to put it under. */
function listFrom(data: Json, ...keys: string[]): unknown[] {
  for (const key of keys) if (Array.isArray(data[key])) return data[key] as unknown[]
  const firstArray = Object.values(data).find(Array.isArray)
  return (firstArray as unknown[]) ?? []
}

function requireItems<T>(items: T[], what: string): T[] {
  if (!items.length) throw new ProviderError(`The AI did not return any usable ${what}. Try again or add more detail to your notes.`)
  return items
}

function flashcards(data: Json): ContentByMode['flashcards'] {
  const cards = listFrom(data, 'cards', 'flashcards')
    .map(obj)
    .map<Flashcard>((c) => ({
      front: str(c.front ?? c.term ?? c.question, 160),
      back: str(c.back ?? c.definition ?? c.answer),
      hint: str(c.hint),
      mnemonic: str(c.mnemonic),
    }))
    .filter((c) => c.front && c.back)
  return { cards: requireItems(cards, 'flashcards') }
}

function layered(data: Json): ContentByMode['layered'] {
  const cards = listFrom(data, 'cards')
    .map(obj)
    .map<LayeredCard>((c) => ({
      term: str(c.term ?? c.front, 120),
      hint: str(c.hint),
      definition: str(c.definition ?? c.back),
      mnemonic: str(c.mnemonic),
    }))
    .filter((c) => c.term && c.definition)
  return { cards: requireItems(cards, 'cards') }
}

/** Turn "The [[mitochondria]] makes energy" into text and blank segments. */
export function parseBlanks(paragraph: string): FillSegment[] {
  const segments: FillSegment[] = []
  const pattern = /\[\[([^\]]+)\]\]/g
  let last = 0
  for (const match of paragraph.matchAll(pattern)) {
    const index = match.index ?? 0
    if (index > last) segments.push({ kind: 'text', text: paragraph.slice(last, index) })
    const answer = match[1].replace(/[.,;:!?]+$/, '').trim()
    if (answer) segments.push({ kind: 'blank', answer })
    last = index + match[0].length
  }
  if (last < paragraph.length) segments.push({ kind: 'text', text: paragraph.slice(last) })
  return segments
}

function fillblanks(data: Json): ContentByMode['fillblanks'] {
  const raw = listFrom(data, 'paragraphs', 'text')
  const paragraphs = (raw.length ? raw : [data.summary]).map((p) => parseBlanks(str(p, 3000))).filter((p) => p.length)
  const blanks = paragraphs.flat().filter((s) => s.kind === 'blank').length
  if (!blanks) throw new ProviderError('The AI did not mark any blanks. Try again.')
  return { paragraphs }
}

function pairs(data: Json): MatchPair[] {
  const seen = new Set<string>()
  return listFrom(data, 'pairs', 'keyTerms', 'terms')
    .map(obj)
    .map((p) => ({ term: str(p.term, 80), def: str(p.def ?? p.definition, 160) }))
    .filter((p) => {
      const key = p.term.toLowerCase()
      if (!p.term || !p.def || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

function questions(data: Json): QuizQuestion[] {
  return listFrom(data, 'questions', 'quiz')
    .map(obj)
    .map<QuizQuestion | null>((q) => {
      const options = arr(q.options).map((o) => str(o, 200)).filter(Boolean).slice(0, 5)
      let answerIndex = Number(q.answerIndex ?? q.answer_index ?? q.correct)
      if (!Number.isInteger(answerIndex) && typeof q.answer === 'string') answerIndex = options.indexOf(str(q.answer, 200))
      if (options.length < 2 || !Number.isInteger(answerIndex) || answerIndex < 0 || answerIndex >= options.length) return null
      return {
        question: str(q.question, 300),
        options,
        answerIndex,
        hint: str(q.hint),
        explanation: str(q.explanation),
      }
    })
    .filter((q): q is QuizQuestion => !!q && !!q.question)
}

function jeopardy(data: Json): ContentByMode['jeopardy'] {
  const categories = listFrom(data, 'categories', 'board')
    .map(obj)
    .map<JeopardyCategory>((c) => ({
      name: str(c.name ?? c.category ?? c.title, 40),
      clues: listFrom(c, 'clues', 'questions')
        .map(obj)
        .map<JeopardyClue>((k) => ({
          clue: str(k.clue ?? k.question ?? k.text, 300),
          response: str(k.response ?? k.answer, 80).replace(/^(?:what|who|where|when) (?:is|are|was|were) /i, '').replace(/\?$/, ''),
          accepts: arr(k.accepts).map((a) => str(a, 80)).filter(Boolean).slice(0, 4),
          hint: str(k.hint),
          analogy: str(k.analogy, 400),
          explanation: str(k.explanation),
        }))
        .filter((k) => k.clue && k.response)
        .slice(0, 3),
    }))
    .filter((c) => c.name && c.clues.length)
  return { categories: requireItems(categories, 'categories') }
}

function fusion(data: Json): ContentByMode['fusion'] {
  const list = listFrom(data, 'questions', 'quiz')
    .map(obj)
    .map<FusionQuestion | null>((q) => {
      const base = questions({ questions: [q] })[0]
      if (!base) return null
      return { ...base, analogy: str(q.analogy, 400), links: arr(q.links ?? q.topics).map((l) => str(l, 80)).filter(Boolean).slice(0, 4) }
    })
    .filter((q): q is FusionQuestion => !!q)
  const topics = [...new Set([...arr(data.topics).map((t) => str(t, 80)), ...list.flatMap((q) => q.links)].filter(Boolean))].slice(0, 6)
  return { topics, questions: requireItems(list, 'fusion questions') }
}

function errors(data: Json): ContentByMode['errors'] {
  let raw = listFrom(data, 'paragraphs', 'sentences')
  // Accept a flat sentence list as a single paragraph.
  if (raw.length && !Array.isArray(raw[0])) raw = [raw]
  const paragraphs = raw
    .map((p) =>
      arr(p)
        .map(obj)
        .map<ClaimSentence>((s) => ({
          text: str(s.text, 500),
          isError: s.isError === true || s.isError === 'true',
          correction: str(s.correction),
          explanation: str(s.explanation),
        }))
        .filter((s) => s.text),
    )
    .filter((p) => p.length)
  const errorCount = paragraphs.flat().filter((s) => s.isError).length
  if (!errorCount) throw new ProviderError('The AI forgot to hide any errors. Try again.')
  return { paragraphs }
}

function summary(data: Json): ContentByMode['summary'] {
  const sections = listFrom(data, 'sections')
    .map(obj)
    .map((s) => ({ heading: str(s.heading ?? s.title, 120), points: arr(s.points).map((p) => str(p)).filter(Boolean) }))
    .filter((s) => s.heading && s.points.length)
  return {
    overview: str(data.overview, 800),
    sections: requireItems(sections, 'summary sections'),
    keyTerms: Array.isArray(data.keyTerms) ? pairs({ keyTerms: data.keyTerms }) : [],
  }
}

function mindNode(v: unknown, depth: number): MindNode | null {
  const n = obj(v)
  const label = str(n.label ?? n.name ?? n.title, 60)
  if (!label) return null
  const children = depth >= 2 ? [] : arr(n.children).map((c) => mindNode(c, depth + 1)).filter((c): c is MindNode => !!c).slice(0, 6)
  const detail = str(n.detail, 160)
  return detail ? { label, detail, children } : { label, children }
}

function mindmap(data: Json): ContentByMode['mindmap'] {
  const root = mindNode(data.root ?? data, 0)
  if (!root || !root.children.length) throw new ProviderError('The AI did not return a usable mind map. Try again.')
  return { root }
}

function podcast(data: Json): ContentByMode['podcast'] {
  const hostsRaw = arr(data.hosts).map(obj)
  const host = (i: number, name: string, vibe: string) => ({
    name: str(hostsRaw[i]?.name, 24) || name,
    vibe: str(hostsRaw[i]?.vibe, 40) || vibe,
  })
  const hosts: [ReturnType<typeof host>, ReturnType<typeof host>] = [host(0, 'Miso', 'curious'), host(1, 'Shoyu', 'explainer')]
  // Models often prefix lines with "Miso:" even though the speaker is already given.
  const prefix = new RegExp(`^(?:${hosts.map((h) => h.name.replace(/[^\w ]/g, '')).join('|')}|host [ab])\\s*:\\s*`, 'i')
  const lines = listFrom(data, 'lines', 'script')
    .map(obj)
    .map<PodcastLine>((l, i) => ({
      speaker: Number(l.speaker) === 1 ? 1 : Number(l.speaker) === 0 ? 0 : ((i % 2) as 0 | 1),
      text: str(l.text ?? l.line, 400).replace(prefix, ''),
    }))
    .filter((l) => l.text)
  return { hosts, lines: requireItems(lines, 'podcast lines') }
}

export function normalizeContent(mode: ModeId, data: unknown): ContentByMode[ModeId] {
  const d = obj(data)
  switch (mode) {
    case 'flashcards':
      return flashcards(d)
    case 'layered':
      return layered(d)
    case 'fillblanks':
      return fillblanks(d)
    case 'match':
      return { pairs: requireItems(pairs(d), 'term pairs') }
    case 'quiz':
    case 'speed':
    case 'aim':
    case 'cram':
      return { questions: requireItems(questions(d), 'questions') }
    case 'errors':
      return errors(d)
    case 'summary':
      return summary(d)
    case 'mindmap':
      return mindmap(d)
    case 'podcast':
      return podcast(d)
    case 'jeopardy':
      return jeopardy(d)
    case 'fusion':
      return fusion(d)
  }
}

export function normalizeMetaphors(data: unknown): Metaphor[] {
  const list = listFrom(obj(data), 'metaphors', 'analogies')
    .map(obj)
    .map<Metaphor>((m) => ({
      interest: str(m.interest, 40),
      analogy: str(m.analogy, 700),
      mapping: arr(m.mapping)
        .map(obj)
        .map((x) => ({ part: str(x.part, 80), means: str(x.means, 160) }))
        .filter((x) => x.part && x.means),
    }))
    .filter((m) => m.analogy)
  return requireItems(list, 'analogies')
}

/** Noodly's next message, and how the explanation is doing. A reply with no message is useless, so it fails. */
export function normalizeTeach(data: unknown, wrapUp = false): TeachReply {
  const d = obj(data)
  const reply = str(d.reply ?? d.message ?? d.question, 500)
  if (!reply) throw new ProviderError('The AI did not return a usable reply. Try again.')
  const raw = Number(d.understanding ?? d.score)
  const understanding = Number.isFinite(raw) ? Math.max(0, Math.min(100, Math.round(raw))) : 0
  const list = (v: unknown, max: number) => arr(v).map((x) => str(x, 200)).filter(Boolean).slice(0, max)
  return {
    reply,
    understanding,
    done: wrapUp || d.done === true || d.done === 'true',
    strengths: list(d.strengths, 4),
    gaps: list(d.gaps, 4),
    mistakes: arr(d.mistakes)
      .map(obj)
      .map((m) => ({ said: str(m.said, 200), fix: str(m.fix, 240) }))
      .filter((m) => m.said && m.fix)
      .slice(0, 3),
  }
}

/** The maths tutor's reply. A hint is the one thing it cannot do without. */
export function normalizeTutor(data: unknown, mode: 'hint' | 'watch' | 'answer' = 'hint'): TutorReply {
  const d = obj(data)
  const ok = d.ok !== false && d.ok !== 'false'
  // Nothing is off track in a picture that could not be read.
  const offTrack = ok && mode !== 'answer' && (d.offTrack === true || d.offTrack === 'true')
  // A worked answer is longer than a hint.
  const hint = str(d.hint ?? d.reply ?? d.message, mode === 'answer' ? 1600 : 700)
  // A tutor that is only looking over the shoulder has nothing to say when the working is fine.
  if (!hint && !(mode === 'watch' && !offTrack)) throw new ProviderError('The tutor did not return a usable hint. Try again.')
  return {
    ok,
    read: str(d.read ?? d.question, 400),
    progress: str(d.progress, 240),
    hint,
    solved: ok && !offTrack && mode !== 'answer' && (d.solved === true || d.solved === 'true'),
    offTrack,
  }
}

export function normalizeTitle(data: unknown): string {
  return str(obj(data).title, 60) || 'Untitled set'
}

/** Notes for slides worth studying, and the slide numbers the AI judged are not study content. */
export function normalizeAnnotations(data: unknown, allowed: number[]): { slides: SlideNotes[]; skipped: number[] } {
  const ok = new Set(allowed)
  const all = listFrom(obj(data), 'slides', 'annotations').map(obj)
  const isSkip = (s: Record<string, unknown>) => s.skip === true || s.study === false
  const skipped = [...new Set(all.filter(isSkip).map((s) => Number(s.slide ?? s.index)))].filter((n) => ok.has(n))
  const slides = all
    .filter((s) => !isSkip(s))
    .map<SlideNotes>((s) => ({
      slide: Number(s.slide ?? s.index),
      gist: str(s.gist, 60),
      points: arr(s.points)
        .map((p) => (typeof p === 'string' ? { text: p, quote: '' } : obj(p)))
        .map((p) => {
          const source = str(p.source, 40)
          return { text: str(p.text ?? p.point, 220), quote: str(p.quote, 80), ...(source ? { source } : {}) }
        })
        .filter((p) => p.text)
        .slice(0, 6),
    }))
    .filter((s) => ok.has(s.slide) && s.points.length)
  // A batch that is all admin slides legitimately has no notes.
  if (!skipped.length) requireItems(slides, 'slide notes')
  return { slides, skipped }
}

// ---------------------------------------------------------------- cheat sheets

const PRIORITY = (v: unknown): CheatItem['priority'] => (v === 1 || v === '1' ? 1 : v === 3 || v === '3' ? 3 : 2)

/** Text for a cheat sheet entry: the LaTeX mended first (see shared/markup.ts), then tidied. */
const mark = (v: unknown, max: number): string => str(typeof v === 'string' ? repairMarkup(v) : v, max)

function cheatItem(raw: unknown, allowed: Set<number>): CheatItem | null {
  const o = obj(raw)
  const src = [...new Set(arr(o.src ?? o.slides).map(Number).filter((n) => allowed.has(n)))]
  const base = { label: mark(o.label, 60) || undefined, comment: mark(o.comment, 90) || undefined, priority: PRIORITY(o.priority), src }
  const lines = arr(o.lines)
    .map((l) => (typeof l === 'string' ? { indent: 0, text: l } : obj(l)))
    .map<CheatLine>((l) => {
      const comment = mark((l as Json).comment, 70)
      return { indent: Math.max(0, Math.min(4, Math.round(Number((l as Json).indent) || 0))), text: mark((l as Json).text, 180), ...(comment ? { comment } : {}) }
    })
    .filter((l) => l.text)
    .slice(0, 14)
  const header = arr(o.header).map((c) => mark(c, 40)).slice(0, 5)
  const rows = arr(o.rows)
    .map((r) => arr(r).map((c) => mark(c, 70)).slice(0, 5))
    .filter((r) => r.some(Boolean))
    .slice(0, 12)
  const kind = o.kind === 'code' || o.kind === 'table' || o.kind === 'text' ? o.kind : lines.length ? 'code' : rows.length ? 'table' : 'text'
  if (kind === 'code') return lines.length ? { kind, ...base, lines } : null
  if (kind === 'table') return rows.length ? { kind, ...base, ...(header.some(Boolean) ? { header } : {}), rows } : null
  const text = mark(o.text ?? o.point, 420)
  return text || base.label ? { kind: 'text', ...base, text } : null
}

/**
 * Sections pulled from one batch of slides. A batch that really has nothing to revise (all admin, say) may
 * come back as an empty list, so only a reply with no sections list at all counts as a failure.
 */
export function normalizeCheatExtract(data: unknown, allowed: number[]): { title: string; sections: CheatSection[] } {
  const ok = new Set(allowed)
  const root = obj(data)
  const raw = Array.isArray(root.sections) ? root.sections : listFrom(root, 'sections', 'topics')
  if (!Array.isArray(root.sections) && !raw.length) throw new ProviderError('The AI did not return any usable cheat sheet notes. Try again.')
  const sections = raw
    .map(obj)
    .map<CheatSection>((s) => ({
      title: str(s.title ?? s.topic, 48) || 'Notes',
      items: arr(s.items ?? s.points)
        .map((i) => cheatItem(i, ok))
        .filter((i): i is CheatItem => !!i)
        .slice(0, 80),
    }))
    .filter((s) => s.items.length)
  return { title: str(root.title, 80), sections }
}

/** Sections made of topic titles. Topics the model forgot or invented are fixed up on the device. */
export function normalizeCheatOrganize(data: unknown): { title: string; sections: { title: string; topics: string[] }[] } {
  const root = obj(data)
  const sections = listFrom(root, 'sections', 'groups')
    .map(obj)
    .map((s) => ({ title: str(s.title, 48), topics: arr(s.topics ?? s.from).map((t) => str(t, 80)).filter(Boolean) }))
    .filter((s) => s.title && s.topics.length)
  return { title: str(root.title, 80), sections: requireItems(sections, 'sections') }
}

// ---------------------------------------------------------------- practice exam papers

/** Like str, but keeps line breaks, since a new line is a new paragraph in an exam question (or a line of code). */
function lines(v: unknown, max: number): string {
  // The LaTeX is mended first, since a new line the AI put in the middle of a command would otherwise cut the maths in two.
  const text = typeof v === 'string' ? repairMarkup(v) : ''
  return text
    .split(/\r?\n/)
    .map((l) => str(l, max))
    .filter(Boolean)
    .join('\n')
    .slice(0, max)
}

const marksOf = (v: unknown, fallback = 1): number => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 100) : fallback
}

/** "A) Paris" and "(b) Paris" to "Paris": the paper letters the choices itself. */
const unletter = (o: string) => o.replace(/^\(?[A-Fa-f][).:]\s+/, '')

/** The number the model put at the start of a question or answer itself: "4.", "Q4:", "Question 4)". The paper numbers questions. */
const LEADING_NUMBER = /^\s*(?:(?:question|q)\s*\.?\s*)?\d{1,3}\s*[.):]\s+/i
/** "[5 marks]" or "(5 marks)" written at the end of a line. The paper prints the marks in a column. */
const TRAILING_MARKS = /\s*[[(]\s*\d{1,3}\s*marks?\s*[\])]\s*$/i
/** A line that begins a part: "(a) ...", "a) ...", "(ii) ...". */
const PART_LINE = /^\s*\(?(?:[a-h]|i{1,3}|iv|v)\)[.:]?\s+/i

/**
 * Text as the paper wants it: no question number (the paper adds it), no marks tag on the end of a line (the paper
 * prints marks in a column) and, for a part, no repeat of its own label.
 */
export function tidyExamText(text: string, label?: string): string {
  const own = label ? new RegExp(`^\\s*\\(?${label.replace(/[^\w]/g, '')}\\)?[.):]?\\s+`, 'i') : null
  return text
    .split('\n')
    .map((line, i) => {
      let out = line.replace(TRAILING_MARKS, '')
      if (i === 0) out = out.replace(LEADING_NUMBER, '')
      if (i === 0 && own) out = out.replace(own, '')
      return out.trim()
    })
    .filter(Boolean)
    .join('\n')
}

/** A question that has parts should not also list them in its opening text, which would show them twice. */
function withoutPartLines(text: string): string {
  return text
    .split('\n')
    .filter((line) => !PART_LINE.test(line))
    .join('\n')
}

/**
 * A line of general instructions that states the total marks or the time. The paper prints both itself, worked out
 * from the questions, so a figure the model wrote could only disagree with them.
 */
export function statesTotals(line: string): boolean {
  return /\b\d+\s*(?:hours?|hrs?|minutes?|mins?)\b/i.test(line) || /\b(?:total|out of|worth|maximum)\b[^.]*\b\d+\s*marks?\b/i.test(line) || /\b\d+\s*marks?\b[^.]*\b(?:in total|available|overall|altogether)\b/i.test(line)
}

/**
 * The model's paper, made safe to print. Marks are worked out here and not trusted: a question with parts is worth
 * its parts, and the paper's total is the sum of its questions, so the cover page can never disagree with the
 * questions. A question with no text is dropped, as is a section left with no questions.
 */
export function normalizeExamPaper(data: unknown): ExamPaper {
  const root = obj(data)
  const sections = arr(root.sections ?? root.parts)
    .map(obj)
    .map((s) => {
      const questions = arr(s.questions)
        .map(obj)
        .map<ExamQuestion>(examQuestionFrom)
        .filter((q) => q.text)
        .slice(0, 40)
      const pick = Math.round(Number(s.choose ?? s.answer))
      return {
        title: str(s.title ?? s.name, 80),
        instructions: str(s.instructions ?? s.rubric, 300),
        questions,
        // Only a real choice counts: answering all of them, or more than there are, is the same as no choice.
        ...(Number.isFinite(pick) && pick >= 1 && pick < questions.length ? { choose: pick } : {}),
      }
    })
    .filter((s) => s.questions.length)
    .slice(0, 8)
  if (!sections.length) throw new ProviderError('The AI did not return any usable questions. Try again, or add a clearer past paper.')
  const minutes = Math.round(Number(root.durationMinutes ?? root.duration))
  const target = Math.round(Number(root.totalMarks))
  return {
    title: str(root.title, 100) || 'Practice paper',
    course: str(root.course, 100),
    durationMinutes: Number.isFinite(minutes) && minutes >= 5 ? Math.min(minutes, 480) : 90,
    instructions: arr(root.instructions).map((i) => str(i, 240)).filter((i) => i && !statesTotals(i)).slice(0, 8),
    sections: sections.map((s, i) => ({ ...s, title: s.title || `Section ${String.fromCharCode(65 + i)}` })),
    ...(Number.isFinite(target) && target >= 1 && target <= 1_000 ? { targetMarks: target } : {}),
  }
}

/** The paper, and how many papers the exam has altogether (Paper 1 and Paper 2 make two), from one reply. */
export function normalizeExamReply(data: unknown): { paper: ExamPaper; count: number } {
  const root = obj(data)
  // A model that wrote several papers in one reply: take the first, and the count tells the caller to ask for the rest.
  const first = Array.isArray(root.papers) ? obj(root.papers[0]) : root
  const count = Math.round(Number(root.paperCount ?? (Array.isArray(root.papers) ? root.papers.length : 1)))
  return { paper: normalizeExamPaper(first), count: Number.isFinite(count) ? Math.max(1, Math.min(4, count)) : 1 }
}

// ---------------------------------------------------------------- practice papers written in steps

/**
 * The plan for a paper: its sections, and for each question what kind it is, what it is worth and what it tests. The
 * plan decides the marks, so the paper's total is whatever the plan adds up to, and a paper is never longer than
 * EXAM_LIMITS allows, which is what keeps one paper and its mark scheme under the cost ceiling.
 */
export function normalizeExamPlan(data: unknown): { plan: ExamPlan; count: number } {
  const root = obj(data)
  const first = Array.isArray(root.papers) ? obj(root.papers[0]) : root
  let questionsLeft = EXAM_LIMITS.maxQuestions
  let marksLeft = EXAM_LIMITS.maxMarks
  const sections = arr(first.sections)
    .map(obj)
    .map<ExamPlanSection>((s) => {
      const questions: ExamPlanQuestion[] = []
      for (const raw of arr(s.questions).map(obj)) {
        const partMarks = arr(raw.parts)
          .map((m) => Math.round(Number(typeof m === 'object' && m ? obj(m).marks : m)))
          .filter((m) => Number.isFinite(m) && m >= 1)
          .map((m) => Math.min(m, 50))
          .slice(0, 10)
        const marks = partMarks.length ? partMarks.reduce((n, m) => n + m, 0) : marksOf(raw.marks)
        // Past the limits the rest of the plan is left off, so the paper stays inside what it may cost.
        if (questionsLeft < 1 || marks > marksLeft) break
        questionsLeft--
        marksLeft -= marks
        const kind = str(raw.kind ?? raw.type, 40) || 'short answer'
        questions.push({
          kind,
          marks: partMarks.length ? 0 : marks,
          parts: partMarks,
          topic: str(raw.topic ?? raw.tests ?? raw.about, 200),
          options: raw.options === true || raw.options === 'true' || /multiple|choice|mcq/i.test(kind),
        })
      }
      const pick = Math.round(Number(s.choose ?? s.answer))
      return {
        title: str(s.title ?? s.name, 80),
        instructions: str(s.instructions ?? s.rubric, 300),
        questions,
        ...(Number.isFinite(pick) && pick >= 1 && pick < questions.length ? { choose: pick } : {}),
      }
    })
    .filter((s) => s.questions.length)
    // A request writes questions for one section at a time, so the number of sections bounds the number of requests.
    .slice(0, EXAM_LIMITS.writeChunks)
  if (!sections.length) throw new ProviderError('The AI did not return a usable plan for the paper. Try again.')
  const minutes = Math.round(Number(first.durationMinutes ?? first.duration))
  const count = Math.round(Number(root.paperCount ?? (Array.isArray(root.papers) ? root.papers.length : 1)))
  return {
    plan: {
      title: str(first.title, 100) || 'Practice paper',
      course: str(first.course, 100),
      durationMinutes: Number.isFinite(minutes) && minutes >= 5 ? Math.min(minutes, 480) : 90,
      instructions: arr(first.instructions).map((i) => str(i, 240)).filter((i) => i && !statesTotals(i)).slice(0, 8),
      sections: sections.map((s, i) => ({ ...s, title: s.title || `Section ${String.fromCharCode(65 + i)}` })),
    },
    count: Number.isFinite(count) ? Math.max(1, Math.min(4, count)) : 1,
  }
}

/**
 * The questions the model wrote for part of a plan, with the marks put back as planned, since the marks are the plan's
 * and not the model's. A reply with too few questions, or no choices for a multiple choice question, is refused so that it
 * is asked for again. Model answers are not asked for here, so any it wrote are dropped: the mark scheme is its own step.
 */
export function normalizeExamQuestions(data: unknown, planned: ExamPlanQuestion[]): ExamQuestion[] {
  const root = obj(data)
  const written = arr(root.questions ?? root.items).map(examQuestionFrom).filter((q) => q.text)
  if (written.length < planned.length) throw new ProviderError(`The AI wrote ${written.length} of the ${planned.length} questions it was asked for. Try again.`)
  return planned.map((plan, i) => {
    const q = written[i]
    if (plan.options && !(q.options && q.options.length >= 2)) throw new ProviderError('The AI left the choices out of a multiple choice question. Try again.')
    let parts = q.parts.map((p) => ({ ...p, answer: '' }))
    if (plan.parts.length) {
      if (!parts.length) throw new ProviderError('The AI left out the parts of a question. Try again.')
      // The planned marks for each part. Parts beyond the plan are left off, and when the AI wrote fewer parts than planned the
      // last one takes the marks that are left, so the question is always worth what the plan said.
      parts = parts.slice(0, plan.parts.length).map((p, n) => ({ ...p, marks: plan.parts[n] }))
      parts[parts.length - 1].marks = plan.parts.slice(parts.length - 1).reduce((n, m) => n + m, 0)
    } else {
      parts = []
    }
    return { text: q.text, ...(q.options && q.options.length >= 2 ? { options: q.options } : {}), marks: plan.parts.length ? 0 : plan.marks, answer: '', parts }
  })
}

/**
 * The model answers for written questions, matched to them in order. A question the AI wrote nothing for has an empty
 * answer rather than losing the others, but a reply with no answers at all is refused. A multiple choice answer has to
 * start with the letter of one of its options, and one that does not is marked as a flaw.
 */
export function normalizeExamAnswers(data: unknown, questions: ExamQuestion[]): ExamAnswer[] {
  const root = obj(data)
  const list = arr(root.answers ?? root.questions ?? root.items).map(obj)
  if (!list.length) throw new ProviderError('The AI did not return a mark scheme. Try again.')
  const out = questions.map<ExamAnswer>((q, i) => {
    const entry = list[i] ?? {}
    const answer = tidyExamText(lines(entry.answer ?? entry.markScheme ?? entry.solution, 1_200))
    const parts = arr(entry.parts).map((p) => tidyExamText(lines(typeof p === 'string' ? p : obj(p).answer ?? obj(p).markScheme, 1_200)))
    let flaw = str(entry.flaw, 200)
    if (q.options?.length && answer) {
      const letter = /^\(?([A-F])(?:[).:,\s]|$)/i.exec(answer)?.[1]?.toUpperCase()
      if (!letter || letter.charCodeAt(0) - 65 >= q.options.length) flaw = flaw || 'The answer does not name one of the choices.'
    }
    return { answer: q.parts.length ? '' : answer, parts: q.parts.map((_, n) => parts[n] ?? ''), ...(flaw ? { flaw } : {}) }
  })
  if (!out.some((a) => a.answer || a.parts.some(Boolean))) throw new ProviderError('The AI wrote no answers. Try again.')
  return out
}

/**
 * The mark scheme after its check. An answer the checker says is right is kept exactly as it was. One it says is wrong is
 * replaced by its correction, but only when the correction is whole (every part there, and a multiple choice answer naming one of
 * the choices): otherwise the old answer stays and is marked as one that could not be mended, which is better than a half answer.
 */
export function normalizeExamChecks(data: unknown, questions: ExamQuestion[], current: ExamAnswer[]): { answers: ExamAnswer[]; fixed: boolean[] } {
  const list = arr(obj(data).checks ?? obj(data).results ?? obj(data).answers).map(obj)
  if (!list.length) throw new ProviderError('The AI did not return a check. Try again.')
  const fixed: boolean[] = []
  const answers = questions.map<ExamAnswer>((q, i) => {
    const was: ExamAnswer = current[i] ?? { answer: '', parts: q.parts.map(() => '') }
    const entry = list[i] ?? {}
    const note = str(entry.flaw, 200)
    const kept = (flaw: string): ExamAnswer => {
      fixed.push(false)
      return flaw ? { ...was, flaw: was.flaw || flaw } : was
    }
    if (entry.ok !== false && entry.ok !== 'false') return kept(note)
    const answer = tidyExamText(lines(entry.answer, 1_200))
    const parts = arr(entry.parts).map((p) => tidyExamText(lines(typeof p === 'string' ? p : obj(p).answer, 1_200)))
    const whole = q.parts.length ? q.parts.every((_, n) => parts[n]) : Boolean(answer)
    const letter = q.options?.length && answer ? /^\(?([A-F])(?:[).:,\s]|$)/i.exec(answer)?.[1]?.toUpperCase() : undefined
    const named = !q.options?.length || !answer || (letter !== undefined && letter.charCodeAt(0) - 65 < q.options.length)
    if (!whole || !named) return kept(note || 'The check found a mistake in this answer that it could not correct.')
    fixed.push(true)
    return { answer: q.parts.length ? '' : answer, parts: q.parts.map((_, n) => parts[n] ?? ''), ...(note ? { flaw: note } : was.flaw ? { flaw: was.flaw } : {}) }
  })
  return { answers, fixed }
}

/**
 * The questions after the check that they can be answered. A valid question is kept exactly as it was. An invalid one is replaced
 * by the mended question only when that is whole (the same number of options and parts, all with text), and keeps its own marks and
 * part labels. Otherwise the old question stays and what was wrong with it is returned, so that the paper can say so.
 */
export function normalizeExamValidity(data: unknown, questions: ExamQuestion[]): { questions: ExamQuestion[]; fixed: boolean[]; problems: string[] } {
  const list = arr(obj(data).validity ?? obj(data).checks ?? obj(data).results).map(obj)
  if (!list.length) throw new ProviderError('The AI did not return a check. Try again.')
  const fixed: boolean[] = []
  const problems: string[] = []
  const out = questions.map<ExamQuestion>((q, i) => {
    const entry = list[i] ?? {}
    const keep = (problem: string): ExamQuestion => {
      fixed.push(false)
      problems.push(problem)
      return q
    }
    if (entry.ok !== false && entry.ok !== 'false') return keep('')
    const text = tidyExamText(lines(entry.text, 1_500))
    const options = arr(entry.options).map((o) => unletter(str(typeof o === 'string' ? repairMarkup(o) : o, 200))).filter(Boolean)
    const parts = arr(entry.parts).map((p, n) => tidyExamText(lines(typeof p === 'string' ? p : obj(p).text, 1_200), q.parts[n]?.label))
    const whole = Boolean(text) && (!q.options?.length || options.length === q.options.length) && (!q.parts.length || (parts.length === q.parts.length && parts.every(Boolean)))
    if (!whole) return keep(str(entry.problem, 200) || 'This question may not be answerable as it is written.')
    fixed.push(true)
    problems.push('')
    return { ...q, text, ...(q.options?.length ? { options } : {}), parts: q.parts.map((p, n) => ({ ...p, text: parts[n] })) }
  })
  return { questions: out, fixed, problems }
}

/** One question from the model's JSON, with its numbering, repeated parts and marks tags cleaned away. */
export function examQuestionFrom(raw: unknown): ExamQuestion {
  const q = obj(raw)
  const parts = arr(q.parts)
    .map(obj)
    .map<ExamPart>((p, i) => {
      const label = str(p.label, 6).replace(/[().]/g, '') || String.fromCharCode(97 + i)
      return {
        label,
        text: tidyExamText(lines(p.text ?? p.question, 1_200), label),
        marks: marksOf(p.marks),
        answer: tidyExamText(lines(p.answer ?? p.markScheme ?? p.solution, 1_200)),
      }
    })
    .filter((p) => p.text)
    .slice(0, 10)
  const options = arr(q.options).map((o) => unletter(str(typeof o === 'string' ? repairMarkup(o) : o, 200))).filter(Boolean).slice(0, 6)
  const stem = tidyExamText(lines(q.text ?? q.question, 1_500))
  return {
    text: parts.length ? withoutPartLines(stem) || stem : stem,
    ...(options.length >= 2 ? { options } : {}),
    marks: marksOf(q.marks),
    answer: tidyExamText(lines(q.answer ?? q.markScheme ?? q.solution, 1_200)),
    parts,
  }
}

/** The texts the AI typeset, one for each it was sent, in the same order. A reply with a different number is refused. */
export function normalizeTypeset(data: unknown, count: number): string[] {
  const list = arr(obj(data).texts ?? obj(data).results)
  if (list.length !== count) throw new ProviderError('The AI did not return every text.')
  return list.map((t) => lines(t, 1_600))
}

// ---------------------------------------------------------------- reading pictures

/**
 * What the AI read from each picture, matched to the pages that were asked about. A page the AI left out, or wrote
 * nothing for, comes back empty, so one missing entry cannot lose the others. A reply with no list at all is refused.
 */
export function normalizePictures(data: unknown, pages: number[]): { page: number; text: string }[] {
  const root = obj(data)
  const list = arr(root.pages ?? root.pictures ?? root.results)
  if (!list.length && !(pages.length === 1 && typeof root.text === 'string')) throw new ProviderError('The AI did not return anything for those pictures. Try again.')
  const entries = list.length ? list.map(obj) : [{ page: pages[0], text: root.text } as Json]
  return pages.map((page, i) => {
    // By page number when the AI kept them, otherwise by position.
    const found = entries.find((e) => Number(e.page) === page) ?? entries[i]
    return { page, text: found ? lines(found.text ?? found.content, 6_000) : '' }
  })
}
