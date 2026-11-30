import type { AllowanceStatus } from '../../shared/allowance'
import { supabase } from './supabase'

/** How much of its AI allowance the account has left. Resolves to null when it cannot be told. */
export async function fetchAllowance(signal?: AbortSignal): Promise<AllowanceStatus | null> {
  try {
    const token = supabase ? (await supabase.auth.getSession().catch(() => null))?.data.session?.access_token : undefined
    if (!token) return null
    const response = await fetch('/api/my-allowance', { headers: { authorization: `Bearer ${token}` }, signal })
    if (!response.ok) return null
    return (await response.json()) as AllowanceStatus
  } catch {
    return null
  }
}
