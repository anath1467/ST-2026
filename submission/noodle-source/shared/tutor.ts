// Limits and subjects for the personal tutor, shared by the browser (which shrinks pictures to fit and picks a
// subject) and the server (which refuses anything bigger or unknown, since it cannot trust that the browser did).

/** The longest a picture's data URL may be, in characters. About 450 KB of image. */
export const TUTOR_IMAGE_CHARS = 620_000
/** The most a tutor request may weigh: the question, the working and some text. Other requests stay under 400,000. */
export const TUTOR_BODY_CHARS = 1_400_000
/** How many earlier hints are sent along, so a long session stays small. */
export const TUTOR_HISTORY = 6

const DATA_URL = /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/

/** Is this a picture a request may carry? */
export function isTutorImage(value: unknown): value is string {
  return typeof value === 'string' && value.length <= TUTOR_IMAGE_CHARS && DATA_URL.test(value)
}

export interface TutorSubject {
  id: string
  name: string
  /** Fragments of a course name that suggest this subject. Only used to pick a starting choice, never to decide anything. */
  words: string[]
}

/**
 * What the tutor can be told it is helping with. The server holds a way of tutoring for each (see TUTOR_SUBJECT_GUIDE
 * in server/prompts.ts); "general" asks the tutor to work out the subject from the question itself.
 */
export const TUTOR_SUBJECTS = [
  { id: 'maths', name: 'Maths', words: ['math', 'calculus', 'algebra', 'statistic', 'probab', 'geometry', 'trigonometr', 'discrete', 'number theory'] },
  { id: 'physics', name: 'Physics', words: ['physic', 'mechanic', 'thermodynam', 'electro', 'optic', 'quantum', 'astronom'] },
  { id: 'chemistry', name: 'Chemistry', words: ['chem'] },
  { id: 'biology', name: 'Biology', words: ['bio', 'genetic', 'anatomy', 'physiolog', 'ecolog', 'neuro', 'medic'] },
  { id: 'computing', name: 'Computer science', words: ['comput', 'program', 'software', 'algorithm', 'data struct', 'informatic', 'coding', 'machine learning', 'database'] },
  { id: 'economics', name: 'Economics', words: ['econ', 'finance', 'business', 'accounting', 'market'] },
  { id: 'general', name: 'Something else', words: [] },
] as const satisfies readonly TutorSubject[]

export type TutorSubjectId = (typeof TUTOR_SUBJECTS)[number]['id']

export const isTutorSubject = (value: unknown): value is TutorSubjectId => TUTOR_SUBJECTS.some((s) => s.id === value)

/** A starting choice of subject for a course name like "Biology 101". The student can change it. */
export function guessSubject(course: string | null | undefined): TutorSubjectId {
  const text = (course ?? '').toLowerCase()
  if (!text) return 'general'
  return TUTOR_SUBJECTS.find((s) => s.words.some((w) => text.includes(w)))?.id ?? 'general'
}
