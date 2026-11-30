import { MODE_IDS, type ExamAnswer, type ExamDocKind, type ExamDocument, type ExamPaperRequest, type ExamPlanQuestion, type TutorRequest, type TeachTurn, type AnnotateRequest, type GenerateOptions, type MetaphorRequest, type ModeId } from '../shared/types.js'
import { stripUnsafe } from '../shared/sanitize.js'
import { polishValue } from './polish.js'
import { examSubjectId } from '../shared/examSubjects.js'
import { EXAM_LIMITS, EXAM_MAX_CHUNK_QUESTIONS, EXAM_MAX_DOCUMENTS, reusedQuestions, schemeTokens, writeTokens } from '../shared/exam.js'
import { isPicture, KNOWN_TEXT_CHARS, PICTURES_BODY_CHARS, PICTURES_PER_REQUEST } from '../shared/pictures.js'
import { isTutorImage, isTutorSubject, TUTOR_BODY_CHARS, TUTOR_HISTORY } from '../shared/tutor.js'
import { guardRequest, spendCheatsheetRun } from './guard.js'
import { normalizeAnnotations, normalizeCheatExtract, normalizeCheatOrganize, normalizeContent, examQuestionFrom, normalizeExamAnswers, normalizeExamChecks, normalizeExamPlan, normalizeExamValidity, normalizeExamQuestions, normalizeExamReply, normalizeMetaphors, normalizePictures, normalizeTeach, normalizeTitle, normalizeTutor, normalizeTypeset } from './normalize.js'
import { buildAnnotatePrompt, buildCheatExtractPrompt, buildCheatOrganizePrompt, buildExamCheckPrompt, buildExamPlanPrompt, buildExamPrompt, buildExamValidatePrompt, buildExamSchemePrompt, buildExamWritePrompt, buildMetaphorPrompt, buildPicturesPrompt, buildTeachPrompt, buildTutorPrompt, buildTypesetPrompt, buildUserPrompt, CHEAT_SYSTEM, CHEAT_TYPESET_SYSTEM, EXAM_CHECK_SYSTEM, POLISH_SYSTEM, EXAM_SCHEME_SYSTEM, EXAM_SYSTEM, EXAM_TYPESET_SYSTEM, EXAM_VALIDATE_SYSTEM, EXAM_WRITE_SYSTEM, PICTURES_SYSTEM, SYSTEM_PROMPT, TEACH_SYSTEM, TUTOR_SYSTEM } from './prompts.js'
import { attemptMsFor, chatJson, extractJson, forLabel, isPinned, ProviderError, providerChain } from './provider.js'
import { assessWatch, confirmedWatch, quietWatch } from './tutorWatch.js'
import { checkAllowance, claimGuestTrial, releaseGuestTrial } from './usage.js'

const MIN_NOTES = 50
const MAX_NOTES = 60_000
/**
 * The most notes text one game request sends. Longer notes are sampled evenly instead of cut off (see condenseNotes),
 * which keeps the whole of a long lecture represented. Input tokens are billed on every request, and 16,000
 * characters is plenty to write 10 to 30 items from.
 */
const GAME_NOTES_CHARS = 16_000
const MAX_BODY = 400_000
const MAX_INSTRUCTIONS = 1_000
/** One cheat sheet batch: enough slides to be worth a request, small enough to answer inside the time limit. */
const CHEAT_BATCH_CHARS = 24_000
const CHEAT_SLIDE_CHARS = 3_000
/** The format check reads this many lines at a time, each cut to this length (an entry is at most 420 characters). */
const CHEAT_LATEX_TEXTS = 12
const CHEAT_LATEX_CHARS = 600
/** A practice paper reads more of the notes than a game does, since it should cover the whole course. */
const EXAM_NOTES_CHARS = 24_000
/** The most text from added documents (past papers, a specification, notes) one request carries, shared between up to ten. */
const EXAM_DOCUMENT_CHARS = 40_000
/** The most papers one exam can have (Paper 1, Paper 2...). */
const EXAM_MAX_PARTS = 4

// Everything a client sends is cleaned here as well, since the server cannot assume the browser did it.
const clean = (v: unknown, max: number) => stripUnsafe(String(v ?? '')).replace(/\s+/g, ' ').trim().slice(0, max)

/** Like clean, but keeps line breaks, which show where a past paper's questions and parts begin. */
const cleanLines = (v: unknown, max: number) =>
  stripUnsafe(String(v ?? ''))
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t\f\v]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, max)

const COUNT_LIMITS: Partial<Record<ModeId, [min: number, max: number, fallback: number]>> = {
  flashcards: [3, 25, 10],
  layered: [3, 25, 8],
  match: [4, 12, 6],
  quiz: [3, 30, 10],
  speed: [10, 30, 20],
  aim: [10, 30, 20],
  cram: [10, 30, 20],
  jeopardy: [2, 4, 3],
  fusion: [4, 20, 10],
}

/**
 * Notes over `max` characters are cut to evenly spaced 1,500 character pieces from start to end, so that a long
 * lecture is covered throughout, not just at the start.
 */
export function condenseNotes(notes: string, max: number): string {
  if (notes.length <= max) return notes
  const piece = 1_500
  const pieces = Math.max(2, Math.floor(max / piece))
  const step = (notes.length - piece) / (pieces - 1)
  const out: string[] = []
  for (let i = 0; i < pieces; i++) {
    let start = Math.round(i * step)
    // Begin on a word boundary where there is one close by.
    const space = notes.indexOf(' ', start)
    if (start > 0 && space !== -1 && space - start < 40) start = space + 1
    out.push(notes.slice(start, start + piece))
  }
  return out.join(' ... ')
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

function resolveOptions(mode: ModeId, raw: GenerateOptions = {}): Required<GenerateOptions> {
  const [min, max, fallback] = COUNT_LIMITS[mode] ?? [1, 1, 1]
  const count = Number.isFinite(raw.count) ? Math.min(max, Math.max(min, Math.round(raw.count!))) : fallback
  const difficulty = raw.difficulty && ['easy', 'medium', 'hard'].includes(raw.difficulty) ? raw.difficulty : 'medium'
  const detail = raw.detail && ['brief', 'standard', 'detailed'].includes(raw.detail) ? raw.detail : 'standard'
  return { count, difficulty, detail }
}

/**
 * How long a provider has to answer before the next one in the chain starts alongside it. Free hosts swing from
 * 2 s to 30 s+ on the same request (measured), so waiting for each in turn often runs out the clock.
 */
const HEDGE_MS = 12_000

/**
 * Ask the providers in order, and take the first usable answer. A provider that fails hands over at once; one that
 * is slow gets company after HEDGE_MS. Whoever is still working when an answer arrives is cancelled.
 */
async function askJson(system: string, user: string, parse: (data: unknown) => unknown, label = 'other', userId?: string, images: string[] = [], deadline = Date.now() + 55_000) {
  // What every request made for this answer takes from an allowance, so a caller can add it up.
  const spend = { usd: 0 }
  // Only providers that can read pictures are asked about one.
  const providers = providerChain().filter((p) => !images.length || p.vision)
  // A task whose model was chosen by measuring it asks only the provider it was chosen on, so a slow answer is not
  // hedged by whatever model another provider's free router picks.
  const chain = (isPinned(label) ? providers.slice(0, 1) : providers).map((p) => forLabel(p, label))
  if (!chain.length) throw new ProviderError('No AI provider that can read pictures is set up.', 503)
  // One budget for every provider tried, since the serverless function stops at 60 seconds.
  const finished = new AbortController()

  /** One provider, retried once if its reply is not usable JSON. */
  async function ask(provider: (typeof chain)[number]) {
    let retried = false
    for (;;) {
      try {
        const data = extractJson(await chatJson(provider, system, user, deadline, attemptMsFor(label), finished.signal, { label, userId, images, spend }))
        return { data, parsed: parse(data), provider: provider.name, get costUsd() { return spend.usd } }
      } catch (err) {
        const retriable = err instanceof ProviderError && !err.rejected && (err.status === 502 || err.message.includes('JSON') || err.message.includes('usable'))
        if (!retriable || retried || finished.signal.aborted) throw err
        retried = true
      }
    }
  }

  return new Promise<Awaited<ReturnType<typeof ask>>>((resolve, reject) => {
    let next = 0
    let running = 0
    let settled = false
    let lastError: unknown
    let timer: ReturnType<typeof setTimeout> | undefined

    function start() {
      clearTimeout(timer)
      if (settled || next >= chain.length) return
      const provider = chain[next++]
      running++
      ask(provider).then(
        (result) => {
          if (settled) return
          settled = true
          clearTimeout(timer)
          finished.abort()
          resolve(result)
        },
        (err) => {
          running--
          if (settled) return
          lastError = err
          if (next < chain.length) {
            console.error(`AI provider "${provider.name}" failed, trying "${chain[next].name}" instead. ${err instanceof Error ? err.message : err}`)
            start()
          } else if (!running) {
            settled = true
            clearTimeout(timer)
            reject(lastError)
          }
        },
      )
      if (next < chain.length) timer = setTimeout(start, HEDGE_MS)
    }
    start()
  })
}

/** The final check runs only if the answer came back quickly, since the serverless function stops at 60 seconds, and gets this long itself. */
const POLISH_START_BY_MS = 28_000
const POLISH_MS = 16_000

/**
 * The last quick look at a finished answer, on the free hosted Qwen: the lines of it that look wrong (a box where a symbol belongs, a LaTeX
 * command outside dollar signs) are mended in place (see polish.ts). An answer with nothing wrong costs nothing, and one the check cannot
 * reach is returned as it was.
 */
async function polished<T>(value: T, userId: string | undefined, startedAt: number): Promise<T> {
  if (Date.now() - startedAt > POLISH_START_BY_MS) return value
  try {
    await polishValue(value, async (texts) => {
      const result = await askJson(POLISH_SYSTEM, buildTypesetPrompt(texts), (data) => normalizeTypeset(data, texts.length), 'polish', userId, [], Date.now() + POLISH_MS)
      return result.parsed as string[]
    })
  } catch {
    // Never worth failing an answer for.
  }
  return value
}

export async function handleGenerateRequest(request: Request): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405)
  const startedAt = Date.now()

  // Cheat sheets for long courses take many requests, so they are counted separately (see guard.ts).
  const kindHeader = request.headers.get('x-noodle-kind')
  const bucket = kindHeader === 'cheatsheet' ? 'cheatsheet' : kindHeader === 'teach' ? 'teach' : kindHeader === 'tutor' ? 'tutor' : kindHeader === 'pictures' ? 'pictures' : kindHeader === 'exam' ? 'exam' : 'general'
  const guard = await guardRequest(request, process.env, bucket)
  if (!guard.ok) return json({ error: guard.error }, guard.status)

  // Guests have a lifetime trial of 50p, and signed-in accounts have £5 for life.
  const allowance = await checkAllowance(request, guard.userId)
  if (!allowance.ok) return json({ error: allowance.error }, allowance.status)

  let body: Record<string, unknown>
  try {
    const text = await request.text()
    if (text.length > (bucket === 'tutor' ? TUTOR_BODY_CHARS : bucket === 'pictures' ? PICTURES_BODY_CHARS : MAX_BODY)) return json({ error: 'That request is too large.' }, 413)
    body = JSON.parse(text) as Record<string, unknown>
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object')
  } catch {
    return json({ error: 'Request body must be JSON.' }, 400)
  }

  // The cheat sheet allowance is only for cheat sheets.
  if (bucket === 'cheatsheet' && body.kind !== 'cheatsheet') return json({ error: 'Wrong request kind.' }, 400)
  // Likewise the Teach Noodly allowance.
  if (bucket === 'teach' && body.kind !== 'teach') return json({ error: 'Wrong request kind.' }, 400)
  // And the personal tutor's, which is also the only kind that may carry pictures.
  if ((bucket === 'tutor') !== (body.kind === 'tutor')) return json({ error: 'Wrong request kind.' }, 400)
  // Practice papers are written in about ten short requests, so they have an allowance of their own.
  if ((bucket === 'exam') !== (body.kind === 'exampaper')) return json({ error: 'Wrong request kind.' }, 400)
  // Reading pictures has its own allowance, and is the only other kind that may carry them.
  if ((bucket === 'pictures') !== (body.kind === 'readpictures')) return json({ error: 'Wrong request kind.' }, 400)

  const guestLease = allowance.guest && guard.userId ? await claimGuestTrial(guard.userId) : null
  if (allowance.guest && !guestLease) return json({ error: 'The guest trial is busy or unavailable. Wait a moment and try again, or sign in with Google for your own allowance.' }, 429)
  try {
    if (body.kind === 'cheatsheet') {
      // Every request has to belong to a run this account started, so cheat sheet requests cannot be made without one.
      if (!(await spendCheatsheetRun(request, body.runId))) {
        return json({ error: 'This cheat sheet could not be continued. Start it again from the cheat sheet page.' }, 403)
      }
      if (body.stage === 'latex') {
        const texts = (Array.isArray(body.texts) ? body.texts : []).slice(0, CHEAT_LATEX_TEXTS + 1).map((t) => clean(t, CHEAT_LATEX_CHARS))
        if (!texts.length || texts.some((t) => !t)) return json({ error: 'There is no text to check.' }, 400)
        if (texts.length > CHEAT_LATEX_TEXTS) return json({ error: 'Send fewer lines at a time.' }, 413)
        const result = await askJson(CHEAT_TYPESET_SYSTEM, buildTypesetPrompt(texts), (data) => normalizeTypeset(data, texts.length), 'cheatsheet-latex', guard.userId)
        return json({ texts: result.parsed, provider: result.provider, costUsd: result.costUsd })
      }
      if (body.stage === 'organize') {
        const topics = (Array.isArray(body.topics) ? body.topics : [])
          .slice(0, 400)
          .map((t) => t as { title?: unknown; count?: unknown; firstSlide?: unknown })
          .map((t) => ({ title: clean(t.title, 80), count: Math.max(1, Math.min(999, Math.round(Number(t.count) || 1))), firstSlide: Math.max(1, Math.round(Number(t.firstSlide) || 1)) }))
          .filter((t) => t.title)
        if (topics.length < 2) return json({ error: 'There are not enough topics to organise.' }, 400)
        const maxSections = Math.max(3, Math.min(30, Math.round(Number(body.maxSections) || 12)))
        const result = await askJson(CHEAT_SYSTEM, buildCheatOrganizePrompt({ stage: 'organize', topics, maxSections }), normalizeCheatOrganize, 'cheatsheet-organize', guard.userId)
        const organized = result.parsed as ReturnType<typeof normalizeCheatOrganize>
        return json({ ...organized, provider: result.provider })
      }
      const slides = (Array.isArray(body.slides) ? body.slides : [])
        .map((s) => s as { index?: unknown; text?: unknown })
        .map((s) => ({ index: Number(s.index), text: clean(s.text, CHEAT_SLIDE_CHARS) }))
        .filter((s) => Number.isInteger(s.index) && s.index > 0 && s.text)
        .slice(0, 80)
      if (!slides.length) return json({ error: 'Those slides have no text to read.' }, 400)
      if (slides.reduce((n, s) => n + s.text.length, 0) > CHEAT_BATCH_CHARS) return json({ error: 'That batch of slides is too long. Send fewer at a time.' }, 413)
      const result = await askJson(CHEAT_SYSTEM, buildCheatExtractPrompt({ stage: 'extract', slides }), (data) => normalizeCheatExtract(data, slides.map((s) => s.index)), 'cheatsheet', guard.userId)
      const extracted = result.parsed as ReturnType<typeof normalizeCheatExtract>
      return json({ ...extracted, provider: result.provider })
    }

    if (body.kind === 'readpictures') {
      const submitted = Array.isArray(body.pictures) ? body.pictures : []
      if (!submitted.length || submitted.length > PICTURES_PER_REQUEST) return json({ error: `Send between 1 and ${PICTURES_PER_REQUEST} pictures at a time.` }, 400)
      const pictures = submitted.map((p) => p as { page?: unknown; image?: unknown; known?: unknown }).map((p) => ({ page: Math.round(Number(p.page)), image: p.image, known: cleanLines(p.known, KNOWN_TEXT_CHARS) }))
      if (pictures.some((p) => !Number.isInteger(p.page) || p.page < 1 || !isPicture(p.image))) return json({ error: 'One of those pictures could not be read. Try the file again.' }, 400)
      const images = pictures.map((p) => p.image as string)
      const result = await askJson(PICTURES_SYSTEM, buildPicturesPrompt({ pictures }), (data) => normalizePictures(data, pictures.map((p) => p.page)), 'readpictures', guard.userId, images)
      return json({ pages: result.parsed, provider: result.provider })
    }

    if (body.kind === 'exampaper') {
      const stage = (['plan', 'write', 'scheme', 'check', 'latex', 'validate'] as const).find((s) => s === body.stage) ?? 'whole'
      const limits = EXAM_LIMITS

      // The LaTeX check reads only the texts it is sent, so it needs no notes or documents.
      if (stage === 'latex') {
        const texts = (Array.isArray(body.texts) ? body.texts : []).slice(0, limits.latexTexts + 1).map((t) => cleanLines(t, 1_600))
        if (!texts.length || texts.some((t) => !t)) return json({ error: 'There is no text to check.' }, 400)
        if (texts.length > limits.latexTexts) return json({ error: 'Send fewer texts at a time.' }, 413)
        const result = await askJson(EXAM_TYPESET_SYSTEM, buildTypesetPrompt(texts), (data) => normalizeTypeset(data, texts.length), 'exampaper-latex', guard.userId)
        return json({ texts: result.parsed, provider: result.provider, costUsd: result.costUsd })
      }

      // How much of the documents and notes each step reads. The small steps read less, which keeps one paper, its
      // questions and its mark scheme, under the cost ceiling in EXAM_LIMITS.
      const docChars = stage === 'plan' ? limits.planDocChars : stage === 'write' ? limits.writeDocChars : stage === 'scheme' || stage === 'check' || stage === 'validate' ? 0 : EXAM_DOCUMENT_CHARS
      const noteChars = stage === 'plan' ? limits.planNotesChars : stage === 'write' ? limits.writeNotesChars : stage === 'scheme' ? limits.schemeNotesChars : stage === 'check' || stage === 'validate' ? limits.checkNotesChars : EXAM_NOTES_CHARS

      const submitted = (Array.isArray(body.documents) ? body.documents : []).slice(0, EXAM_MAX_DOCUMENTS).map((d) => d as { name?: unknown; kind?: unknown; text?: unknown })
      // The documents share the space equally, so a long one cannot push the others out.
      const share = Math.floor(docChars / Math.max(1, submitted.length))
      const documents = submitted
        .map<ExamDocument>((d) => ({
          name: clean(d.name, 80) || 'Document',
          kind: (['past', 'spec', 'notes'] as ExamDocKind[]).find((k) => k === d.kind) ?? 'past',
          text: cleanLines(d.text, share),
        }))
        .filter((d) => d.text.length >= 100)
      if (stage !== 'scheme' && stage !== 'check' && stage !== 'validate' && !documents.length) return json({ error: 'Add a document first. The ones you added have no readable text.' }, 400)
      const notes = clean(body.notes, MAX_NOTES)
      if (notes.length < MIN_NOTES) return json({ error: `Add a bit more to your notes (at least ${MIN_NOTES} characters).` }, 400)
      const req: ExamPaperRequest = {
        notes: condenseNotes(notes, noteChars),
        documents: stage === 'scheme' || stage === 'check' || stage === 'validate' ? [] : documents,
        focus: clean(body.focus, 300) || undefined,
        subject: examSubjectId(body.subject),
        part: Math.max(1, Math.min(EXAM_MAX_PARTS, Math.round(Number(body.part)) || 1)),
        count: Number.isFinite(Number(body.count)) && Number(body.count) >= 1 ? Math.min(EXAM_MAX_PARTS, Math.round(Number(body.count))) : undefined,
        // What the earlier papers asked, as short lines, so this one does not repeat them.
        earlier: (Array.isArray(body.earlier) ? body.earlier : []).slice(0, 80).map((q) => clean(q, 140)).filter(Boolean),
        stage,
      }
      const pastText = documents.filter((d) => d.kind === 'past').map((d) => d.text).join(' ')

      if (stage === 'plan') {
        const result = await askJson(EXAM_SYSTEM, buildExamPlanPrompt(req), normalizeExamPlan, 'exampaper-plan', guard.userId)
        const { plan, count } = result.parsed as ReturnType<typeof normalizeExamPlan>
        return json({ plan, count: req.count ?? count, provider: result.provider, costUsd: result.costUsd })
      }

      if (stage === 'write') {
        const section = (body.section ?? {}) as { title?: unknown; instructions?: unknown; first?: unknown }
        req.section = { title: clean(section.title, 80), instructions: clean(section.instructions, 300), first: Math.max(1, Math.min(200, Math.round(Number(section.first)) || 1)) }
        req.planned = (Array.isArray(body.planned) ? body.planned : [])
          .slice(0, EXAM_MAX_CHUNK_QUESTIONS + 1)
          .map((q) => q as { kind?: unknown; marks?: unknown; parts?: unknown; topic?: unknown; options?: unknown })
          .map<ExamPlanQuestion>((q) => ({
            kind: clean(q.kind, 40) || 'short answer',
            marks: Math.max(1, Math.min(50, Math.round(Number(q.marks)) || 1)),
            parts: (Array.isArray(q.parts) ? q.parts : []).slice(0, 10).map((m) => Math.max(1, Math.min(50, Math.round(Number(m)) || 1))),
            topic: clean(q.topic, 200),
            options: q.options === true,
          }))
        if (!req.planned.length) return json({ error: 'There are no questions to write.' }, 400)
        // Each request writes only a few questions, so that it is quick and its cost is bounded.
        if (req.planned.length > EXAM_MAX_CHUNK_QUESTIONS || req.planned.reduce((n, q) => n + writeTokens(q), 0) > limits.writeBudget * 1.4) return json({ error: 'Send fewer questions at a time.' }, 413)
        const planned = req.planned
        const result = await askJson(EXAM_WRITE_SYSTEM, buildExamWritePrompt(req), (data) => normalizeExamQuestions(data, planned), 'exampaper-write', guard.userId)
        return json({ questions: result.parsed, provider: result.provider, costUsd: result.costUsd })
      }

      if (stage === 'validate') {
        const first = (body.section ?? {}) as { first?: unknown }
        req.section = { title: '', instructions: '', first: Math.max(1, Math.min(200, Math.round(Number(first.first)) || 1)) }
        const questions = (Array.isArray(body.questions) ? body.questions : []).slice(0, limits.checkQuestions + 1).map(examQuestionFrom).filter((q) => q.text)
        if (!questions.length) return json({ error: 'There are no questions to check.' }, 400)
        if (questions.length > limits.checkQuestions || questions.reduce((n, q) => n + schemeTokens(q), 0) > limits.schemeBudget * 1.7) return json({ error: 'Send fewer questions at a time.' }, 413)
        req.questions = questions
        const result = await askJson(EXAM_VALIDATE_SYSTEM, buildExamValidatePrompt(req), (data) => normalizeExamValidity(data, questions), 'exampaper-validate', guard.userId)
        const checked = result.parsed as ReturnType<typeof normalizeExamValidity>
        return json({ questions: checked.questions, fixed: checked.fixed, problems: checked.problems, provider: result.provider, costUsd: result.costUsd })
      }

      if (stage === 'check') {
        const first = (body.section ?? {}) as { first?: unknown }
        req.section = { title: '', instructions: '', first: Math.max(1, Math.min(200, Math.round(Number(first.first)) || 1)) }
        const submittedAnswers = (Array.isArray(body.answers) ? body.answers : []).slice(0, limits.checkQuestions + 1).map((a) => a as { answer?: unknown; parts?: unknown; flaw?: unknown })
        // A question and its answer travel together, so one dropped for having no text takes its answer with it.
        const pairs = (Array.isArray(body.questions) ? body.questions : [])
          .slice(0, limits.checkQuestions + 1)
          .map((q, i) => ({ question: examQuestionFrom(q), given: submittedAnswers[i] }))
          .filter((p) => p.question.text && p.given)
        if (!pairs.length) return json({ error: 'There are no answers to check.' }, 400)
        const questions = pairs.map((p) => p.question)
        const current = pairs.map<ExamAnswer>((p) => ({
          answer: cleanLines(p.given.answer, 1_600),
          parts: (Array.isArray(p.given.parts) ? p.given.parts : []).slice(0, 10).map((x) => cleanLines(x, 1_600)),
          ...(clean(p.given.flaw, 200) ? { flaw: clean(p.given.flaw, 200) } : {}),
        }))
        if (questions.length > limits.checkQuestions || questions.reduce((n, q) => n + schemeTokens(q), 0) > limits.schemeBudget * 1.7) return json({ error: 'Send fewer questions at a time.' }, 413)
        req.questions = questions
        req.answers = current
        const result = await askJson(EXAM_CHECK_SYSTEM, buildExamCheckPrompt(req), (data) => normalizeExamChecks(data, questions, current), 'exampaper-check', guard.userId)
        const checked = result.parsed as ReturnType<typeof normalizeExamChecks>
        return json({ answers: checked.answers, fixed: checked.fixed, provider: result.provider, costUsd: result.costUsd })
      }

      if (stage === 'scheme') {
        const first = (body.section ?? {}) as { first?: unknown }
        req.section = { title: '', instructions: '', first: Math.max(1, Math.min(200, Math.round(Number(first.first)) || 1)) }
        const questions = (Array.isArray(body.questions) ? body.questions : []).slice(0, EXAM_MAX_CHUNK_QUESTIONS + 1).map(examQuestionFrom).filter((q) => q.text)
        if (!questions.length) return json({ error: 'There are no questions to write answers for.' }, 400)
        if (questions.length > EXAM_MAX_CHUNK_QUESTIONS || questions.reduce((n, q) => n + schemeTokens(q), 0) > limits.schemeBudget * 1.4) return json({ error: 'Send fewer questions at a time.' }, 413)
        req.questions = questions
        const result = await askJson(EXAM_SCHEME_SYSTEM, buildExamSchemePrompt(req), (data) => normalizeExamAnswers(data, questions), 'exampaper-scheme', guard.userId)
        return json({ answers: result.parsed, provider: result.provider, costUsd: result.costUsd })
      }

      const result = await askJson(EXAM_SYSTEM, buildExamPrompt(req), normalizeExamReply, 'exampaper', guard.userId)
      const { paper, count } = result.parsed as ReturnType<typeof normalizeExamReply>
      return json({ paper, count: req.count ?? count, reused: reusedQuestions(paper, pastText), provider: result.provider })
    }

    if (body.kind === 'metaphor') {
      const req: MetaphorRequest = {
        concept: String(body.concept ?? '').trim().slice(0, 300),
        explanation: typeof body.explanation === 'string' ? body.explanation.slice(0, 2_000) : undefined,
        interests: Array.isArray(body.interests) ? body.interests.slice(0, 5).map((i) => String(i).slice(0, 60)).filter(Boolean) : [],
      }
      if (!req.concept) return json({ error: 'Tell Noodly which concept is confusing.' }, 400)
      const result = await askJson(SYSTEM_PROMPT, buildMetaphorPrompt(req), normalizeMetaphors, 'metaphor', guard.userId)
      return json({ metaphors: await polished(result.parsed, guard.userId, startedAt), provider: result.provider })
    }

    if (body.kind === 'teach') {
      const turns = (Array.isArray(body.turns) ? body.turns : [])
        .slice(-14)
        .map((t) => t as { role?: unknown; text?: unknown })
        .map<TeachTurn>((t) => ({ role: t.role === 'noodly' ? 'noodly' : 'you', text: clean(t.text, 1_500) }))
        .filter((t) => t.text)
      const concept = clean(body.concept, 200)
      const notes = clean(body.notes, 24_000)
      if (!concept) return json({ error: 'Pick a concept to teach first.' }, 400)
      if (notes.length < MIN_NOTES) return json({ error: `Add a bit more to your notes (at least ${MIN_NOTES} characters).` }, 400)
      if (turns[turns.length - 1]?.role !== 'you') return json({ error: 'Explain the concept first, then Noodly can ask about it.' }, 400)
      const wrapUp = body.wrapUp === true
      const result = await askJson(TEACH_SYSTEM, buildTeachPrompt({ concept, notes, turns, wrapUp }), (data) => normalizeTeach(data, wrapUp), 'teach', guard.userId)
      return json({ ...(await polished(result.parsed as object, guard.userId, startedAt)), provider: result.provider })
    }

    if (body.kind === 'tutor') {
      if (!isTutorImage(body.question)) return json({ error: 'Paste a picture of the question first.' }, 400)
      if (body.work !== undefined && !isTutorImage(body.work)) return json({ error: 'That picture of your working could not be read.' }, 400)
      const req: TutorRequest = {
        subject: isTutorSubject(body.subject) ? body.subject : 'general',
        question: body.question,
        work: typeof body.work === 'string' ? body.work : undefined,
        hints: (Array.isArray(body.hints) ? body.hints : []).slice(-TUTOR_HISTORY).map((h) => clean(h, 700)).filter(Boolean),
        watch: body.watch === true && body.answer !== true,
        answer: body.answer === true,
      }
      // Looking over the shoulder of an empty board has nothing to look at, so it costs nothing.
      if (req.watch && !req.work) return json({ ok: true, read: '', progress: '', hint: '', solved: false, offTrack: false, provider: 'none' })
      const images = req.work ? [req.question, req.work] : [req.question]
      if (req.watch) {
        // A second blind reading must corroborate the first, within one request deadline.
        const deadline = Date.now() + 50_000
        try {
          const first = await askJson(TUTOR_SYSTEM, buildTutorPrompt(req), assessWatch, 'tutor-watch', guard.userId, images, deadline)
          const candidate = first.parsed as ReturnType<typeof assessWatch>
          if (!candidate.reply.offTrack || deadline - Date.now() < 8_000) return json({ ...quietWatch, provider: first.provider })
          const second = await askJson(TUTOR_SYSTEM, buildTutorPrompt({ ...req, hints: [] }), assessWatch, 'tutor-watch', guard.userId, images, deadline)
          return json({ ...confirmedWatch(candidate, second.parsed as ReturnType<typeof assessWatch>), provider: second.provider })
        } catch {
          // Automatic help is optional. Failed verification must never become an accusation.
          return json({ ...quietWatch, provider: 'none' })
        }
      }
      const result = await askJson(TUTOR_SYSTEM, buildTutorPrompt(req), (data) => {
        const reply = normalizeTutor(data, req.answer ? 'answer' : req.watch ? 'watch' : 'hint')
        return req.work ? reply : { ...reply, progress: '', solved: false, offTrack: false }
      }, 'tutor', guard.userId, images)
      return json({ ...(result.parsed as object), provider: result.provider })
    }

    if (body.kind === 'annotate') {
      const opts = (body.options ?? {}) as { detail?: string; level?: string }
      const req: AnnotateRequest = {
        options: {
          detail: (['brief', 'standard', 'thorough'] as const).find((d) => d === opts.detail) ?? 'standard',
          level: (['simple', 'standard', 'advanced'] as const).find((l) => l === opts.level) ?? 'standard',
        },
        slides: (Array.isArray(body.slides) ? body.slides : [])
          .map((s) => s as { index?: unknown; text?: unknown; textbook?: unknown; transcript?: unknown })
          .map((s) => ({
            index: Number(s.index),
            text: clean(s.text, 900),
            textbook: (Array.isArray(s.textbook) ? s.textbook : [])
              .map((b) => b as { page?: unknown; text?: unknown })
              .map((b) => ({ page: Number(b.page), text: clean(b.text, 700) }))
              .filter((b) => Number.isInteger(b.page) && b.text)
              .slice(0, 3),
            transcript: clean(s.transcript, 900) || undefined,
          }))
          .filter((s) => Number.isInteger(s.index) && s.text)
          .slice(0, 20),
      }
      if (!req.slides.length) return json({ error: 'Those slides have no text to annotate.' }, 400)
      const result = await askJson(SYSTEM_PROMPT, buildAnnotatePrompt(req), (data) => normalizeAnnotations(data, req.slides.map((s) => s.index)), 'annotate', guard.userId)
      const { slides, skipped } = result.parsed as ReturnType<typeof normalizeAnnotations>
      return json({ slides: await polished(slides, guard.userId, startedAt), skipped, provider: result.provider })
    }

    const mode = body.mode as ModeId
    if (!MODE_IDS.includes(mode)) return json({ error: `Unknown mode "${String(body.mode)}".` }, 400)

    const notes = clean(body.notes, MAX_NOTES)
    if (notes.length < MIN_NOTES) return json({ error: `Add a bit more to your notes (at least ${MIN_NOTES} characters).` }, 400)
    const options = resolveOptions(mode, body.options as GenerateOptions)
    const instructions = typeof body.instructions === 'string' ? stripUnsafe(body.instructions).trim().slice(0, MAX_INSTRUCTIONS) : undefined

    const result = await askJson(SYSTEM_PROMPT, buildUserPrompt(mode, condenseNotes(notes.slice(0, MAX_NOTES), GAME_NOTES_CHARS), options, instructions), (data) =>
      normalizeContent(mode, data),
      mode,
      guard.userId,
    )
    return json({ title: normalizeTitle(result.data), content: await polished(result.parsed, guard.userId, startedAt), provider: result.provider })
  } catch (err) {
    if (err instanceof ProviderError) return json({ error: err.message }, err.status)
    console.error('[generate] unexpected error', err)
    return json({ error: 'Something went wrong while generating. Try again.' }, 500)
  } finally {
    if (guestLease) await releaseGuestTrial(guestLease)
  }
}
