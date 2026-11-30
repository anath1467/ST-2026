import { useEffect, useMemo, useRef } from 'react'
import { localDate } from '../lib/progress'
import { buildHeatmap, reviewStats, type HeatCell, type ReviewCounts } from '../lib/reviewHistory'

const SHADES: Record<HeatCell['level'], string> = {
  0: 'bg-surface-2',
  1: 'bg-good/25',
  2: 'bg-good/50',
  3: 'bg-good/75',
  4: 'bg-good',
}

const ROW_LABELS = ['Mon', '', 'Wed', '', 'Fri', '', '']

function describe(cell: HeatCell): string {
  const [y, m, d] = cell.date.split('-').map(Number)
  const when = new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })
  return `${when}: ${cell.count} ${cell.count === 1 ? 'card' : 'cards'} reviewed`
}

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`

/** A year of flashcard reviews as a grid of days, like the one on Anki's stats page. */
export function ReviewHeatmap({ counts, today = localDate() }: { counts: ReviewCounts; today?: string }) {
  const map = useMemo(() => buildHeatmap(counts, today), [counts, today])
  const stats = useMemo(() => reviewStats(counts, today), [counts, today])
  const scroller = useRef<HTMLDivElement>(null)

  // Today is at the right edge, so start scrolled there on narrow screens.
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [])

  return (
    <section className="panel flex flex-col gap-3 p-4" aria-labelledby="review-heatmap-title">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="review-heatmap-title" className="font-display text-xl">
          Cards reviewed
        </h2>
        <p className="text-sm text-soft">
          <span className="font-bold text-text tabular">{stats.reviews}</span> in the last year
        </p>
      </div>

      <div ref={scroller} className="overflow-x-auto pb-1">
        <div className="flex w-max gap-2">
          <div className="flex flex-col gap-[3px] text-[10px] font-bold leading-none text-soft" aria-hidden>
            <span className="h-3" />
            {ROW_LABELS.map((label, i) => (
              <span key={i} className="flex h-3 items-center">
                {label}
              </span>
            ))}
          </div>
          <ol className="flex gap-[3px]" aria-label="Flashcards reviewed each day over the last year">
            {map.weeks.map((week, w) => (
              <li key={week[0].date} className="flex flex-col gap-[3px]">
                <span className="h-3 whitespace-nowrap text-[10px] font-bold leading-none text-soft" aria-hidden>
                  {map.months[w] ?? ''}
                </span>
                {week.map((cell) => (
                  <span
                    key={cell.date}
                    title={cell.future ? undefined : describe(cell)}
                    role={cell.future ? undefined : 'img'}
                    aria-label={cell.future ? undefined : describe(cell)}
                    className={`size-3 rounded-[3px] ${cell.future ? 'invisible' : SHADES[cell.level]} ${cell.date === today ? 'ring-2 ring-sky' : ''}`}
                  />
                ))}
              </li>
            ))}
          </ol>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-sm">
        <dl className="flex flex-wrap gap-x-6 gap-y-1">
          <div className="flex gap-1.5">
            <dt className="text-soft">Days studied</dt>
            <dd className="font-bold tabular">
              {stats.daysStudied} ({Math.round((stats.daysStudied / stats.days) * 100)}%)
            </dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-soft">Current streak</dt>
            <dd className="font-bold tabular">{days(stats.currentStreak)}</dd>
          </div>
          <div className="flex gap-1.5">
            <dt className="text-soft">Longest streak</dt>
            <dd className="font-bold tabular">{days(stats.longestStreak)}</dd>
          </div>
        </dl>
        <div className="flex items-center gap-1.5 text-xs font-bold text-soft" aria-hidden>
          Less
          {([0, 1, 2, 3, 4] as const).map((l) => (
            <span key={l} className={`size-3 rounded-[3px] ${SHADES[l]}`} />
          ))}
          More
        </div>
      </div>
    </section>
  )
}
