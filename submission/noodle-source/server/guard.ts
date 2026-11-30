import { PICTURES_BODY_CHARS } from '../shared/pictures.js'
import { TUTOR_BODY_CHARS } from '../shared/tutor.js'

// Keeps /api/generate from being used by anyone but people using the app, and from being hammered.
//
// When Supabase is configured, every request must carry the visitor's Supabase session token (guests
// get an anonymous session, so nobody has to sign in). Without Supabase (local guest mode) there is no
// token to check, so only the rate limits apply.

const WINDOW_MS = 10 * 60_000
const PER_USER = 20
const PER_IP = 40
/** A cheat sheet for a 1000-slide course is around 40 requests, so it gets its own, larger allowance. */
const CHEAT_PER_USER = 70
const CHEAT_PER_IP = 100
/** Teach Noodly is a back and forth chat, so it gets its own allowance instead of eating into the general one. */
const TEACH_PER_USER = 40
const TEACH_PER_IP = 80
/** Personal tutor hints: a student stuck on a question asks every minute or so, and each one carries pictures. */
const TUTOR_PER_USER = 40
const TUTOR_PER_IP = 80
/** Reading pictures: a 30 page file is 10 requests, and a few files in a row should not run into the general limit. */
const PICTURES_PER_USER = 40
const PICTURES_PER_IP = 80
/**
 * A practice paper is a plan, a few chunks of questions, a check of each three questions (twice over for ones that had to be rewritten), a few
 * chunks of mark scheme, a check of each three answers, and a few short LaTeX repairs: about twenty requests for an ordinary paper, up to
 * about forty for the biggest, and a second paper doubles it.
 */
const EXAM_PER_USER = 150
const EXAM_PER_IP = 300
const MAX_BODY = 400_000

let warnedOpen = false
const hits = new Map<string, number[]>()
const verified = new Map<string, { userId: string; anonymous: boolean; until: number }>()

/** True when `key` has used up its allowance for the window; otherwise records this request. */
function limited(key: string, max: number, now: number): boolean {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS)
  if (recent.length >= max) {
    hits.set(key, recent)
    return true
  }
  recent.push(now)
  hits.set(key, recent)
  return false
}

function tidy(now: number) {
  if (hits.size < 2000 && verified.size < 2000) return
  for (const [k, v] of hits) if (!v.some((t) => now - t < WINDOW_MS)) hits.delete(k)
  for (const [k, v] of verified) if (v.until <= now) verified.delete(k)
}

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || request.headers.get('x-real-ip') || 'unknown'
}

/** The account for a valid Supabase access token, or null. Guests are anonymous accounts. */
async function userFor(token: string, url: string, anonKey: string, now: number): Promise<{ userId: string; anonymous: boolean } | null> {
  const known = verified.get(token)
  if (known && known.until > now) return known
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/auth/v1/user`, {
      headers: { apikey: anonKey, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return null
    const user = (await res.json()) as { id?: string; is_anonymous?: boolean }
    if (!user.id) return null
    const account = { userId: user.id, anonymous: user.is_anonymous === true }
    verified.set(token, { ...account, until: now + 60_000 })
    return account
  } catch {
    return null
  }
}

export type GuardResult = { ok: true; userId?: string } | { ok: false; status: number; error: string }

export async function guardRequest(request: Request, env: NodeJS.ProcessEnv = process.env, bucket: 'general' | 'cheatsheet' | 'teach' | 'tutor' | 'pictures' | 'exam' = 'general'): Promise<GuardResult> {
  const limits = {
    general: { tag: '', perIp: PER_IP, perUser: PER_USER, body: MAX_BODY },
    cheatsheet: { tag: 'cheat:', perIp: CHEAT_PER_IP, perUser: CHEAT_PER_USER, body: MAX_BODY },
    teach: { tag: 'teach:', perIp: TEACH_PER_IP, perUser: TEACH_PER_USER, body: MAX_BODY },
    tutor: { tag: 'tutor:', perIp: TUTOR_PER_IP, perUser: TUTOR_PER_USER, body: TUTOR_BODY_CHARS },
    exam: { tag: 'exam:', perIp: EXAM_PER_IP, perUser: EXAM_PER_USER, body: MAX_BODY },
    pictures: { tag: 'pictures:', perIp: PICTURES_PER_IP, perUser: PICTURES_PER_USER, body: PICTURES_BODY_CHARS },
  }[bucket]
  const { tag, perIp, perUser } = limits
  const now = Date.now()
  tidy(now)

  const length = Number(request.headers.get('content-length') ?? 0)
  if (length > limits.body) return { ok: false, status: 413, error: 'That request is too large.' }

  if (limited(`${tag}ip:${clientIp(request)}`, perIp, now)) return { ok: false, status: 429, error: 'Too many requests. Wait a few minutes and try again.' }

  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
  if (!url || !anonKey) {
    // Nobody can be identified without Supabase, so a paid AI key is only protected by the per-IP limit.
    if ((env.AI_API_KEY || env.OPENROUTER_API_KEY) && !warnedOpen) {
      warnedOpen = true
      console.warn('[guard] An AI key is set but Supabase is not configured, so /api/generate is open to anyone within the per-IP limits. Configure Supabase to require a session.')
    }
    return { ok: true }
  }

  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  const account = token ? await userFor(token, url, anonKey, now) : null
  if (!account) return { ok: false, status: 401, error: 'Please reload the page and try again.' }
  // Anonymous sessions are allowed; checkAllowance enforces their lifetime trial.
  const { userId } = account
  if (limited(`${tag}user:${userId}`, perUser, now)) return { ok: false, status: 429, error: 'You are going a bit fast. Wait a few minutes and try again.' }
  return { ok: true, userId }
}

/**
 * The account behind the request's session token, or null. For read-only endpoints that need to know who is
 * asking but are not AI requests, so they are not counted against the generation rate limits.
 */
export async function sessionUser(request: Request, env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!url || !anonKey || !token) return null
  return (await userFor(token, url, anonKey, Date.now()))?.userId ?? null
}

const RUN_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Spends one AI request from a cheat sheet run, which the visitor claimed with start_cheatsheet_run(). False when
 * the run is not theirs, is more than 48 hours old or has used up its cap, so a sheet cannot be made without one,
 * even by someone calling the API directly. How many sheets a person starts is left to the AI allowance.
 * With no Supabase there are no accounts to count, so only the per-IP limits apply, as for every other request.
 */
export async function spendCheatsheetRun(request: Request, runId: unknown, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
  if (!url || !anonKey) return true
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!token || typeof runId !== 'string' || !RUN_ID.test(runId)) return false
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/use_cheatsheet_run`, {
      method: 'POST',
      headers: { apikey: anonKey, authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ p_run: runId }),
      signal: AbortSignal.timeout(8_000),
    })
    return res.ok && (await res.json().catch(() => false)) === true
  } catch {
    return false
  }
}

const access = new Map<string, { allowed: boolean; until: number }>()

/**
 * Is this visitor's account on the list for a feature that is not open to everyone yet? The list lives in the
 * feature_access table, which players can read for themselves but not change, so unlike a username (anyone can
 * rename themselves) it cannot be faked. With no Supabase configured there are no accounts, so nobody is let in.
 */
export async function featureAllowed(request: Request, feature: string, env: NodeJS.ProcessEnv = process.env): Promise<boolean> {
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL
  const anonKey = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY
  const token = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1]
  if (!url || !anonKey || !token) return false
  const now = Date.now()
  const key = `${feature}:${token}`
  const known = access.get(key)
  if (known && known.until > now) return known.allowed
  try {
    // The visitor's own token is used, so row security hands back only their own rows.
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/feature_access?feature=eq.${encodeURIComponent(feature)}&select=feature`, {
      headers: { apikey: anonKey, authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(8_000),
    })
    if (!res.ok) return false
    const rows = (await res.json().catch(() => null)) as unknown
    const allowed = Array.isArray(rows) && rows.length > 0
    if (access.size > 2000) access.clear()
    access.set(key, { allowed, until: now + 60_000 })
    return allowed
  } catch {
    return false
  }
}
