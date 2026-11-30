// How many flashcards were reviewed on each day, for the heatmap. Kept in this browser, and on the account when there is one, so
// another device shows the same history (see accountSync.ts).
import { addDays, localDate } from './progress'

const KEY = 'noodle:card-reviews'
/** Days of history kept: a bit over the year the heatmap draws. */
const KEEP_DAYS = 400

export type ReviewCounts = Record<string, number>

export function loadReviews(): ReviewCounts {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
    const out: ReviewCounts = {}
    for (const [date, n] of Object.entries(raw)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(date) && typeof n === 'number' && Number.isFinite(n) && n > 0) out[date] = Math.round(n)
    }
    return out
  } catch {
    return {}
  }
}

/** Keeps a history, as merged with the account's. */
export function saveReviews(counts: ReviewCounts) {
  try {
    localStorage.setItem(KEY, JSON.stringify(counts))
  } catch {
    // Storage blocked or full: the history stays in memory for this tab.
  }
}

/**
 * Two devices' histories as one: the larger count for each day. Counts cannot be added, since both devices may have been
 * given the same day's history before. Days come out in order, so equal histories look equal.
 */
export function mergeReviews(a: ReviewCounts, b: ReviewCounts): ReviewCounts {
  const out: ReviewCounts = {}
  for (const date of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const n = Math.max(a[date] ?? 0, b[date] ?? 0)
    if (Number.isFinite(n) && n > 0) out[date] = Math.round(n)
  }
  return out
}

/** Counts one reviewed card for `date` and returns the updated history. */
export function recordReview(date = localDate(), counts: ReviewCounts = loadReviews()): ReviewCounts {
  const next: ReviewCounts = { ...counts, [date]: (counts[date] ?? 0) + 1 }
  const oldest = addDays(date, -KEEP_DAYS)
  for (const d of Object.keys(next)) if (d < oldest) delete next[d]
  saveReviews(next)
  return next
}

export interface HeatCell {
  date: string
  count: number
  /** 0 for a day with no reviews, then 1 to 4 for light to heavy. */
  level: 0 | 1 | 2 | 3 | 4
  /** After today, so the grid can be drawn as whole weeks. */
  future: boolean
}

export interface Heatmap {
  /** Weeks from oldest to newest, each Monday to Sunday. */
  weeks: HeatCell[][]
  /** For each week, the month name when a new month starts in it. */
  months: (string | null)[]
}

function levelFor(count: number, max: number): HeatCell['level'] {
  if (count <= 0) return 0
  const ratio = count / max
  return ratio > 0.75 ? 4 : ratio > 0.5 ? 3 : ratio > 0.25 ? 2 : 1
}

/** `weekCount` whole weeks (Monday first) ending with the week that holds `today`. */
export function buildHeatmap(counts: ReviewCounts, today = localDate(), weekCount = 53): Heatmap {
  const [y, m, d] = today.split('-').map(Number)
  const mondayOffset = (new Date(y, m - 1, d).getDay() + 6) % 7
  const first = addDays(today, -mondayOffset - (weekCount - 1) * 7)
  const max = Math.max(1, ...Object.values(counts))
  const weeks: HeatCell[][] = []
  const months: (string | null)[] = []
  let lastMonth = -1
  for (let w = 0; w < weekCount; w++) {
    const week: HeatCell[] = []
    for (let day = 0; day < 7; day++) {
      const date = addDays(first, w * 7 + day)
      const count = counts[date] ?? 0
      week.push({ date, count, level: levelFor(count, max), future: date > today })
    }
    weeks.push(week)
    const month = Number(week[0].date.slice(5, 7)) - 1
    months.push(month === lastMonth ? null : new Date(2000, month, 1).toLocaleDateString(undefined, { month: 'short' }))
    lastMonth = month
  }
  return { weeks, months }
}

export interface ReviewStats {
  /** Cards reviewed in the window. */
  reviews: number
  daysStudied: number
  /** Days in the window, up to and including today. */
  days: number
  longestStreak: number
  /** Counts today, or yesterday if today has no reviews yet. */
  currentStreak: number
}

export function reviewStats(counts: ReviewCounts, today = localDate(), days = 365): ReviewStats {
  const since = addDays(today, -(days - 1))
  let reviews = 0
  let daysStudied = 0
  let longest = 0
  let run = 0
  for (let i = 0; i < days; i++) {
    const n = counts[addDays(since, i)] ?? 0
    reviews += n
    if (n > 0) {
      daysStudied++
      run++
      longest = Math.max(longest, run)
    } else {
      run = 0
    }
  }
  let current = 0
  let cursor = (counts[today] ?? 0) > 0 ? today : addDays(today, -1)
  while ((counts[cursor] ?? 0) > 0) {
    current++
    cursor = addDays(cursor, -1)
  }
  return { reviews, daysStudied, days, longestStreak: longest, currentStreak: current }
}
