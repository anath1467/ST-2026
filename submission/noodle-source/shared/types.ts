// Types shared by the browser app and the /api/generate function.

import type { ExamSubjectId } from './examSubjects.js'

export const MODE_IDS = [
  'flashcards',
  'layered',
  'fillblanks',
  'match',
  'quiz',
  'speed',
  'aim',
  'cram',
  'errors',
  'summary',
  'mindmap',
  'podcast',
  'jeopardy',
  'fusion',
] as const

export type ModeId = (typeof MODE_IDS)[number]
export type Difficulty = 'easy' | 'medium' | 'hard'
export type Detail = 'brief' | 'standard' | 'detailed'

export interface GenerateOptions {
  count?: number
  difficulty?: Difficulty
  detail?: Detail
}

export interface GenerateRequest {
  mode: ModeId
  notes: string
  instructions?: string
  options?: GenerateOptions
}

export interface Flashcard {
  front: string
  back: string
  hint: string
  mnemonic: string
}

export interface LayeredCard {
  term: string
  hint: string
  definition: string
  mnemonic: string
}

export type FillSegment = { kind: 'text'; text: string } | { kind: 'blank'; answer: string }

export interface MatchPair {
  term: string
  def: string
}

export interface QuizQuestion {
  question: string
  options: string[]
  answerIndex: number
  hint: string
  explanation: string
}

/** A multiple-choice question with help in steps: a hint first, then an analogy. */
export interface FusionQuestion extends QuizQuestion {
  /** Everyday comparison that points at the idea without giving the answer away. */
  analogy: string
  /** The topics (set titles) this question needs ideas from. */
  links: string[]
}

export interface JeopardyClue {
  /** A statement the student answers by naming what it describes. */
  clue: string
  /** The correct answer, shown as "What is ...?". */
  response: string
  /** Other wordings that are also right, like abbreviations or synonyms. */
  accepts: string[]
  hint: string
  analogy: string
  explanation: string
}

export interface JeopardyCategory {
  name: string
  /** Easiest first. */
  clues: JeopardyClue[]
}

export interface ClaimSentence {
  text: string
  isError: boolean
  correction: string
  explanation: string
}

export interface SummarySection {
  heading: string
  points: string[]
}

export interface MindNode {
  label: string
  detail?: string
  children: MindNode[]
}

export interface PodcastLine {
  speaker: 0 | 1
  text: string
}

export interface PodcastHost {
  name: string
  vibe: string
}

export interface Metaphor {
  interest: string
  analogy: string
  mapping: { part: string; means: string }[]
}

export interface MetaphorRequest {
  concept: string
  explanation?: string
  interests: string[]
}

/** One message in a Teach Noodly chat. "you" is the student explaining, "noodly" is the confused learner. */
export interface TeachTurn {
  role: 'you' | 'noodly'
  text: string
}

export interface TeachRequest {
  concept: string
  notes: string
  /** The chat so far, oldest first. The last turn is always the student's. */
  turns: TeachTurn[]
  /** The student has said they are done, so the reply is Noodly's verdict. */
  wrapUp?: boolean
}

export interface TeachReply {
  /** What Noodly says next: a follow-up question, or a thank-you when the explanation holds up. */
  reply: string
  /** How well the explanation covers the concept in the notes, 0 to 100. */
  understanding: number
  /** True once the explanation holds up, or the student asked to stop. */
  done: boolean
  /** What the student explained well. */
  strengths: string[]
  /** Parts of the concept in the notes that the explanation has not covered. */
  gaps: string[]
  /** Things the student said that the notes contradict, with the right version. */
  mistakes: { said: string; fix: string }[]
}

export interface SlidePoint {
  /** Short key point. */
  text: string
  /** Exact phrase from the slide the point refers to, used to draw the line to it. */
  quote: string
  /** Where the point comes from when it is not the slide, like "Textbook p. 42" or "Lecture". */
  source?: string
}

export interface SlideNotes {
  slide: number
  gist: string
  points: SlidePoint[]
}

export type AnnotateDetail = 'brief' | 'standard' | 'thorough'
export type AnnotateLevel = 'simple' | 'standard' | 'advanced'

export interface AnnotateOptions {
  detail: AnnotateDetail
  level: AnnotateLevel
}

export interface AnnotateRequest {
  options?: AnnotateOptions
  slides: {
    index: number
    text: string
    /** Textbook pages most relevant to this slide. */
    textbook?: { page: number; text: string }[]
    /** What the lecturer said around this slide. */
    transcript?: string
  }[]
}

export interface ContentByMode {
  flashcards: { cards: Flashcard[] }
  layered: { cards: LayeredCard[] }
  fillblanks: { paragraphs: FillSegment[][] }
  match: { pairs: MatchPair[] }
  quiz: { questions: QuizQuestion[] }
  speed: { questions: QuizQuestion[] }
  aim: { questions: QuizQuestion[] }
  cram: { questions: QuizQuestion[] }
  errors: { paragraphs: ClaimSentence[][] }
  summary: { overview: string; sections: SummarySection[]; keyTerms: MatchPair[] }
  mindmap: { root: MindNode }
  podcast: { hosts: [PodcastHost, PodcastHost]; lines: PodcastLine[] }
  jeopardy: { categories: JeopardyCategory[] }
  fusion: { topics: string[]; questions: FusionQuestion[] }
}

export type Content<M extends ModeId = ModeId> = ContentByMode[M]

export interface GenerateResponse<M extends ModeId = ModeId> {
  title: string
  content: Content<M>
  provider: string
}

// ---------------------------------------------------------------- cheat sheets

/** One line of pseudocode on a cheat sheet. */
export interface CheatLine {
  /** Indent depth, 0 to 4. */
  indent: number
  text: string
  comment?: string
}

/**
 * One entry on a cheat sheet. Text uses a small markup: maths in LaTeX between $...$, **bold**, and
 * plain text everywhere else. It is turned into LaTeX or HTML on the device.
 */
export interface CheatItem {
  kind: 'text' | 'code' | 'table'
  /** Bold lead-in, like "Master Theorem". */
  label?: string
  /** The line itself, for text items. */
  text?: string
  /** A short grey aside after the text. */
  comment?: string
  /** Pseudocode, for code items. */
  lines?: CheatLine[]
  /** Column headings and cells, for table items. */
  header?: string[]
  rows?: string[][]
  /** 1 must know, 2 useful, 3 nice to have. Lower priorities are dropped first when space runs out. */
  priority: 1 | 2 | 3
  /** The slide numbers (1-based) it was taken from. Empty when the model did not say. */
  src: number[]
}

export interface CheatSection {
  title: string
  items: CheatItem[]
}

/** Read a batch of slides and pull out cheat sheet material. */
export interface CheatExtractRequest {
  stage: 'extract'
  slides: { index: number; text: string }[]
  /** The run claimed for today's sheet; the server refuses cheat sheet requests without one. */
  runId?: string
}

/** Group the topics found across every batch into a few sections, in teaching order. */
export interface CheatOrganizeRequest {
  stage: 'organize'
  topics: { title: string; count: number; firstSlide: number }[]
  maxSections: number
  runId?: string
}

// ---------------------------------------------------------------- personal tutor

/**
 * Ask the personal tutor how to move forwards on a question. Both pictures are data URLs (JPEG, PNG or WebP). The
 * question is a picture the student pasted; the work is a picture of what they have written on the whiteboard.
 */
export interface TutorRequest {
  /** One of TUTOR_SUBJECTS (shared/tutor.ts), which decides how the tutor helps. */
  subject: string
  question: string
  /** What the student has drawn so far. Left out when the board is empty. */
  work?: string
  /** Hints already given for this question, oldest first, so the next one goes further instead of repeating. */
  hints: string[]
  /**
   * The student did not ask for help: the tutor is looking over their shoulder and should speak up only if the
   * working is really heading the wrong way. Needs `work`.
   */
  watch?: boolean
  /** The student asked to see the answer, so the tutor works the whole question through instead of hinting. */
  answer?: boolean
}

export interface TutorReply {
  /** False when the picture is not a question the tutor can work with; `hint` then says what to do. */
  ok: boolean
  /** The question as the tutor read it, so the student can see it was read correctly. */
  read: string
  /** Where the student's working has got to, in one sentence. Empty when nothing is written yet. */
  progress: string
  /** How to move forwards: the next step and why, not the whole solution. Maths and formulas are in $...$. */
  hint: string
  /** The student's working already reaches the correct final answer. */
  solved: boolean
  /**
   * The working is heading the wrong way (the wrong method, a basic misunderstanding), not just a slip. `hint` then
   * says so plainly and nudges back towards the right direction. Missing on hints saved before this existed.
   */
  offTrack?: boolean
}

// ---------------------------------------------------------------- practice exam papers

/**
 * Text in an exam paper uses the same small markup as cheat sheets: maths in LaTeX between $...$, **bold**, and
 * plain text everywhere else. A new line starts a new paragraph. It is turned into LaTeX or HTML on the device.
 */
export interface ExamPart {
  /** "a", "b", "i"... */
  label: string
  text: string
  marks: number
  /** The model answer and where the marks are earned. */
  answer: string
}

export interface ExamQuestion {
  /** The question, or its opening stem when it has parts. */
  text: string
  /** Choices for a multiple choice question, without letters. */
  options?: string[]
  /** Marks for a question with no parts. A question with parts is worth the sum of its parts. */
  marks: number
  /** The model answer and where the marks are earned, for a question with no parts. */
  answer: string
  parts: ExamPart[]
}

export interface ExamSection {
  title: string
  instructions: string
  questions: ExamQuestion[]
  /**
   * How many of the questions a candidate answers, when they choose ("Answer ONE question"). Missing means all of them.
   * Only that many count towards the paper's total marks.
   */
  choose?: number
}

export interface ExamPaper {
  title: string
  course: string
  durationMinutes: number
  /** General instructions to candidates, like "Answer all questions". */
  instructions: string[]
  sections: ExamSection[]
  /** The total the AI aimed for, to check against what the questions add up to. Not printed. */
  targetMarks?: number
}

/**
 * What a document the student added is for. A past paper shows the exam's format. A course specification says what is
 * in scope and how it is assessed. Notes are more course material, a source of facts like the set's own notes.
 */
export type ExamDocKind = 'past' | 'spec' | 'notes'

export interface ExamDocument {
  name: string
  kind: ExamDocKind
  /** The text read out of the file. */
  text: string
}

export interface ExamPaperRequest {
  notes: string
  /** Everything the student added: past papers, the course specification, more notes. */
  documents: ExamDocument[]
  /** An optional steer, like "focus on chapters 3 to 5". */
  focus?: string
  /** The subject the student picked, whose usual kind of paper is the fallback where no past paper shows the format. */
  subject?: ExamSubjectId
  /**
   * Which paper to write, from 1, for an exam that is split into Paper 1 and Paper 2 and so on. The first request finds
   * out how many there are; later ones say so in `count`.
   */
  part?: number
  count?: number
  /** The questions already written for the earlier papers, so a later paper does not repeat them. */
  earlier?: string[]
  /**
   * 'plan' decides the paper's shape, 'write' writes some of its questions, and 'scheme' writes their model answers.
   * Each is a short request, so none runs into the time a reply may take. Missing means the whole paper in one go.
   */
  stage?: ExamStage
  /** For 'write': the section the questions belong to, and the number of the first of them in the whole paper. */
  section?: { title: string; instructions: string; first: number }
  /** For 'write': what each question to write is. */
  planned?: ExamPlanQuestion[]
  /** For 'scheme' and 'check': questions already written, to write the model answers for, or to check the answers of. */
  questions?: ExamQuestion[]
  /** For 'check': the model answer to each of `questions`, in the same order. */
  answers?: ExamAnswer[]
}

export type ExamStage = 'whole' | 'plan' | 'write' | 'scheme' | 'check' | 'latex' | 'validate'

/** One question as planned, before it is written: what kind, what it is worth and what it tests. */
export interface ExamPlanQuestion {
  /** "multiple choice", "short answer", "calculation", "proof", "essay"... */
  kind: string
  /** Marks for a question with no parts. A question with parts is worth the sum of its parts. */
  marks: number
  /** The marks of each part, for a question with parts. */
  parts: number[]
  /** What it tests, from the notes, so the questions cover the course and do not overlap. */
  topic: string
  /** Has lettered choices. */
  options: boolean
}

export interface ExamPlanSection {
  title: string
  instructions: string
  choose?: number
  questions: ExamPlanQuestion[]
}

export interface ExamPlan {
  title: string
  course: string
  durationMinutes: number
  instructions: string[]
  sections: ExamPlanSection[]
}

export interface ExamPlanResponse {
  plan: ExamPlan
  count: number
  provider: string
  /** What this step took from the allowance, in dollars, so the whole paper can be kept under its ceiling. */
  costUsd?: number
}

export interface ExamWriteResponse {
  /** The questions as planned, in order, with no model answers yet. */
  questions: ExamQuestion[]
  provider: string
  costUsd?: number
}

/** The model answer for one question: for the question itself, and one for each of its parts. */
export interface ExamAnswer {
  answer: string
  parts: string[]
  /** Set when the question has no right answer or more than one, which the paper should not be sat with. */
  flaw?: string
}

/** Questions checked for being answerable: each one, rewritten if it was invalid, and what was wrong where it could not be mended. */
export interface ExamValidateResponse {
  questions: ExamQuestion[]
  /** One for each question: was it rewritten? */
  fixed: boolean[]
  /** One for each question: what is wrong with it when it is invalid and could not be mended, otherwise an empty string. */
  problems: string[]
  provider: string
  costUsd?: number
}

/** Lines of a cheat sheet with their formatting mended, in the order they were sent. */
export type CheatLatexResponse = ExamLatexResponse

/** Texts from the paper with their LaTeX mended, in the order they were sent. */
export interface ExamLatexResponse {
  texts: string[]
  provider: string
  costUsd?: number
}

/** The mark scheme rechecked: every answer, corrected where the check found it wrong, and which ones were changed. */
export interface ExamCheckResponse {
  answers: ExamAnswer[]
  /** One for each answer: was it rewritten? */
  fixed: boolean[]
  provider: string
  costUsd?: number
}

export interface ExamSchemeResponse {
  answers: ExamAnswer[]
  provider: string
  costUsd?: number
}

export interface ExamPaperResponse {
  paper: ExamPaper
  /** How many papers the exam has, as the past papers show it. 1 for an exam with a single paper. */
  count: number
  /** Questions that follow a past paper question so closely that they are probably not new. */
  reused: number
  provider: string
}
