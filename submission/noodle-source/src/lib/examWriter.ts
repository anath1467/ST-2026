// Writes one practice paper and its mark scheme in short steps, so that no single AI reply is long enough to run out the
// time a reply may take, and so that what is left to do can be shown as it is done:
//
//   1. plan   the shape of the paper: its sections, and for each question what kind, what marks and what topic
//   2. write  the questions, a few at a time, with no answers, then each three of them checked to be answerable (and rewritten if not)
//   3. mark   the model answers, a few at a time, on the strongest model
//   4. check  each chunk of model answers, worked out afresh and compared, and rewritten where it was wrong
//   Every text that has LaTeX faults is sent to be mended, after the questions are written and after the answers are checked.
//
// The plan decides the marks and the number of questions, and EXAM_LIMITS caps both. Every step also reports what it
// actually cost, and no request is started that could take the paper past PAPER_CEILING_GBP, so a paper and its mark
// scheme stay under that ceiling however the AI behaves.
import { USD_PER_GBP } from '../../server/pricing'
import { keepsWords } from '../../shared/markup'
import { EXAM_LIMITS, PAPER_CEILING_GBP, packChunks, paperMarks, planMarks, reusedQuestions, schemeTokens, writeTokens } from '../../shared/exam'
import type { ExamSubjectId } from '../../shared/examSubjects'
import type { ExamAnswer, ExamDocument, ExamPaper, ExamPlan, ExamPlanQuestion, ExamQuestion } from '../../shared/types'
import { ApiError, examCheck, examLatex, examPlan, examScheme, examValidate, examWrite } from './api'
import { stepWorstUsd } from './examPaper'
import { latexState, needsLatexFix } from './latexCheck'

export type Phase = 'planning' | 'writing' | 'marking' | 'done'

/** One question as the progress picture shows it. */
export interface QuestionProgress {
  marks: number
  /** Being written, or being marked, right now. */
  busy: boolean
  written: boolean
  marked: boolean
}

/** Everything needed to draw how much of the paper is left to make. */
export interface WriteProgress {
  part: number
  /** How many papers the exam has. 0 until the plan says. */
  count: number
  phase: Phase
  sections: { title: string; questions: QuestionProgress[] }[]
  /** Steps finished, of all the steps: the plan, each chunk of questions and each chunk of mark scheme. */
  done: number
  total: number
  /** What this paper has taken from the allowance so far, in pounds. */
  spentGbp: number
}

export interface WriteInput {
  notes: string
  documents: ExamDocument[]
  focus?: string
  subject?: ExamSubjectId
  /** Which paper, from 1, and how many there are when that is already known. */
  part: number
  count?: number
  /** The questions of the papers written before this one. */
  earlier: string[]
  signal?: AbortSignal
  onProgress?: (progress: WriteProgress) => void
}

export interface WrittenPaper {
  paper: ExamPaper
  count: number
  /** Questions that follow a past paper question word for word. */
  reused: number
  /** Questions the mark scheme author found no single right answer to. */
  flaws: string[]
  /** Answers the check found wrong and rewrote. */
  corrected: number
  /** Questions whose answers could not be checked, because the check failed or the paper could not afford it. */
  unchecked: number
  /** Questions found invalid and rewritten, and questions that could not be checked to be answerable. */
  rewritten: number
  unvalidated: number
  /** Questions left out of the paper because they could not be answered, or their answers could not be right. */
  removed: number
  /** Texts whose LaTeX was mended, and texts that still do not typeset at the end. */
  latexFixed: number
  latexLeft: number
  /** What the paper and its mark scheme took from the allowance, in pounds. */
  spentGbp: number
}

/** Raised when going on would take the paper past its ceiling. */
export class BudgetError extends Error {
  constructor() {
    super(`This paper was about to cost more than ${Math.round(PAPER_CEILING_GBP * 100)}p, so Noodle stopped it. Try again, or add fewer or shorter documents.`)
  }
}

/** How many requests run at once. Three is quick without crowding the AI. */
const CONCURRENCY = 3
/** The most times a failed request is tried again in one paper. */
const RETRIES = 3
/** The most times a chunk that came back cut off is split in two in one paper. */
const SPLITS = 3
/** The most times a failed check is tried again in one paper. It has its own, so a bad check cannot use up the ones the paper needs. */
const CHECK_RETRIES = 2
/** The same for mending LaTeX. */
const LATEX_RETRIES = 2

/** Runs the jobs, a few at a time, and stops at the first failure. */
async function pool<T>(jobs: (() => Promise<T>)[]): Promise<T[]> {
  const out: T[] = new Array(jobs.length)
  let next = 0
  async function worker() {
    while (next < jobs.length) {
      const at = next++
      out[at] = await jobs[at]()
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, worker))
  return out
}

/** Failures worth trying again: a slow or overloaded AI, or a reply that was not usable. Not a refusal, an allowance or a cut off reply. */
const retryable = (err: unknown) => !(err instanceof DOMException) && !(err instanceof BudgetError) && !(err instanceof ApiError && [400, 401, 402, 403, 413, 422, 429].includes(err.status))
const cutOff = (err: unknown) => err instanceof ApiError && err.status === 422

/** Every text on a paper, for looking over once it is made. */
const paperTexts = (paper: ExamPaper): string[] => [
  paper.title,
  paper.course,
  ...paper.instructions,
  ...paper.sections.flatMap((s) => [s.title, s.instructions, ...s.questions.flatMap((q) => [q.text, q.answer, ...(q.options ?? []), ...q.parts.flatMap((p) => [p.text, p.answer])])]),
]

export async function writePaper(input: WriteInput): Promise<WrittenPaper> {
  const { signal, documents, notes, focus, subject, part } = input
  const ceiling = PAPER_CEILING_GBP * USD_PER_GBP
  const worst = stepWorstUsd()
  let spent = 0
  let inFlight = 0
  let retries = RETRIES
  let splits = SPLITS

  /** Runs one request if the paper can afford the worst it might cost, and adds up what it did cost. */
  const paid = async <R extends { costUsd?: number }>(reserve: number, run: () => Promise<R>): Promise<R> => {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    if (spent + inFlight + reserve > ceiling) throw new BudgetError()
    inFlight += reserve
    try {
      const reply = await run()
      spent += reply.costUsd ?? reserve
      return reply
    } catch (err) {
      // A request that failed may still have been charged for, and how much is not known, so half the worst is assumed.
      spent += reserve / 2
      throw err
    } finally {
      inFlight -= reserve
    }
  }
  const attempt = async <T>(run: () => Promise<T>): Promise<T> => {
    for (;;) {
      try {
        return await run()
      } catch (err) {
        if (!retryable(err) || retries <= 0) throw err
        retries--
      }
    }
  }
  /** Like attempt, with a number of tries of its own. */
  const retrier = (limit: number) => {
    let left = limit
    return async <T>(run: () => Promise<T>): Promise<T> => {
      for (;;) {
        try {
          return await run()
        } catch (err) {
          if (!retryable(err) || left <= 0) throw err
          left--
        }
      }
    }
  }
  const attemptCheck = retrier(CHECK_RETRIES)
  const attemptLatex = retrier(LATEX_RETRIES)
  /** Sends a chunk, and if the reply was cut off, sends its two halves instead of the same thing again. */
  const chunked = async <I, R>(chunk: I[], send: (chunk: I[]) => Promise<R[]>, run: typeof attempt = attempt): Promise<R[]> => {
    try {
      return await run(() => send(chunk))
    } catch (err) {
      if (!cutOff(err) || chunk.length < 2 || splits <= 0) throw err
      splits--
      const mid = Math.ceil(chunk.length / 2)
      const left = await chunked(chunk.slice(0, mid), send, run)
      const right = await chunked(chunk.slice(mid), send, run)
      return [...left, ...right]
    }
  }

  const base = { notes, documents, focus, subject, part }

  // What the checks found. A question that could not be mended is left out of the paper, and the number is kept here.
  const invalid: string[] = []
  const dropped = new Set<number>()
  let rewritten = 0
  let unvalidated = 0
  let latexFixed = 0

  /**
   * Some written questions, checked to be answerable. Invalid ones come back rewritten, and a rewrite is itself checked once, since a
   * rewrite can still be wrong. What cannot be mended is kept and listed. A check that fails leaves the questions as they were.
   */
  const validateGroup = async (group: { number: number; question: ExamQuestion }[]): Promise<ExamQuestion[]> => {
    const current = group.map((g) => g.question)
    const changed = new Set<number>()
    let pending = current.map((_, i) => i)
    try {
      for (let round = 1; round <= 2 && pending.length; round++) {
        const sub = pending
        const replies = await chunked(
          sub,
          async (indexes) => {
            const reply = await paid(worst.check, () => examValidate({ ...base, count, section: { title: '', instructions: '', first: group[indexes[0]].number }, questions: indexes.map((i) => current[i]) }, signal))
            return reply.questions.map((question, k) => ({ question, fixed: reply.fixed[k] === true, problem: reply.problems[k] ?? '' }))
          },
          attemptCheck,
        )
        pending = []
        sub.forEach((i, k) => {
          const r = replies[k]
          if (r.fixed) {
            current[i] = r.question
            changed.add(i)
            pending.push(i)
          } else if (r.problem) {
            invalid.push(`Question ${group[i].number}: ${r.problem}`)
            dropped.add(group[i].number)
          }
        })
      }
      for (const i of pending) {
        invalid.push(`Question ${group[i].number}: it was rewritten because it was invalid, but the rewrite could not be confirmed.`)
        dropped.add(group[i].number)
      }
      rewritten += changed.size
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
      unvalidated += group.length
    }
    return current
  }

  /**
   * Texts with their LaTeX mended. Only the ones that do not typeset (see latexState) are sent, and a mended text is taken only if it is
   * the same words and KaTeX takes its maths, so the AI cannot make a text worse. A failure leaves the text as it was.
   */
  const mend = async (texts: string[]): Promise<string[]> => {
    const out = [...texts]
    const bad = texts.flatMap((t, i) => (needsLatexFix(t) ? [i] : []))
    for (let at = 0; at < bad.length; at += EXAM_LIMITS.latexTexts) {
      const batch = bad.slice(at, at + EXAM_LIMITS.latexTexts)
      try {
        const reply = await attemptLatex(() => examLatex({ texts: batch.map((i) => texts[i]) }, signal))
        batch.forEach((i, k) => {
          const fixed = reply.texts[k]
          if (fixed && fixed !== texts[i] && keepsWords(texts[i], fixed) && !latexState(fixed).broken) {
            out[i] = fixed
            latexFixed++
          }
        })
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') throw err
      }
    }
    return out
  }
  /** The texts of questions and of answers, taken in one order and put back in the same order. */
  const mendQuestions = async (qs: ExamQuestion[]): Promise<ExamQuestion[]> => {
    const done = await mend(qs.flatMap((q) => [q.text, ...(q.options ?? []), ...q.parts.map((p) => p.text)]))
    let at = 0
    const next = () => done[at++]
    // Object properties are evaluated in the order they are written, which is the order the texts were taken in.
    return qs.map((q) => ({ ...q, text: next(), ...(q.options ? { options: q.options.map(() => next()) } : {}), parts: q.parts.map((p) => ({ ...p, text: next() })) }))
  }
  const mendAnswers = async (list: ExamAnswer[]): Promise<ExamAnswer[]> => {
    const done = await mend(list.flatMap((a) => [a.answer, ...a.parts]))
    let at = 0
    const next = () => done[at++]
    return list.map((a) => ({ ...a, answer: next(), parts: a.parts.map(() => next()) }))
  }
  const progress: WriteProgress = { part, count: input.count ?? 0, phase: 'planning', sections: [], done: 0, total: 1, spentGbp: 0 }
  const emit = () => {
    progress.spentGbp = spent / USD_PER_GBP
    input.onProgress?.({ ...progress, sections: progress.sections.map((s) => ({ ...s, questions: s.questions.map((q) => ({ ...q })) })) })
  }
  emit()

  // 1. The plan.
  const planned = await attempt(() => paid(worst.plan, () => examPlan({ ...base, count: input.count, earlier: input.earlier }, signal)))
  const plan: ExamPlan = planned.plan
  const count = input.count ?? planned.count

  interface Item {
    section: number
    index: number
    number: number
    plan: ExamPlanQuestion
  }
  const items: Item[] = []
  plan.sections.forEach((section, s) => section.questions.forEach((q, i) => items.push({ section: s, index: i, number: items.length + 1, plan: q })))

  // A paper that will not fit in the usual number of requests still gets written, in more of them, and the spending guard
  // in `paid` is what decides whether it can be afforded.
  const writeChunks = packChunks(items, (item) => writeTokens(item.plan), EXAM_LIMITS.writeBudget, EXAM_LIMITS.writeChunks, (item) => item.section) ?? packChunks(items, (item) => writeTokens(item.plan), EXAM_LIMITS.writeBudget, 99, (item) => item.section)!
  const written: ExamQuestion[][] = plan.sections.map((s) => new Array(s.questions.length))

  progress.count = count
  progress.phase = 'writing'
  progress.sections = plan.sections.map((s) => ({ title: s.title, questions: s.questions.map((q) => ({ marks: q.parts.length ? q.parts.reduce((n, m) => n + m, 0) : q.marks, busy: false, written: false, marked: false })) }))
  const touch = (chunk: Item[], change: Partial<QuestionProgress>) => {
    for (const item of chunk) Object.assign(progress.sections[item.section].questions[item.index], change)
    emit()
  }

  // The mark scheme chunks are known once the questions are, but their number is needed now for the total.
  const markEstimate = Math.min(EXAM_LIMITS.schemeChunks, Math.max(1, Math.ceil(items.reduce((n, item) => n + 40 + 30 * (item.plan.parts.length ? item.plan.parts.reduce((a, m) => a + m, 0) : item.plan.marks), 0) / EXAM_LIMITS.schemeBudget)))
  // Every chunk of the mark scheme is checked after it is written, which is one more step each.
  progress.total = 1 + writeChunks.length + markEstimate * 2
  progress.done = 1
  emit()

  // 2. The questions.
  await pool(
    writeChunks.map((chunk) => async () => {
      touch(chunk, { busy: true })
      const section = plan.sections[chunk[0].section]
      const questions = await chunked(chunk, async (part) => (await paid(worst.write, () => examWrite({ ...base, count, section: { title: section.title, instructions: section.instructions, first: part[0].number }, planned: part.map((item) => item.plan) }, signal))).questions)
      // Checked to be answerable, a few at a time and all at once, and then the LaTeX mended, before any answer is written for them.
      const groups: { number: number; question: ExamQuestion }[][] = []
      for (let i = 0; i < chunk.length; i += EXAM_LIMITS.checkQuestions) groups.push(chunk.slice(i, i + EXAM_LIMITS.checkQuestions).map((item, k) => ({ number: item.number, question: questions[i + k] })))
      const valid = (await Promise.all(groups.map(validateGroup))).flat()
      const mended = await mendQuestions(valid)
      chunk.forEach((item, i) => (written[item.section][item.index] = mended[i]))
      progress.done++
      touch(chunk, { busy: false, written: true })
    }),
  )

  // 3. The mark scheme.
  progress.phase = 'marking'
  // A question that could not be answered is not given a mark scheme. A paper is never emptied: if every question had a problem, they all stay.
  if (dropped.size >= items.length) dropped.clear()
  const flat = items.filter((item) => !dropped.has(item.number)).map((item) => ({ ...item, question: written[item.section][item.index] }))
  // The answers to a question are about as long as the question's marks suggest, and the reply may be up to 1,700 tokens, so
  // a chunk may be a good deal bigger than the usual size when the questions are big.
  const markChunks = packChunks(flat, (item) => schemeTokens(item.question), EXAM_LIMITS.schemeBudget, EXAM_LIMITS.schemeChunks, undefined, 1.6) ?? packChunks(flat, (item) => schemeTokens(item.question), EXAM_LIMITS.schemeBudget, 99)!
  progress.total = 1 + writeChunks.length + markChunks.length * 2
  emit()
  const answers: ExamAnswer[] = new Array(flat.length)
  let corrected = 0
  let unchecked = 0
  await pool(
    markChunks.map((chunk) => async () => {
      touch(chunk, { busy: true })
      const replies = await chunked(chunk, async (part) => (await paid(worst.scheme, () => examScheme({ ...base, count, section: { title: '', instructions: '', first: part[0].number }, questions: part.map((item) => item.question) }, signal))).answers)
      chunk.forEach((item, i) => (answers[item.number - 1] = replies[i]))
      progress.done++
      emit()
      // 4. The check. It is a second look, so a failure of any kind leaves the answers as they were and says so, and does not fail the paper.
      // A few questions at a time and all at once, since the checker writes out its own working and is slow.
      const groups: (typeof chunk)[] = []
      for (let i = 0; i < chunk.length; i += EXAM_LIMITS.checkQuestions) groups.push(chunk.slice(i, i + EXAM_LIMITS.checkQuestions))
      await Promise.all(
        groups.map(async (group) => {
          try {
            const checked = await chunked(
              group,
              async (part) => {
                const reply = await paid(worst.check, () => examCheck({ ...base, count, section: { title: '', instructions: '', first: part[0].number }, questions: part.map((item) => item.question), answers: part.map((item) => answers[item.number - 1]) }, signal))
                return reply.answers.map((answer, i) => ({ answer, fixed: reply.fixed[i] === true }))
              },
              attemptCheck,
            )
            group.forEach((item, i) => {
              answers[item.number - 1] = checked[i].answer
              if (checked[i].fixed) corrected++
            })
          } catch (err) {
            if (err instanceof DOMException && err.name === 'AbortError') throw err
            unchecked += group.length
          }
        }),
      )
      // The LaTeX of the answers, now that they are checked.
      const mendedAnswers = await mendAnswers(chunk.map((item) => answers[item.number - 1]))
      chunk.forEach((item, i) => (answers[item.number - 1] = mendedAnswers[i]))
      progress.done++
      touch(chunk, { busy: false, marked: true })
    }),
  )

  // The titles and instructions are the last texts to have their LaTeX looked at.
  const planTexts = await mend([plan.title, plan.course, ...plan.instructions, ...plan.sections.flatMap((s) => [s.title, s.instructions])])
  let planAt = 0
  const nextPlan = () => planTexts[planAt++]
  const title = nextPlan()
  const course = nextPlan()
  const instructions = plan.instructions.map(() => nextPlan())
  const sectionTexts = plan.sections.map(() => ({ title: nextPlan(), instructions: nextPlan() }))

  // A question whose answer could not be made right is left out too, with the same care that the paper is never emptied.
  const flaws: string[] = [...invalid]
  for (const item of flat) {
    const flaw = answers[item.number - 1]?.flaw
    if (flaw) {
      flaws.push(`Question ${item.number}: ${flaw}`)
      dropped.add(item.number)
    }
  }
  if (dropped.size >= items.length) dropped.clear()
  const kept = (s: number, i: number) => !dropped.has(items.find((item) => item.section === s && item.index === i)!.number)

  // The paper: the plan's shape, the written questions and the answers put back with them.
  const paper: ExamPaper = {
    title,
    course,
    durationMinutes: plan.durationMinutes,
    instructions,
    targetMarks: planMarks(plan),
    sections: plan.sections
      .map((section, s) => {
        const questions = written[s]
          .map((q, i) => ({ q, i }))
          .filter(({ i }) => kept(s, i))
          .map(({ q, i }) => {
            const number = items.find((item) => item.section === s && item.index === i)!.number
            const answer = answers[number - 1]
            return { ...q, answer: answer?.answer ?? '', parts: q.parts.map((p, n) => ({ ...p, answer: answer?.parts[n] ?? '' })) }
          })
        // A choice between questions only counts while there are more questions than the candidate answers.
        return { title: sectionTexts[s].title, instructions: sectionTexts[s].instructions, ...(section.choose && section.choose < questions.length ? { choose: section.choose } : {}), questions }
      })
      .filter((section) => section.questions.length),
  }
  // The total the AI aimed for is what is left once questions are taken out, so the page does not say the paper missed it.
  if (dropped.size) paper.targetMarks = paperMarks(paper)
  progress.phase = 'done'
  progress.done = progress.total
  emit()
  return { paper, count, reused: reusedQuestions(paper, documents.filter((d) => d.kind === 'past').map((d) => d.text).join(' ')), flaws, corrected, unchecked, rewritten, unvalidated, removed: dropped.size, latexFixed, latexLeft: paperTexts(paper).filter((t) => latexState(t).broken).length, spentGbp: spent / USD_PER_GBP }
}
