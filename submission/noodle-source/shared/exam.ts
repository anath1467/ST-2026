// Sums and checks for practice exam papers, shared by the server (which cannot trust the model's arithmetic) and
// the browser (which prints the totals).
import type { ExamPaper, ExamPlan, ExamPlanQuestion, ExamPlanSection, ExamQuestion, ExamSection } from './types.js'

/** What a question is worth: the sum of its parts, or its own marks when it has none. */
export const questionMarks = (q: ExamQuestion): number => (q.parts.length ? q.parts.reduce((n, p) => n + p.marks, 0) : q.marks)

/**
 * What a section is worth to a candidate. When they choose some of its questions, only that many count, taking the
 * biggest, since someone going for full marks picks the ones worth the most.
 */
export function sectionMarks(section: ExamSection): number {
  const marks = section.questions.map(questionMarks)
  if (section.choose && section.choose < marks.length) marks.sort((a, b) => b - a).length = section.choose
  return marks.reduce((n, m) => n + m, 0)
}

export const paperMarks = (paper: ExamPaper): number => paper.sections.reduce((n, s) => n + sectionMarks(s), 0)

/** What a planned question is worth: the sum of its parts, or its own marks when it has none. */
export const planQuestionMarks = (q: ExamPlanQuestion): number => (q.parts.length ? q.parts.reduce((n, m) => n + m, 0) : q.marks)

/** What a planned section is worth to a candidate, counting only the questions they answer when they choose. */
export function planSectionMarks(section: ExamPlanSection): number {
  const marks = section.questions.map(planQuestionMarks)
  if (section.choose && section.choose < marks.length) marks.sort((a, b) => b - a).length = section.choose
  return marks.reduce((n, m) => n + m, 0)
}

export const planMarks = (plan: ExamPlan): number => plan.sections.reduce((n, s) => n + planSectionMarks(s), 0)

export const paperQuestions = (paper: ExamPaper): number => paper.sections.reduce((n, s) => n + s.questions.length, 0)

/**
 * What one practice paper and its mark scheme may use, so that together they never come to more than PAPER_CEILING_GBP of AI allowance
 * (src/lib/examPaper.ts adds up the worst case from these, and a test fails if it passes the ceiling). The paper is written in
 * short steps: a plan, the questions in chunks, then the mark scheme in chunks, each of which is then checked. Each step reads and writes no more than
 * this, and a paper has no more steps than this.
 */
export const EXAM_LIMITS = {
  /** The most questions and marks a paper may have. Longer past papers give a shorter paper of the same kind. */
  maxQuestions: 36,
  maxMarks: 90,
  /** The plan reads the documents and notes. Characters in, tokens out. */
  planDocChars: 30_000,
  planNotesChars: 16_000,
  planOut: 1_500,
  /** Writing questions: a little of the documents for style, and the notes. */
  writeDocChars: 5_000,
  writeNotesChars: 8_000,
  writeOut: 1_300,
  /** At most this many requests write questions, each about `writeBudget` tokens of questions. One section is one request at least. */
  writeChunks: 4,
  writeBudget: 700,
  /** The mark scheme reads the notes and the questions, and is written on the strongest model. */
  schemeNotesChars: 6_000,
  /** Counts the mark scheme model's thinking as well as its answers, which is why it is more than the answers alone. */
  schemeOut: 1_700,
  schemeChunks: 3,
  schemeBudget: 900,
  /**
   * The check of the mark scheme, on the free hosted Qwen, so it adds nothing to the cost. It reads a little of the notes, and a request
   * checks at most `checkQuestions` questions, since it writes out its own working and is slow.
   */
  checkNotesChars: 3_000,
  checkQuestions: 3,
  /** Its own working as well as any answers it rewrites. */
  checkOut: 3_000,
  /**
   * The LaTeX check, also on the free hosted Qwen: it is sent only texts that do not typeset, at most this many at a time, and sends them back
   * with the maths mended. Measured on 2026-10-27 at about 2 s for five texts.
   */
  latexTexts: 8,
  latexOut: 3_000,
} as const

/**
 * The most one practice paper and its mark scheme may take from an allowance, in pounds. An ordinary paper takes about a
 * third of this: it is the worst case of every step reading and writing all it may. The check of the mark scheme is free, so it adds nothing.
 */
export const PAPER_CEILING_GBP = 0.15

/** Most documents (past papers, a specification, notes) a student can add for one set. */
export const EXAM_MAX_DOCUMENTS = 10

const SHINGLE = 6
const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? []

function shingles(list: string[]): Set<string> {
  const out = new Set<string>()
  for (let i = 0; i + SHINGLE <= list.length; i++) out.add(list.slice(i, i + SHINGLE).join(' '))
  return out
}

/**
 * How many questions repeat a stretch of the past papers. A question is flagged when at least half of its six word
 * runs appear word for word in the papers. Reworded questions that test the same idea are fine, so this only
 * catches copying. Questions too short to have six word runs are never flagged.
 */
export function reusedQuestions(paper: ExamPaper, pastText: string): number {
  const past = shingles(words(pastText))
  if (!past.size) return 0
  let reused = 0
  for (const section of paper.sections) {
    for (const q of section.questions) {
      const mine = shingles(words([q.text, ...(q.options ?? []), ...q.parts.map((p) => p.text)].join(' ')))
      if (mine.size < 3) continue
      let shared = 0
      for (const s of mine) if (past.has(s)) shared++
      if (shared / mine.size >= 0.5) reused++
    }
  }
  return reused
}

/** The most questions one request writes or answers, whatever their size. */
export const EXAM_MAX_CHUNK_QUESTIONS = 14

/** About how many tokens of questions it takes to write a planned question: its words and choices, and a little for each mark. */
export const writeTokens = (q: ExamPlanQuestion): number => 40 + 12 * planQuestionMarks(q)

/** About how many tokens of model answer a written question needs: the working, and where each mark is earned. */
export const schemeTokens = (q: ExamQuestion): number => 40 + 30 * questionMarks(q)

/**
 * Cuts items into requests in order (never mixing items from different groups, when a group is given), each one's total size within `budget`, and never more than `max` requests: when the
 * items do not fit, the budget grows a little at a time until they do. Returns null when even the biggest budget allowed
 * (`maxGrow` times what was asked, a third more unless said) cannot hold them in `max` requests.
 */
export function packChunks<T>(items: T[], size: (item: T) => number, budget: number, max: number, group?: (item: T) => unknown, maxGrow = 1.34): T[][] | null {
  for (let grow = 1; grow <= maxGrow + 1e-9; grow += 0.05) {
    const chunks: T[][] = []
    let used = 0
    for (const item of items) {
      const n = size(item)
      const last = chunks[chunks.length - 1]
      if (!last || used + n > budget * grow || last.length >= EXAM_MAX_CHUNK_QUESTIONS || (group && group(last[last.length - 1]) !== group(item))) {
        chunks.push([item])
        used = n
      } else {
        last.push(item)
        used += n
      }
    }
    if (chunks.length <= max) return chunks
  }
  return null
}
