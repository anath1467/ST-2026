import type { AdminRequests, AdminUsage } from '../../shared/adminTypes'
import { supabase } from './supabase'

async function authHeader(): Promise<Record<string, string>> {
  const token = supabase ? (await supabase.auth.getSession().catch(() => null))?.data.session?.access_token : undefined
  return token ? { authorization: `Bearer ${token}` } : {}
}

/** The AI usage totals, for everyone or for one person. The server answers only the admin account (403 otherwise). */
export async function fetchAdminUsage(days: number, userId?: string | null, signal?: AbortSignal): Promise<AdminUsage> {
  const query = `days=${days}${userId ? `&user=${encodeURIComponent(userId)}` : ''}`
  let response: Response
  try {
    response = await fetch(`/api/admin-usage?${query}`, { headers: await authHeader(), signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  const data = (await response.json().catch(() => ({}))) as AdminUsage & { error?: string }
  if (!response.ok) throw new Error(data.error || `Could not load usage (${response.status}).`)
  return data
}

export interface RequestFilters {
  days: number
  userId?: string | null
  feature?: string
  model?: string
  page: number
  pageSize: number
}

/** One page of the request history, newest first, narrowed by the filters. */
export async function fetchAdminRequests(f: RequestFilters, signal?: AbortSignal): Promise<AdminRequests> {
  const query = new URLSearchParams({ view: 'requests', days: String(f.days), page: String(f.page), pageSize: String(f.pageSize) })
  if (f.userId) query.set('user', f.userId)
  if (f.feature) query.set('feature', f.feature)
  if (f.model) query.set('model', f.model)
  let response: Response
  try {
    response = await fetch(`/api/admin-usage?${query}`, { headers: await authHeader(), signal })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  const data = (await response.json().catch(() => ({}))) as AdminRequests & { error?: string }
  if (!response.ok) throw new Error(data.error || `Could not load requests (${response.status}).`)
  return data
}

export type AccountChange = { action: 'reset'; userId: string } | { action: 'setLimit'; userId: string; limitGbp: number | null }

/** Starts an account's month again, or gives it its own limit (null puts it back on the default). */
export async function changeAccount(change: AccountChange): Promise<void> {
  let response: Response
  try {
    response = await fetch('/api/admin-usage', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(await authHeader()) },
      body: JSON.stringify(change),
    })
  } catch {
    throw new Error('Could not reach the server. Check your connection and try again.')
  }
  if (!response.ok) {
    const data = (await response.json().catch(() => ({}))) as { error?: string }
    throw new Error(data.error || `That did not save (${response.status}).`)
  }
}
