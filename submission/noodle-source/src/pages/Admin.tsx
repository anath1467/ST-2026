import { ArrowClockwise, ArrowLeft, CaretLeft, CaretRight, Coins, Receipt, Stack, Warning } from '@phosphor-icons/react'
import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate } from 'react-router'
import type { AdminRequests, AdminUsage, UsageByModel, UsageByUser, UsageTask } from '../../shared/adminTypes'
import { DailyBars, HorizontalBars } from '../components/AdminCharts'
import { Button } from '../components/Button'
import { confirmDialog } from '../components/Dialog'
import { toast } from '../components/Toaster'
import { changeAccount, fetchAdminRequests, fetchAdminUsage } from '../lib/adminApi'
import { useFeature } from '../lib/access'

const nf = new Intl.NumberFormat()
const RANGES = [7, 30, 90] as const

const usd = (n: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: n > 0 && n < 0.1 ? 4 : 2 }).format(n)
const gbp = (n: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n)

/** The names people see in the app, so the admin panel reads the same. */
const FEATURE_NAMES: Record<string, string> = {
  cheatsheet: 'Cheat sheet',
  annotate: 'Annotated slides',
  teach: 'Teach Noodly',
  metaphor: 'Metaphors',
  summary: 'Summary',
  flashcards: 'Flashcards',
  layered: 'Layered Cards',
  podcast: 'Noodle Radio',
  mindmap: 'Untangle Canvas',
  match: 'Match the Strands',
  fillblanks: 'Fill in the Gaps',
  speed: 'Speed Slurp',
  aim: 'Target Practice',
  quiz: 'Timed Quiz',
  errors: 'Error Check',
  jeopardy: 'Jeopardy',
  fusion: 'Fusion',
  cram: 'Instant Ramen',
  other: 'Other',
}
const featureName = (label: string) => FEATURE_NAMES[label] ?? label

function featureCost(t: UsageTask) {
  if (t.costUsd === 0 && t.unpricedTokens > 0) return 'no price'
  return t.unpricedTokens > 0 ? `${usd(t.costUsd)} + unpriced` : usd(t.costUsd)
}

function modelCost(m: Pick<UsageByModel, 'priceKind' | 'costUsd'>) {
  if (m.priceKind === 'free') return 'Free'
  if (m.priceKind === 'hosted') return 'University hosted'
  if (m.costUsd === null) return 'No price set'
  return usd(m.costUsd)
}

/** Reset an account's month, or give it its own limit. Both are saved on the server and apply to its next request. */
function AccountControls({ user, limits, onChanged }: { user: UsageByUser; limits: AdminUsage['limits']; onChanged: () => void }) {
  const [limit, setLimit] = useState(user.limitGbp === null ? '' : String(user.limitGbp))
  const [busy, setBusy] = useState(false)
  const userId = user.userId
  if (!userId) return null

  const effective = user.limitGbp ?? limits.perAccountGbp
  const used = user.usedUsd ?? 0
  const share = Math.min(100, (used / (effective * limits.usdPerGbp)) * 100)

  async function run(change: Parameters<typeof changeAccount>[0], done: string) {
    setBusy(true)
    try {
      await changeAccount(change)
      toast(done, 'good')
      onChanged()
    } catch (err) {
      toast((err as Error).message, 'bad')
    } finally {
      setBusy(false)
    }
  }

  async function reset() {
    const ok = await confirmDialog({
      title: `Reset ${user.name}'s usage?`,
      message: 'Their count starts again from nothing, so they can use their whole allowance again. Their history stays in the graphs.',
      confirm: 'Reset usage',
    })
    if (ok) await run({ action: 'reset', userId: userId! }, `${user.name}'s usage has been reset.`)
  }

  function saveLimit() {
    const value = limit.trim() === '' ? null : Number(limit)
    if (value !== null && (!Number.isFinite(value) || value < 0)) return toast('Enter a number of pounds, like 25.', 'bad')
    void run({ action: 'setLimit', userId: userId!, limitGbp: value }, value === null ? `${user.name} is back on the default limit.` : `${user.name} can now use ${gbp(value)} a month.`)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <p className="text-sm text-soft">
          Used: <b className="text-text">{usd(used)}</b> of {usd(effective * limits.usdPerGbp)} ({gbp(effective)}
          {user.limitGbp !== null ? ', their own limit' : ', the default'}). All time: {usd(user.allTimeUsd ?? 0)}.
          {user.resetAt ? ` Reset on ${new Date(user.resetAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}.` : ''}
        </p>
        <div className="h-2.5 overflow-hidden rounded-full border-(length:--bw) border-line bg-surface" role="img" aria-label={`${share.toFixed(0)} percent of their allowance used`}>
          <div className={`h-full ${share >= 90 ? 'bg-bad' : 'bg-broth'}`} style={{ width: `${Math.max(share, share > 0 ? 2 : 0)}%` }} />
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-bold">
          Limit in pounds
          <input className="field w-36" inputMode="decimal" placeholder={`${limits.perAccountGbp} (default)`} value={limit} onChange={(e) => setLimit(e.target.value)} />
        </label>
        <Button size="sm" variant="primary" disabled={busy} onClick={saveLimit}>
          Save limit
        </Button>
        {user.limitGbp !== null && (
          <Button
            size="sm"
            variant="plain"
            disabled={busy}
            onClick={() => {
              setLimit('')
              void run({ action: 'setLimit', userId: userId!, limitGbp: null }, `${user.name} is back on the default limit.`)
            }}
          >
            Use the default
          </Button>
        )}
        <Button size="sm" variant="plain" disabled={busy} onClick={reset}>
          Reset their usage
        </Button>
      </div>
    </div>
  )
}

const PAGE_SIZES = [10, 25, 50, 100]

/** Page numbers to show: the first, the last and a few around the current one, with null where pages are skipped. */
function pageNumbers(page: number, pages: number): (number | null)[] {
  const wanted = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages))
  const out: (number | null)[] = []
  let last = 0
  for (const p of [...wanted].sort((a, b) => a - b)) {
    if (p - last > 1) out.push(null)
    out.push(p)
    last = p
  }
  return out
}

/** Type a page number and press Enter (or Go). A number past either end goes to the nearest page. */
function PageJump({ pages, onGo }: { pages: number; onGo: (page: number) => void }) {
  const [draft, setDraft] = useState('')
  return (
    <form
      className="ml-2 flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault()
        const n = Math.round(Number(draft))
        if (draft.trim() === '' || !Number.isFinite(n)) return
        onGo(Math.min(pages, Math.max(1, n)))
      }}
    >
      <input
        className="field w-20 text-center"
        inputMode="numeric"
        placeholder="Page"
        aria-label={`Go to page, 1 to ${pages}`}
        value={draft}
        onChange={(e) => setDraft(e.target.value.replace(/\D/g, '').slice(0, 6))}
      />
      <Button size="sm" variant="plain" type="submit" disabled={draft === ''}>
        Go
      </Button>
    </form>
  )
}

/** Every saved request in the period, a page at a time, newest first, narrowed by feature and model (the person and period come from the page). */
function RequestHistory({ days, person, features, models, reloadWhen }: { days: number; person: string | null; features: UsageTask[]; models: UsageByModel[]; reloadWhen: unknown }) {
  const [feature, setFeature] = useState('')
  const [model, setModel] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [result, setResult] = useState<AdminRequests | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    setError(null)
    fetchAdminRequests({ days, userId: person, feature, model, page, pageSize }, controller.signal)
      .then(setResult)
      .catch((err: Error) => {
        if (!(err instanceof DOMException && err.name === 'AbortError')) setError(err.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => controller.abort()
  }, [days, person, feature, model, page, pageSize, reloadWhen])

  const count = result?.count ?? 0
  const pages = Math.max(1, Math.ceil(count / pageSize))
  const filtered = feature !== '' || model !== ''
  // Filters or a smaller page can leave the page we were on past the end; step back to the last one.
  useEffect(() => {
    if (result && page > pages) setPage(pages)
  }, [result, page, pages])

  const narrow = (set: (v: string) => void) => (e: { target: { value: string } }) => {
    set(e.target.value)
    setPage(1)
  }
  const from = count === 0 ? 0 : (page - 1) * pageSize + 1
  const to = Math.min(count, page * pageSize)

  return (
    <section className="panel flex flex-col gap-4 p-5" aria-labelledby="recent">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="recent" className="font-display text-2xl">
          Requests
        </h2>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm font-bold">
            Feature
            <select className="field min-w-44" value={feature} onChange={narrow(setFeature)}>
              <option value="">All features</option>
              {features.map((t) => (
                <option key={t.label} value={t.label}>
                  {featureName(t.label)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-bold">
            Model
            <select className="field min-w-44" value={model} onChange={narrow(setModel)}>
              <option value="">All models</option>
              {models.map((m) => (
                <option key={`${m.provider}/${m.model}`} value={m.model}>
                  {m.model}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm font-bold">
            Per page
            <select
              className="field"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value))
                setPage(1)
              }}
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          {filtered && (
            <Button
              size="sm"
              variant="plain"
              onClick={() => {
                setFeature('')
                setModel('')
                setPage(1)
              }}
            >
              Clear filters
            </Button>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="flex items-center gap-2 font-bold text-bad">
          <Warning size={20} weight="fill" aria-hidden /> {error}
        </p>
      )}

      {result && result.rows.length > 0 ? (
        <div className={`overflow-x-auto transition-opacity ${loading ? 'opacity-50' : ''}`} aria-busy={loading}>
          <table className="w-full min-w-[46rem] text-left">
            <thead>
              <tr className="text-soft">
                <th className="py-2 pr-4 font-bold">When</th>
                <th className="py-2 pr-4 font-bold">Who</th>
                <th className="py-2 pr-4 font-bold">Feature</th>
                <th className="py-2 pr-4 font-bold">Model</th>
                <th className="py-2 pr-4 text-right font-bold">Input</th>
                <th className="py-2 pr-4 text-right font-bold">Output</th>
                <th className="py-2 pr-4 text-right font-bold">Thinking</th>
                <th className="py-2 text-right font-bold">Cost</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((r, i) => (
                <tr key={`${r.at}-${i}`} className="border-t-(length:--bw) border-line/30">
                  <td className="py-2 pr-4 tabular">{new Date(r.at).toLocaleString()}</td>
                  <td className="py-2 pr-4">{r.name ?? 'Unknown'}</td>
                  <td className="py-2 pr-4 font-bold">{featureName(r.label)}</td>
                  <td className="py-2 pr-4">{r.model}</td>
                  <td className="py-2 pr-4 text-right tabular">{nf.format(r.prompt)}</td>
                  <td className="py-2 pr-4 text-right tabular">{nf.format(r.completion)}</td>
                  <td className="py-2 pr-4 text-right tabular">{nf.format(r.reasoning)}</td>
                  <td className="py-2 text-right tabular">{modelCost(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        !error && <p className="text-soft">{loading ? 'Loading…' : filtered ? 'No requests match those filters.' : 'Nothing yet.'}</p>
      )}

      {count > 0 && (
        <nav className="flex flex-wrap items-center justify-between gap-3" aria-label="Request pages">
          <p className="text-sm text-soft tabular">
            {nf.format(from)} to {nf.format(to)} of {nf.format(count)} requests
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant="plain" icon={<CaretLeft weight="bold" aria-hidden />} disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>
              Newer
            </Button>
            {pageNumbers(page, pages).map((p, i) =>
              p === null ? (
                <span key={`gap-${i}`} className="select-none px-1 text-soft" aria-hidden>
                  …
                </span>
              ) : (
                <Button key={p} size="sm" variant={p === page ? 'primary' : 'plain'} aria-label={`Page ${p}`} aria-current={p === page ? 'page' : undefined} disabled={loading} onClick={() => setPage(p)}>
                  {p}
                </Button>
              ),
            )}
            <Button size="sm" variant="plain" disabled={page >= pages || loading} onClick={() => setPage(page + 1)}>
              Older <CaretRight weight="bold" aria-hidden />
            </Button>
            {pages > 1 && <PageJump key={page} pages={pages} onGo={setPage} />}
          </div>
        </nav>
      )}
    </section>
  )
}

/** Token totals and cost, for the one account on the 'admin' list. Everyone else is sent home. */
export function Admin() {
  const allowed = useFeature('admin')
  const [days, setDays] = useState<(typeof RANGES)[number]>(30)
  const [person, setPerson] = useState<string | null>(null)
  const [data, setData] = useState<AdminUsage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true)
      setError(null)
      try {
        setData(await fetchAdminUsage(days, person, signal))
      } catch (err) {
        if (!(err instanceof DOMException && err.name === 'AbortError')) setError((err as Error).message)
      } finally {
        if (!signal?.aborted) setLoading(false)
      }
    },
    [days, person],
  )

  useEffect(() => {
    if (allowed !== true) return
    const controller = new AbortController()
    void load(controller.signal)
    return () => controller.abort()
  }, [allowed, load])

  if (allowed === undefined) return <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />
  if (!allowed) return <Navigate to="/app" replace />

  const picked = data && person ? data.byUser.find((u) => u.userId === person) : undefined
  const pickedName = person ? (data?.people.find((p) => p.userId === person)?.name ?? picked?.name ?? 'This person') : null

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div>
        <Link to="/app/settings" className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Settings
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <h1 className="font-display text-4xl md:text-5xl">AI usage</h1>
          <div className="flex flex-wrap items-center gap-2">
            {RANGES.map((r) => (
              <Button key={r} size="sm" variant={r === days ? 'primary' : 'plain'} aria-pressed={r === days} onClick={() => setDays(r)}>
                {r} days
              </Button>
            ))}
            <Button size="sm" variant="plain" icon={<ArrowClockwise weight="bold" aria-hidden />} disabled={loading} onClick={() => void load()}>
              Refresh
            </Button>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <label className="flex items-center gap-2 font-bold">
            Person
            <select className="field min-w-52" value={person ?? ''} onChange={(e) => setPerson(e.target.value || null)} aria-label="Show usage for">
              <option value="">Everyone</option>
              {(data?.people ?? []).map((p) => (
                <option key={p.userId} value={p.userId}>
                  {p.name} ({usd(p.costUsd)})
                </option>
              ))}
            </select>
          </label>
          {data && (
            <p className="text-soft">
              New requests go to <b className="text-text">{data.current.model}</b> on {data.current.provider}. Costs are estimates at OpenAI list prices.
            </p>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" className="panel flex items-center gap-2 p-4 font-bold text-bad">
          <Warning size={22} weight="fill" aria-hidden /> {error}
        </p>
      )}

      {data && !data.recording && (
        <p role="status" className="panel flex items-start gap-2 p-4 font-bold">
          <Warning size={22} weight="fill" className="mt-0.5 shrink-0 text-lantern" aria-hidden />
          <span>Tokens are not being saved yet. Add SUPABASE_SERVICE_ROLE_KEY to the server settings (and to Vercel) and restart, and requests will be counted from then on.</span>
        </p>
      )}

      {data && (
        <>
          <section className="grid gap-4 sm:grid-cols-3" aria-label="Totals">
            <div className="panel flex flex-col gap-1 p-5">
              <span className="inline-flex items-center gap-2 font-bold text-soft">
                <Receipt size={20} weight="duotone" aria-hidden /> Requests
              </span>
              <span className="font-display text-4xl tabular">{nf.format(data.totals.requests)}</span>
              <span className="text-sm text-soft">{pickedName ? `by ${pickedName}, ` : ''}last {data.days} days</span>
            </div>
            <div className="panel flex flex-col gap-1 p-5">
              <span className="inline-flex items-center gap-2 font-bold text-soft">
                <Stack size={20} weight="duotone" aria-hidden /> Tokens
              </span>
              <span className="font-display text-4xl tabular">{nf.format(data.totals.total)}</span>
              <span className="text-sm text-soft">
                {nf.format(data.totals.prompt)} in, {nf.format(data.totals.completion)} out
                {data.totals.reasoning > 0 ? `, ${nf.format(data.totals.reasoning)} thinking` : ''}
              </span>
            </div>
            <div className="panel flex flex-col gap-1 p-5">
              <span className="inline-flex items-center gap-2 font-bold text-soft">
                <Coins size={20} weight="duotone" aria-hidden /> Estimated cost
              </span>
              <span className="font-display text-4xl tabular">{usd(data.totals.costUsd)}</span>
              <span className="text-sm text-soft">
                {gbp(data.totals.costUsd / data.limits.usdPerGbp)}
                {data.totals.unpricedTokens > 0 ? `, not counting ${nf.format(data.totals.unpricedTokens)} tokens with no price` : ''}
              </span>
            </div>
          </section>

          {pickedName && picked && (
            <section className="panel flex flex-col gap-4 p-5" aria-labelledby="person-heading">
              <h2 id="person-heading" className="font-display text-2xl">
                {pickedName}
              </h2>
              <AccountControls key={`${picked.userId}-${picked.limitGbp}-${picked.resetAt}`} user={picked} limits={data.limits} onChanged={() => void load()} />
            </section>
          )}

          <section className="panel flex flex-col gap-3 p-5" aria-labelledby="by-day">
            <h2 id="by-day" className="font-display text-2xl">
              Spend per day
            </h2>
            <DailyBars days={data.byDay} rangeDays={data.days} />
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="panel flex flex-col gap-3 p-5" aria-labelledby="by-feature">
              <h2 id="by-feature" className="font-display text-2xl">
                Spend by feature
              </h2>
              <HorizontalBars
                rows={data.byTask.map((t) => ({ key: t.label, label: featureName(t.label), value: t.costUsd, detail: `${featureCost(t)} · ${nf.format(t.requests)} requests` }))}
              />
            </section>

            {!person && (
              <section className="panel flex flex-col gap-3 p-5" aria-labelledby="by-person-chart">
                <h2 id="by-person-chart" className="font-display text-2xl">
                  Who spent it
                </h2>
                <p className="-mt-1 text-sm text-soft">Pick a person to see only their usage and change their limit.</p>
                <HorizontalBars
                  rows={data.byUser.slice(0, 12).map((u) => ({
                    key: u.userId ?? 'unknown',
                    label: u.name,
                    value: u.costUsd,
                    detail: `${usd(u.costUsd)} · ${nf.format(u.requests)} requests`,
                    onPick: u.userId ? () => setPerson(u.userId) : undefined,
                  }))}
                  empty="Nothing yet. Requests are attributed to a person from now on."
                />
              </section>
            )}
          </div>

          {!person && data.byUser.length > 0 && (
            <section className="panel flex flex-col gap-3 p-5" aria-labelledby="accounts">
              <h2 id="accounts" className="font-display text-2xl">
                Accounts
              </h2>
              <p className="text-sm text-soft">
                Each ordinary account can use {gbp(data.limits.perAccountGbp)} of AI for life (it does not start again each month) and up to {nf.format(data.limits.dailyRequests)} requests a day. Yours and any on the unlimited list are exempt.
              </p>
              <ul className="flex flex-col gap-2">
                {data.byUser.map((u) => (
                  <li key={u.userId ?? 'unknown'}>
                    <details className="rounded-control border-(length:--bw) border-line bg-surface-2 px-4 py-3">
                      <summary className="flex cursor-pointer flex-wrap items-baseline justify-between gap-x-4 gap-y-1 font-bold">
                        <span>
                          {u.name}
                          {u.limitGbp !== null && <span className="ml-2 text-sm font-normal text-soft">own limit {gbp(u.limitGbp)}</span>}
                        </span>
                        <span className="tabular font-normal text-soft">
                          {nf.format(u.requests)} requests, {nf.format(u.total)} tokens, <b className="text-text">{usd(u.costUsd)}</b>
                          {u.unpricedTokens > 0 ? ' + unpriced' : ''}
                        </span>
                      </summary>
                      <div className="mt-4 flex flex-col gap-4">
                        <AccountControls key={`${u.userId}-${u.limitGbp}-${u.resetAt}`} user={u} limits={data.limits} onChanged={() => void load()} />
                        <ul className="flex flex-col gap-1.5">
                          {u.tasks.map((t) => (
                            <li key={t.label} className="flex flex-wrap items-baseline justify-between gap-x-4">
                              <span>{featureName(t.label)}</span>
                              <span className="tabular text-sm text-soft">
                                {nf.format(t.requests)} requests, {nf.format(t.total)} tokens, {featureCost(t)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel flex flex-col gap-3 p-5" aria-labelledby="by-model">
            <h2 id="by-model" className="font-display text-2xl">
              By model
            </h2>
            {data.byModel.length ? (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] text-left">
                  <thead>
                    <tr className="text-soft">
                      <th className="py-2 pr-4 font-bold">Model</th>
                      <th className="py-2 pr-4 text-right font-bold">Requests</th>
                      <th className="py-2 pr-4 text-right font-bold">Input</th>
                      <th className="py-2 pr-4 text-right font-bold">Output</th>
                      <th className="py-2 pr-4 text-right font-bold">Total</th>
                      <th className="py-2 text-right font-bold">Estimated cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byModel.map((m) => (
                      <tr key={`${m.provider}/${m.model}`} className="border-t-(length:--bw) border-line/30">
                        <td className="py-2 pr-4 font-bold">
                          {m.model} <span className="font-normal text-soft">{m.provider}</span>
                        </td>
                        <td className="py-2 pr-4 text-right tabular">{nf.format(m.requests)}</td>
                        <td className="py-2 pr-4 text-right tabular">{nf.format(m.prompt)}</td>
                        <td className="py-2 pr-4 text-right tabular">{nf.format(m.completion)}</td>
                        <td className="py-2 pr-4 text-right tabular">{nf.format(m.total)}</td>
                        <td className="py-2 text-right tabular">{modelCost(m)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-soft">No requests in this period yet.</p>
            )}
            <p className="text-sm text-soft">The estimate uses OpenAI list prices from server/pricing.ts and ignores cached-input discounts.</p>
          </section>

          <RequestHistory key={`${days}-${person ?? ''}`} days={days} person={person} features={data.byTask} models={data.byModel} reloadWhen={data} />
        </>
      )}

      {!data && !error && <div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />}
    </div>
  )
}
