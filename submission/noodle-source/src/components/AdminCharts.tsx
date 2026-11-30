// Charts for the admin panel. Plain SVG and CSS, one hue (the app's sky blue) so nothing depends on telling colours
// apart, with values written out beside the marks and a table available in the page for the same numbers.
import type { UsageByDay } from '../../shared/adminTypes'

const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 0.1 ? 4 : 2 }).format(n)

/** Every date from `from` to `to` (YYYY-MM-DD, UTC), so a quiet day shows as a gap and not as missing. */
function eachDay(from: string, to: string): string[] {
  const out: string[] = []
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`) && out.length < 400; t += 86_400_000) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

const shortDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })

/** Estimated cost per day as bars. Hovering or focusing a bar shows its day, cost and tokens. */
export function DailyBars({ days, rangeDays }: { days: UsageByDay[]; rangeDays: number }) {
  if (!days.length) return <p className="text-soft">No requests in this period yet.</p>
  const last = new Date().toISOString().slice(0, 10)
  const first = new Date(Date.now() - (rangeDays - 1) * 86_400_000).toISOString().slice(0, 10)
  const byDay = new Map(days.map((d) => [d.day, d]))
  const list = eachDay(first < days[0].day ? first : days[0].day, last)
  const peak = Math.max(...days.map((d) => d.costUsd), 0.0001)
  const W = 720
  const H = 170
  const padTop = 18
  const padBottom = 24
  const plot = H - padTop - padBottom
  const slot = W / list.length
  const bar = Math.max(2, Math.min(28, slot - 3))
  return (
    <figure className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Estimated cost per day. The busiest day was ${usd(peak)}.`}>
        <line x1="0" x2={W} y1={H - padBottom} y2={H - padBottom} stroke="var(--line)" strokeOpacity="0.5" strokeWidth="1.5" />
        <text x="0" y="11" fontSize="12" fill="var(--text-soft)">
          Busiest day {usd(peak)}
        </text>
        {list.map((day, i) => {
          const d = byDay.get(day)
          const h = d ? Math.max(3, (d.costUsd / peak) * plot) : 0
          const x = i * slot + (slot - bar) / 2
          return (
            <g key={day} tabIndex={d ? 0 : undefined} className="outline-none focus-visible:opacity-80">
              {/* A wider invisible target than the bar, so a thin bar is still easy to point at. */}
              <rect x={i * slot} y={padTop} width={slot} height={plot} fill="transparent" />
              {d && (
                <rect x={x} y={H - padBottom - h} width={bar} height={h} rx={Math.min(4, bar / 2)} fill="var(--sky)" stroke="var(--line)" strokeWidth="1.5" />
              )}
              <title>{d ? `${shortDay(day)}: ${usd(d.costUsd)}, ${d.total.toLocaleString()} tokens, ${d.requests} requests` : `${shortDay(day)}: nothing`}</title>
            </g>
          )
        })}
        <text x="0" y={H - 6} fontSize="12" fill="var(--text-soft)">
          {shortDay(list[0])}
        </text>
        <text x={W} y={H - 6} fontSize="12" textAnchor="end" fill="var(--text-soft)">
          {shortDay(list[list.length - 1])}
        </text>
      </svg>
    </figure>
  )
}

export interface BarRow {
  key: string
  label: string
  /** Drives the bar length. */
  value: number
  /** What to write beside the bar. */
  detail: string
  /** Rows that can be picked are buttons. */
  onPick?: () => void
  picked?: boolean
}

/** Horizontal bars sorted as given, each with its value written out. Picking a row is optional. */
export function HorizontalBars({ rows, empty = 'Nothing yet.' }: { rows: BarRow[]; empty?: string }) {
  if (!rows.length) return <p className="text-soft">{empty}</p>
  const peak = Math.max(...rows.map((r) => r.value), 0.0000001)
  return (
    <ul className="flex flex-col gap-2.5">
      {rows.map((r) => {
        const body = (
          <>
            <span className="flex items-baseline justify-between gap-3">
              <span className="truncate font-bold">{r.label}</span>
              <span className="tabular shrink-0 text-sm text-soft">{r.detail}</span>
            </span>
            <span className="mt-1 block h-3 overflow-hidden rounded-full border-(length:--bw) border-line bg-surface-2" aria-hidden>
              <span className={`block h-full rounded-full ${r.picked ? 'bg-broth' : 'bg-sky'}`} style={{ width: `${Math.max(r.value > 0 ? 3 : 0, (r.value / peak) * 100)}%` }} />
            </span>
          </>
        )
        return (
          <li key={r.key}>
            {r.onPick ? (
              <button type="button" onClick={r.onPick} aria-pressed={!!r.picked} className="block w-full rounded-control text-left hover:bg-surface-2/60 focus-visible:outline-2">
                {body}
              </button>
            ) : (
              <div>{body}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
