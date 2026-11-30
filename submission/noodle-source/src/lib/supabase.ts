import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
export const supabasePublicKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

/** Null when Supabase is not configured: the app then runs in local guest mode. */
export const supabase: SupabaseClient | null = supabaseUrl && supabasePublicKey
  ? createClient(supabaseUrl, supabasePublicKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : null
