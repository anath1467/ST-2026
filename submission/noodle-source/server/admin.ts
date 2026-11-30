// /api/admin-usage: token totals and estimated cost for the admin panel (GET, optionally for one person), and the
// two things the admin can do to an account (POST): start its month's count again, or give it its own limit.
// Only the account on the 'admin' list in feature_access gets an answer; the check is made here, on the server,
// with the visitor's own session token.
import type { AdminRequests, AdminUsage, UsageByDay, UsageByModel, UsageByUser, UsageRecent, UsageTask } from '../shared/adminTypes.js'
import { featureAllowed } from './guard.js'
import { estimateUsd, priceFor } from './pricing.js'
import { resolveProvider } from './provider.js'
import { allowanceLimits, loadUsageRequests, loadUsageSummary, resetUserUsage, setUserLimit, usageRecordingOn } from './usage.js'
import type { RawRequests } from './usage.js'

const num = (v: unknown) => Number(v) || 0
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** The most an admin can give one account in a month, in pounds. A typing slip should not become a blank cheque. */
const MAX_LIMIT_GBP = 1000

/**
 * What the admin sees is features, not the steps inside one. The cheat sheet reads slides and then sorts sections,
 * which are two requests but one feature. The raw label stays in the database.
 */
export function featureOf(label: string): string {
  return label === 'cheatsheet-organize' ? 'cheatsheet' : label
}

/** The raw labels that make up a feature, for filtering the history. */
const labelsOf = (feature: string) => (feature === 'cheatsheet' ? ['cheatsheet', 'cheatsheet-organize'] : [feature])

const PAGE_SIZES = [10, 25, 50, 100]

function toRecent(r: RawRequests['rows'][number]): UsageRecent {
  return {
    at: r.created_at,
    provider: r.provider,
    model: r.model,
    label: featureOf(r.label),
    name: r.name ?? null,
    prompt: num(r.prompt_tokens),
    completion: num(r.completion_tokens),
    reasoning: num(r.reasoning_tokens),
    total: num(r.total_tokens),
    costUsd: estimateUsd(r.provider, r.model, num(r.prompt_tokens), num(r.completion_tokens)),
    priceKind: priceFor(r.provider, r.model).kind,
  }
}

/** GET ?view=requests: the saved requests a page at a time, narrowed by person, feature and model. */
async function listRequests(params: URLSearchParams, env: NodeJS.ProcessEnv): Promise<Response> {
  const days = Math.min(90, Math.max(1, Math.round(Number(params.get('days'))) || 30))
  const wantedUser = params.get('user') ?? ''
  const feature = params.get('feature') ?? ''
  const model = params.get('model') ?? ''
  // These go into the database query, so only plain label and model names are let through.
  if (feature && !/^[\w-]{1,40}$/.test(feature)) return json({ error: 'Unknown feature.' }, 400)
  if (model && (model.length > 120 || /["\\]/.test(model))) return json({ error: 'Unknown model.' }, 400)
  const requested = Math.round(Number(params.get('pageSize')))
  const pageSize = PAGE_SIZES.includes(requested) ? requested : 25
  const page = Math.max(1, Math.round(Number(params.get('page'))) || 1)

  const raw = await loadUsageRequests(
    {
      sinceIso: new Date(Date.now() - days * 86_400_000).toISOString(),
      userId: UUID.test(wantedUser) ? wantedUser : undefined,
      labels: feature ? labelsOf(feature) : undefined,
      model: model ? `"${model}"` : undefined,
      offset: (page - 1) * pageSize,
      limit: pageSize,
    },
    env,
  )
  if (!raw) return json({ error: 'Could not load the request history.' }, 502)
  const body: AdminRequests = { page, pageSize, count: raw.count, rows: raw.rows.map(toRecent) }
  return json(body)
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}

export async function handleAdminUsage(request: Request, env: NodeJS.ProcessEnv = process.env): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'Use GET or POST.' }, 405)
  if (!(await featureAllowed(request, 'admin', env))) return json({ error: 'This page is not open to your account.' }, 403)
  if (request.method === 'POST') return changeAccount(request, env)

  const params = new URL(request.url).searchParams
  if (params.get('view') === 'requests') return listRequests(params, env)
  const days = Math.min(90, Math.max(1, Math.round(Number(params.get('days'))) || 30))
  const wanted = params.get('user') ?? ''
  const filterUserId = UUID.test(wanted) ? wanted : null
  const since = new Date(Date.now() - days * 86_400_000).toISOString()
  const raw = await loadUsageSummary(since, filterUserId ?? undefined, env)

  const byModel: UsageByModel[] = (raw?.byModel ?? []).map((r) => {
    const prompt = num(r.prompt)
    const completion = num(r.completion)
    return {
      provider: r.provider,
      model: r.model,
      requests: num(r.requests),
      prompt,
      completion,
      reasoning: num(r.reasoning),
      total: num(r.total),
      costUsd: estimateUsd(r.provider, r.model, prompt, completion),
      priceKind: priceFor(r.provider, r.model).kind,
    }
  })

  // Per day, per model, then added up by day so every model is priced at its own rate.
  const days_ = new Map<string, UsageByDay>()
  for (const r of raw?.byDay ?? []) {
    const day = days_.get(r.day) ?? { day: r.day, requests: 0, total: 0, costUsd: 0 }
    day.requests += num(r.requests)
    day.total += num(r.total)
    day.costUsd += estimateUsd(r.provider, r.model, num(r.prompt), num(r.completion)) ?? 0
    days_.set(r.day, day)
  }

  // The cube has one row per person, task and model. Each row is priced on its own, then added up two ways.
  const taskOf = (map: Map<string, UsageTask>, label: string) => {
    const t = map.get(label) ?? { label, requests: 0, total: 0, costUsd: 0, unpricedTokens: 0 }
    map.set(label, t)
    return t
  }
  const taskMap = new Map<string, UsageTask>()
  const byPerson = new Map<string, UsageByUser & { map: Map<string, UsageTask> }>()
  for (const r of raw?.cube ?? []) {
    const requests = num(r.requests)
    const total = num(r.total)
    const cost = estimateUsd(r.provider, r.model, num(r.prompt), num(r.completion))
    const feature = featureOf(r.label)
    const id = r.user_id ?? 'unknown'
    const person =
      byPerson.get(id) ??
      {
        userId: r.user_id,
        name: r.name || (r.user_id ? 'Unnamed account' : 'Before tracking'),
        requests: 0,
        total: 0,
        costUsd: 0,
        unpricedTokens: 0,
        allTimeUsd: null,
        usedUsd: null,
        limitGbp: null,
        resetAt: null,
        tasks: [],
        map: new Map<string, UsageTask>(),
      }
    byPerson.set(id, person)
    for (const t of [taskOf(taskMap, feature), taskOf(person.map, feature)]) {
      t.requests += requests
      t.total += total
      if (cost === null) t.unpricedTokens += total
      else t.costUsd += cost
    }
    person.requests += requests
    person.total += total
    if (cost === null) person.unpricedTokens += total
    else person.costUsd += cost
  }
  const byCost = <T extends { costUsd: number; total: number }>(a: T, b: T) => b.costUsd - a.costUsd || b.total - a.total
  const byTask = [...taskMap.values()].sort(byCost)
  // What each account has been charged since its last reset, or ever (which the allowance counts), and in all, and anything set for it.
  const spent = new Map(
    (raw?.spend ?? []).map((s) => [s.user_id, { all: num(s.cost_usd), used: num(s.used_usd ?? s.month_usd), limit: s.limit_gbp === null || s.limit_gbp === undefined ? null : num(s.limit_gbp), resetAt: s.reset_at ?? null }]),
  )
  const byUser: UsageByUser[] = [...byPerson.values()]
    .map(({ map, ...p }) => {
      const s = p.userId ? spent.get(p.userId) : undefined
      return { ...p, allTimeUsd: p.userId ? (s?.all ?? 0) : null, usedUsd: p.userId ? (s?.used ?? 0) : null, limitGbp: s?.limit ?? null, resetAt: s?.resetAt ?? null, tasks: [...map.values()].sort(byCost) }
    })
    .sort(byCost)
  const people = (raw?.people ?? []).map((p) => ({ userId: p.user_id, name: p.name || 'Unnamed account', costUsd: num(p.cost_usd) }))

  const recent = (raw?.recent ?? []).map(toRecent)

  const totals = byModel.reduce(
    (t, m) => ({
      requests: t.requests + m.requests,
      prompt: t.prompt + m.prompt,
      completion: t.completion + m.completion,
      reasoning: t.reasoning + m.reasoning,
      total: t.total + m.total,
      costUsd: t.costUsd + (m.costUsd ?? 0),
      unpricedTokens: t.unpricedTokens + (m.costUsd === null ? m.total : 0),
    }),
    { requests: 0, prompt: 0, completion: 0, reasoning: 0, total: 0, costUsd: 0, unpricedTokens: 0 },
  )

  const current = resolveProvider(env)
  const body: AdminUsage = {
    days,
    filterUserId,
    current: { provider: current.name, model: current.model },
    recording: usageRecordingOn(env),
    limits: (({ limitGbp, limitUsd, usdPerGbp, dailyRequests }) => ({ perAccountGbp: limitGbp, perAccountUsd: limitUsd, usdPerGbp, dailyRequests }))(allowanceLimits(env)),
    totals,
    people,
    byModel,
    byTask,
    byUser,
    byDay: [...days_.values()].sort((a, b) => a.day.localeCompare(b.day)),
    recent,
  }
  return json(body)
}

/** The two admin actions: { action: 'reset', userId } and { action: 'setLimit', userId, limitGbp: number | null }. */
async function changeAccount(request: Request, env: NodeJS.ProcessEnv): Promise<Response> {
  const body = (await request.json().catch(() => null)) as { action?: unknown; userId?: unknown; limitGbp?: unknown } | null
  if (!body || typeof body.userId !== 'string' || !UUID.test(body.userId)) return json({ error: 'Pick a person first.' }, 400)
  if (!usageRecordingOn(env)) return json({ error: 'Usage is not being recorded here, so there is nothing to change.' }, 409)

  if (body.action === 'reset') {
    const ok = await resetUserUsage(body.userId, env)
    return ok ? json({ ok: true }) : json({ error: 'Could not reset that account. Has the latest database migration been applied?' }, 502)
  }
  if (body.action === 'setLimit') {
    const limit = body.limitGbp === null ? null : Number(body.limitGbp)
    if (limit !== null && (!Number.isFinite(limit) || limit < 0 || limit > MAX_LIMIT_GBP)) return json({ error: `The limit must be between 0 and ${MAX_LIMIT_GBP} pounds.` }, 400)
    const ok = await setUserLimit(body.userId, limit === null ? null : Math.round(limit * 100) / 100, env)
    return ok ? json({ ok: true }) : json({ error: 'Could not save that limit. Has the latest database migration been applied?' }, 502)
  }
  return json({ error: 'Unknown action.' }, 400)
}
