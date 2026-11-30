// Keeps a row for every answered AI request, so the admin panel can total tokens and cost. Rows are written and
// read with the Supabase service key, which only the server has: the ai_usage table has row security on and no
// policies, so the app's own (browser) keys cannot touch it. Cloud AI requests require working metering.

import { featureAllowed } from './guard.js'
import { chargeUsd, USD_PER_GBP } from './pricing.js'

export interface UsageRecord {
  provider: string
  model: string
  /** What the request was for: a game mode, 'teach', 'annotate', 'cheatsheet' and so on. */
  label: string
  /** The account that asked, when known. */
  userId?: string
  prompt: number
  /** Prompt tokens the provider served from its prompt cache, which are included in `prompt` and billed lower. */
  cached?: number
  completion: number
  reasoning: number
  total: number
}

/** What ai_usage_summary() hands back. Sums arrive as numbers or, for big values, strings. */
export interface RawSummary {
  byModel: { provider: string; model: string; requests: number; prompt: number; completion: number; reasoning: number; total: number }[]
  byLabel: { label: string; requests: number; total: number }[]
  /** Each account's charge in dollars: all time, and since its last reset (or ever), which is what the allowance counts. */
  spend: { user_id: string; cost_usd: number | string; used_usd?: number | string; month_usd?: number | string; limit_gbp?: number | string | null; reset_at?: string | null }[]
  /** Everyone who used the AI in the period, whatever person is being looked at. */
  people: { user_id: string; name: string | null; cost_usd: number | string }[]
  /** One row per person, task, provider and model, for pricing and adding up by person or by task. */
  cube: { user_id: string | null; name: string | null; label: string; provider: string; model: string; requests: number; prompt: number; completion: number; total: number }[]
  byDay: { day: string; provider: string; model: string; requests: number; prompt: number; completion: number; total: number }[]
  recent: { created_at: string; provider: string; model: string; label: string; prompt_tokens: number; completion_tokens: number; reasoning_tokens: number; total_tokens: number; name: string | null }[]
}

export function serviceConfig(env: NodeJS.ProcessEnv): { url: string; key: string } | null {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const key = env.SUPABASE_SERVICE_ROLE_KEY
  return url && key ? { url: url.replace(/\/$/, ''), key } : null
}

/**
 * Supabase's newer secret keys (sb_secret_...) are not JWTs and go in the apikey header alone; the older
 * service_role key is a JWT and is also sent as the bearer token. Either one works here.
 */
export function authHeaders(key: string): Record<string, string> {
  return key.startsWith('sb_') ? { apikey: key } : { apikey: key, authorization: `Bearer ${key}` }
}

/** True when usage can be saved and read. */
export function usageRecordingOn(env: NodeJS.ProcessEnv = process.env): boolean {
  return serviceConfig(env) !== null
}

/** Never throws and never holds up an answer for long: a missed row is only a gap in the admin numbers. */
export async function recordUsage(u: UsageRecord, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  const cfg = serviceConfig(env)
  if (!cfg) return
  const costUsd = chargeUsd(u.provider, u.model, u.prompt, u.completion, u.cached)
  noteSpend(u.userId, costUsd)
  const row = {
    provider: u.provider.slice(0, 40),
    model: u.model.slice(0, 120),
    label: u.label.slice(0, 40),
    prompt_tokens: u.prompt,
    completion_tokens: u.completion,
    reasoning_tokens: u.reasoning,
    total_tokens: u.total,
  }
  const save = (body: object) =>
    fetch(`${cfg.url}/rest/v1/ai_usage`, {
      method: 'POST',
      headers: { ...authHeaders(cfg.key), 'content-type': 'application/json', prefer: 'return=minimal' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(3_000),
    })
  try {
    let res = await save({ ...row, user_id: u.userId ?? null, cost_usd: Number(costUsd.toFixed(6)) })
    // The per person columns come from a later migration. Until it is applied, keep recording the totals.
    if (res.status === 400) res = await save(row)
    if (!res.ok) console.error(`[ai-usage] could not save a usage row (HTTP ${res.status})`)
  } catch {
    console.error('[ai-usage] could not save a usage row')
  }
}

/** Totals since `sinceIso`, or null when there is no service key or the lookup fails. */
export async function loadUsageSummary(sinceIso: string, userId?: string, env: NodeJS.ProcessEnv = process.env): Promise<RawSummary | null> {
  const cfg = serviceConfig(env)
  if (!cfg) return null
  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/ai_usage_summary`, {
      method: 'POST',
      headers: { ...authHeaders(cfg.key), 'content-type': 'application/json' },
      // p_user is only sent when someone is picked, so an older database function without it still answers.
      body: JSON.stringify(userId ? { p_since: sinceIso, p_user: userId } : { p_since: sinceIso }),
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return null
    return (await res.json()) as RawSummary
  } catch {
    return null
  }
}

export interface RequestsQuery {
  sinceIso: string
  userId?: string
  /** Raw labels to match (a feature can be more than one). */
  labels?: string[]
  model?: string
  offset: number
  limit: number
}

export interface RawRequests {
  /** How many rows match the filters in all, not just on this page. */
  count: number
  rows: { created_at: string; provider: string; model: string; label: string; prompt_tokens: number; completion_tokens: number; reasoning_tokens: number; total_tokens: number; name: string | null }[]
}

/** One page of saved requests, newest first, narrowed by the filters. Null when there is no service key or the lookup fails. */
export async function loadUsageRequests(q: RequestsQuery, env: NodeJS.ProcessEnv = process.env): Promise<RawRequests | null> {
  const cfg = serviceConfig(env)
  if (!cfg) return null
  const params = new URLSearchParams({
    select: 'created_at,provider,model,label,prompt_tokens,completion_tokens,reasoning_tokens,total_tokens,user_id',
    order: 'created_at.desc,id.desc',
    limit: String(q.limit),
    offset: String(q.offset),
  })
  params.append('created_at', `gte.${q.sinceIso}`)
  if (q.userId) params.append('user_id', `eq.${q.userId}`)
  if (q.labels?.length) params.append('label', `in.(${q.labels.join(',')})`)
  if (q.model) params.append('model', `eq.${q.model}`)
  try {
    const res = await fetch(`${cfg.url}/rest/v1/ai_usage?${params}`, {
      headers: { ...authHeaders(cfg.key), prefer: 'count=exact' },
      signal: AbortSignal.timeout(10_000),
    })
    if (!res.ok) return null
    const page = (await res.json()) as (Omit<RawRequests['rows'][number], 'name'> & { user_id: string | null })[]
    // content-range looks like "0-24/130" (or "*/0" when the page is empty).
    const total = Number(res.headers.get('content-range')?.split('/')[1])
    const count = Number.isFinite(total) ? total : q.offset + page.length

    const ids = [...new Set(page.map((r) => r.user_id).filter((id): id is string => !!id))]
    const names = new Map<string, string | null>()
    if (ids.length) {
      const named = await fetch(`${cfg.url}/rest/v1/profiles?select=id,display_name&id=in.(${ids.join(',')})`, {
        headers: authHeaders(cfg.key),
        signal: AbortSignal.timeout(10_000),
      }).catch(() => null)
      if (named?.ok) for (const p of (await named.json()) as { id: string; display_name: string | null }[]) names.set(p.id, p.display_name)
    }
    return { count, rows: page.map(({ user_id, ...r }) => ({ ...r, name: user_id ? (names.get(user_id) ?? null) : null })) }
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- allowance

/** Each ordinary signed-in account's AI allowance for life, in pounds. Accounts on the 'admin' or 'unlimited-ai' list are exempt. */
export const DEFAULT_LIMIT_GBP = 5
export const GUEST_LIMIT_GBP = 0.5
/** Most AI requests one account may make in any 24 hours, on top of the short-term limits in guard.ts. */
export const DEFAULT_DAILY_REQUESTS = 300

export function allowanceLimits(env: NodeJS.ProcessEnv = process.env) {
  const gbp = Number(env.AI_USER_LIMIT_GBP) > 0 ? Number(env.AI_USER_LIMIT_GBP) : DEFAULT_LIMIT_GBP
  const rate = Number(env.AI_USD_PER_GBP) > 0 ? Number(env.AI_USD_PER_GBP) : USD_PER_GBP
  const daily = Number(env.AI_USER_DAILY_REQUESTS) > 0 ? Number(env.AI_USER_DAILY_REQUESTS) : DEFAULT_DAILY_REQUESTS
  return { limitGbp: gbp, limitUsd: gbp * rate, usdPerGbp: rate, dailyRequests: daily }
}

export interface Budget {
  costUsd: number
  requests24h: number
  /** This account's own limit in pounds, set from the admin panel. Null means the default. */
  limitGbp: number | null
  /** A guest's lifetime allowance is shared with guests on the same network. */
  guest: boolean
  until: number
}

// What each account has used, so most requests need no lookup. A request this instance records is added at
// once; the lookup is repeated every 20 seconds so other instances' requests are picked up too.
const budgets = new Map<string, Budget>()
const BUDGET_TTL = 20_000

export type Allowance = { ok: true; guest?: boolean } | { ok: false; status: number; error: string }

/**
 * What an account has used in all, or since an admin last reset it, from the cache or the database. Null when it cannot be looked up, which
 * callers refuse new AI requests until metering is available again.
 */
export async function loadBudget(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<Budget | null> {
  const cfg = serviceConfig(env)
  if (!cfg) return null
  const now = Date.now()
  const cached = budgets.get(userId)
  if (cached && !cached.guest && cached.until > now) return cached
  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/ai_user_budget`, {
      method: 'POST',
      headers: { ...authHeaders(cfg.key), 'content-type': 'application/json' },
      body: JSON.stringify({ p_user: userId }),
      signal: AbortSignal.timeout(4_000),
    })
    if (!res.ok) return null
    const row = (await res.json()) as { cost_usd?: number | string; requests_24h?: number | string; limit_gbp?: number | string | null; guest?: boolean; policy_version?: number }
    // Refuse guests until the lifetime/network migration is installed.
    if (row.guest && row.policy_version !== 2) return null
    if (!Number.isFinite(Number(row.cost_usd)) || Number(row.cost_usd) < 0) return null
    const own = row.limit_gbp === null || row.limit_gbp === undefined ? null : Number(row.limit_gbp)
    const budget: Budget = {
      costUsd: Number(row.cost_usd) || 0,
      requests24h: Number(row.requests_24h) || 0,
      limitGbp: own !== null && Number.isFinite(own) ? own : null,
      guest: row.guest === true,
      until: now + BUDGET_TTL,
    }
    if (budgets.size > 2000) budgets.clear()
    budgets.set(userId, budget)
    return budget
  } catch {
    return null
  }
}

/**
 * May this account make another AI request? Refuses once what it has spent reaches the allowance, or it has made
 * too many requests in 24 hours. Cloud accounts require working metering. Local development without an account uses rate limits.
 */
export async function checkAllowance(request: Request, userId: string | undefined, env: NodeJS.ProcessEnv = process.env): Promise<Allowance> {
  if (!userId) return { ok: true }
  if (!serviceConfig(env)) return { ok: false, status: 503, error: 'AI allowance is temporarily unavailable. Please try again later.' }
  const budget = await loadBudget(userId, env)
  if (!budget) return { ok: false, status: 503, error: 'AI allowance is temporarily unavailable. Please try again later.' }
  if (!budget.guest && ((await featureAllowed(request, 'admin', env)) || (await featureAllowed(request, 'unlimited-ai', env)))) return { ok: true }

  const limits = allowanceLimits(env)
  // An account the admin has given its own limit uses that instead of the default.
  const limitGbp = budget.guest ? GUEST_LIMIT_GBP : budget.limitGbp ?? limits.limitGbp
  // Guests share one lifetime allowance per network (see ai_user_budget() in the database), so a new guest does not reset it.
  const signIn = budget.guest ? ' Sign in with Google to get your own allowance.' : ''
  if (budget.costUsd >= limitGbp * limits.usdPerGbp) {
    if (budget.guest) return { ok: false, status: 403, error: 'The 50p lifetime guest AI allowance shared across this network has been used. Sign in with Google for your own £5 allowance. Your existing study material still works.' }
    return { ok: false, status: 403, error: `You have used all the £${limitGbp} of AI that comes with your account, so new AI requests are switched off. Everything you already made still works.${signIn}` }
  }
  if (budget.requests24h >= limits.dailyRequests) {
    return { ok: false, status: 403, error: `That is a lot of AI requests for one day. Try again tomorrow.${signIn}` }
  }
  return budget.guest ? { ok: true, guest: true } : { ok: true }
}

/** Acquire a durable network lease after validation, before spending on a guest generation. */
export async function claimGuestTrial(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const cfg = serviceConfig(env)
  if (!cfg) return null
  const limits = allowanceLimits(env)
  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/claim_guest_trial`, {
      method: 'POST', headers: { ...authHeaders(cfg.key), 'content-type': 'application/json' },
      body: JSON.stringify({ p_user: userId, p_limit_usd: GUEST_LIMIT_GBP * limits.usdPerGbp, p_daily: limits.dailyRequests }),
      signal: AbortSignal.timeout(4_000),
    })
    if (!res.ok) return null
    const token: unknown = await res.json()
    return typeof token === 'string' ? token : null
  } catch { return null }
}

export async function releaseGuestTrial(lease: string, env: NodeJS.ProcessEnv = process.env): Promise<void> {
  await adminRpc('release_guest_trial', { p_lease: lease }, env)
}

/** Forget what is cached for an account, so a change made in the admin panel applies to its next request. */
export function forgetBudget(userId: string) {
  budgets.delete(userId)
}

async function adminRpc(name: string, args: object, env: NodeJS.ProcessEnv): Promise<boolean> {
  const cfg = serviceConfig(env)
  if (!cfg) return false
  try {
    const res = await fetch(`${cfg.url}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { ...authHeaders(cfg.key), 'content-type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8_000),
    })
    return res.ok
  } catch {
    return false
  }
}

/** Starts an account's count again from nothing. History is kept; only what counts against the limit changes. */
export async function resetUserUsage(userId: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const ok = await adminRpc('admin_reset_ai_usage', { p_user: userId }, env)
  forgetBudget(userId)
  return ok
}

/** Gives an account its own limit in pounds, or null to go back to the default. */
export async function setUserLimit(userId: string, limitGbp: number | null, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const ok = await adminRpc('admin_set_ai_limit', { p_user: userId, p_limit_gbp: limitGbp }, env)
  forgetBudget(userId)
  return ok
}

/** Adds a saved request to the cached totals so the next check sees it without waiting for the refresh. */
function noteSpend(userId: string | undefined, costUsd: number) {
  const budget = userId ? budgets.get(userId) : undefined
  if (budget) {
    budget.costUsd += costUsd
    budget.requests24h += 1
  }
}
