import { supabase } from './supabase'
import type { ReadPicturesRequest, ReadPicturesResponse } from '../../shared/pictures'
import type { AnnotateRequest, CheatExtractRequest, CheatLatexResponse, ExamPaperRequest, ExamCheckResponse, ExamLatexResponse, ExamPaperResponse, ExamPlanResponse, ExamSchemeResponse, ExamValidateResponse, ExamWriteResponse, CheatOrganizeRequest, CheatSection, GenerateRequest, GenerateResponse, Metaphor, MetaphorRequest, ModeId, SlideNotes, TeachReply, TeachRequest, TutorReply, TutorRequest } from '../../shared/types'

/** A failed request, with the HTTP status so callers can tell "slow down" (429) from a real failure. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

async function post<T>(body: unknown, signal?: AbortSignal, headers: Record<string, string> = {}): Promise<T> {
  // The server only answers visitors with a Supabase session (guests have an anonymous one).
  const token = supabase ? (await supabase.auth.getSession().catch(() => null))?.data.session?.access_token : undefined
  let response: Response
  try {
    response = await fetch('/api/generate', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
      signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new Error('Could not reach Noodle. Check your connection and try again.')
  }
  const data = (await response.json().catch(() => ({}))) as { error?: string }
  if (!response.ok) throw new ApiError(data.error || `Generation failed (${response.status}). Try again.`, response.status)
  return data as T
}

export function generate<M extends ModeId>(request: GenerateRequest & { mode: M }, signal?: AbortSignal) {
  return post<GenerateResponse<M>>(request, signal)
}

export async function getMetaphors(request: MetaphorRequest, signal?: AbortSignal) {
  const data = await post<{ metaphors: Metaphor[] }>({ kind: 'metaphor', ...request }, signal)
  return data.metaphors
}

export function teachNoodly(request: TeachRequest, signal?: AbortSignal) {
  return post<TeachReply & { provider: string }>({ kind: 'teach', ...request }, signal, { 'x-noodle-kind': 'teach' })
}

/** Hints are counted against their own allowance on the server, like Teach Noodly's chats. */
export function tutorHint(request: TutorRequest, signal?: AbortSignal) {
  return post<TutorReply & { provider: string }>({ kind: 'tutor', ...request }, signal, { 'x-noodle-kind': 'tutor' })
}

export function annotateSlides(request: AnnotateRequest, signal?: AbortSignal) {
  return post<{ slides: SlideNotes[]; skipped?: number[]; provider: string }>({ kind: 'annotate', ...request }, signal)
}

/** Cheat sheet requests are counted against their own, larger allowance on the server. */
const CHEAT = { 'x-noodle-kind': 'cheatsheet' }

export function cheatExtract(request: Omit<CheatExtractRequest, 'stage'>, signal?: AbortSignal) {
  return post<{ title: string; sections: CheatSection[]; provider: string }>({ kind: 'cheatsheet', stage: 'extract', ...request }, signal, CHEAT)
}

export function cheatOrganize(request: Omit<CheatOrganizeRequest, 'stage'>, signal?: AbortSignal) {
  return post<{ title: string; sections: { title: string; topics: string[] }[]; provider: string }>({ kind: 'cheatsheet', stage: 'organize', ...request }, signal, CHEAT)
}

/** The last proofread of a finished sheet: some of its lines with their symbols and LaTeX mended. Free, and sent only the lines that look wrong. */
export function cheatLatex(request: { texts: string[]; runId?: string }, signal?: AbortSignal) {
  return post<CheatLatexResponse>({ kind: 'cheatsheet', stage: 'latex', ...request }, signal, CHEAT)
}

/** Practice papers are written in about ten short requests, which have an allowance of their own on the server. */
const EXAM = { 'x-noodle-kind': 'exam' }
type Step = Omit<ExamPaperRequest, 'stage'>

/** The whole paper in one request. Slow, so the app writes papers in the three steps below instead. */
export function examPaper(request: ExamPaperRequest, signal?: AbortSignal) {
  return post<ExamPaperResponse>({ kind: 'exampaper', ...request }, signal, EXAM)
}

/** Step 1: the shape of the paper, and how many papers the exam has. */
export function examPlan(request: Step, signal?: AbortSignal) {
  return post<ExamPlanResponse>({ kind: 'exampaper', stage: 'plan', ...request }, signal, EXAM)
}

/** Step 2: some of the planned questions, written. */
export function examWrite(request: Step, signal?: AbortSignal) {
  return post<ExamWriteResponse>({ kind: 'exampaper', stage: 'write', ...request }, signal, EXAM)
}

/** Step 3: the model answers for some written questions. */
export function examScheme(request: Step, signal?: AbortSignal) {
  return post<ExamSchemeResponse>({ kind: 'exampaper', stage: 'scheme', ...request }, signal, EXAM)
}

/** Step 4: the model answers for some written questions, checked, and corrected where they were wrong. */
export function examCheck(request: Step, signal?: AbortSignal) {
  return post<ExamCheckResponse>({ kind: 'exampaper', stage: 'check', ...request }, signal, EXAM)
}

/** Step 2b: some written questions, checked that they can be answered, and rewritten where they cannot. */
export function examValidate(request: Step, signal?: AbortSignal) {
  return post<ExamValidateResponse>({ kind: 'exampaper', stage: 'validate', ...request }, signal, EXAM)
}

/** The LaTeX of some texts from the paper, mended. Free, and sent only the texts that do not typeset. */
export function examLatex(request: { texts: string[] }, signal?: AbortSignal) {
  return post<ExamLatexResponse>({ kind: 'exampaper', stage: 'latex', ...request }, signal, EXAM)
}

/** Reading pictures of pages is counted against its own allowance on the server, since a long file takes many requests. */
export function readPictures(request: ReadPicturesRequest, signal?: AbortSignal) {
  return post<ReadPicturesResponse>({ kind: 'readpictures', ...request }, signal, { 'x-noodle-kind': 'pictures' })
}
