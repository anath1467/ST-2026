// Spots slides that are about running the course, not the subject: housekeeping, contacts, deadlines,
// agendas, learning outcomes, references and "any questions?". They are left out of the notes that games
// are made from, so a quiz never asks who the lecturer is. Deliberately cautious: a slide is only dropped
// when it is short and clearly one of these, and the AI is also told to ignore any that slip through.

/** What an admin slide is about, judged from how it opens. Teaching slides rarely open this way. */
const HEADING =
  /^\W*(?:\d+\W+)?(?:housekeeping|administration|admin\b|(?:course|module|programme|unit)\s+(?:information|info|admin|administration|overview|outline|structure|organi[sz]ation|logistics|team|handbook|details|leader|contacts?)|contact(?:s|\s+details|\s+us|\s+information)?\b|who\s+to\s+(?:contact|ask)|useful\s+contacts|key\s+contacts|(?:meet\s+)?(?:the|our|your)\s+(?:teaching\s+|lecturing\s+|module\s+)?(?:team|staff|lecturers?|tutors?|teachers?|speakers?|presenters?)\b|office\s+hours|assessments?\W*$|assessments?\s+(?:information|info|details|overview|deadlines?|schedule|criteria|brief|dates)|(?:important\s+)?dates\b|deadlines?\b|timetable|schedule\b|agenda\b|today(?:'|’)?s\s+(?:session|agenda|lecture|plan|outline|programme)|(?:session|lecture)\s+(?:outline|plan|structure|overview|agenda)|outline\W*$|(?:intended\s+)?learning\s+(?:outcomes?|objectives?|aims?)|(?:aims\s+and\s+)?objectives\W*$|by\s+the\s+end\s+of\s+(?:this|the)\s+(?:session|lecture)|(?:any\s+)?questions\W*$|thank\s*(?:you|s)\b|the\s+end\W*$|references?\W*$|bibliography|further\s+reading|reading\s+list|reading\s+(?:for|before)\s+(?:the\s+)?next|(?:required|essential|suggested|optional|core|weekly)\s+reading|reading\s*(?:&|and)\s*further|homework\b|(?:prepare|preparation|prep)\s+for\s+(?:the\s+)?next|recommended\s+(?:reading|texts?|books?)|acknowledg(?:e)?ments?|disclaimer|copyright|attendance|announcements?|useful\s+links|links\s+and\s+resources|moodle|virtual\s+learning\s+environment|lecture\s+recordings?|feedback\W*$|evaluation\W*$|next\s+(?:week|session|lecture)|before\s+next\s+(?:week|session|lecture)|apologies|welcome\b)/i

/** "References" alone is not enough (reference ranges are teaching), so it also needs a cited year. */
const REFERENCES = /^\W*(?:references?|bibliography)\b/i
const CITED_YEAR = /\b(?:19|20)\d{2}\b/

/** Things only course admin talks about. Two of them on one slide is enough. */
const SIGNALS =
  /\b(?:moodle|turnitin|blackboard|word\s+limit|submission\s+(?:date|deadline)|hand-?in|resits?|extensions?|extenuating|late\s+penalt\w*|mitigating|plagiari[sz]m|academic\s+misconduct|office\s+hours|attendance|exam\s+(?:date|timetable|format)|coursework|marking\s+criteria|class\s+rep|course\s+rep|lecture\s+theatre|zoom|teams\s+link|e-?mail\s+(?:me|us|the)|please\s+(?:email|contact|submit|remember)|homework|next\s+(?:week|lecture|session|class)|further\s+(?:reading|notes)|reading\s+list|(?:required|optional|recommended|essential)\s+reading)\b|\d+\s*%\s+of\s+(?:your|the)\s+(?:final\s+)?(?:mark|grade)/gi

const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g
const PHONE = /(?:\+\d[\d\s()-]{8,}|\b0\d{3,4}[\s-]?\d{3}[\s-]?\d{3,4}\b|\b(?:tel|ext|extension|phone|mobile)\b\W{0,3}\d{3,})/gi

/** A slide this long is teaching, whatever it opens with. */
const SHORT = 700

export function isAdminSlide(text: string): boolean {
  const flat = text.replace(/\s+/g, ' ').trim()
  if (!flat || flat.length > SHORT) return false
  if (HEADING.test(flat) || (REFERENCES.test(flat) && CITED_YEAR.test(flat))) return true
  const contacts = (flat.match(EMAIL)?.length ?? 0) + (flat.match(PHONE)?.length ?? 0)
  const signals = flat.match(SIGNALS)?.length ?? 0
  return signals >= 2 || contacts >= 2 || (contacts >= 1 && flat.length < 400)
}

/**
 * Which pages (0-based) to leave out. Single pages are never judged, since a pasted note or one-page file is
 * what the person chose to study. If every page looks like admin, nothing is dropped, so a filter that has
 * misjudged a file cannot leave someone with no notes.
 */
export function adminPages(pages: string[]): Set<number> {
  if (pages.length < 2) return new Set()
  const out = new Set(pages.flatMap((p, i) => (isAdminSlide(p) ? [i] : [])))
  return out.size >= pages.filter((p) => p.trim()).length ? new Set() : out
}
