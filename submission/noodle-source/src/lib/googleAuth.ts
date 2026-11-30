import { supabase, supabasePublicKey, supabaseUrl } from './supabase'

export function googleAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : String((error as { message?: string } | null)?.message ?? '')
  if (/manual linking is disabled/i.test(message)) {
    return 'Saving guest progress with Google is not set up yet. Your guest progress is unchanged.'
  }
  if (/identity_already_exists|identity is already linked/i.test(message)) {
    return 'This Google account already has a Noodle account. Choose “Sign in with Google” to open it.'
  }
  if (/provider.*not enabled|unsupported provider/i.test(message)) {
    return 'Google sign-in is not set up yet. Please try again later.'
  }
  return 'Could not connect to Google. Please try again. Your guest progress is unchanged.'
}

/** Check the public provider settings before leaving the app for OAuth. */
export async function googleAuthUrl(kind: 'link' | 'signin', origin: string): Promise<string> {
  if (!supabase || !supabaseUrl || !supabasePublicKey) throw new Error('Google provider is not enabled')
  const response = await fetch(`${supabaseUrl.replace(/\/$/, '')}/auth/v1/settings`, {
    headers: { apikey: supabasePublicKey },
    cache: 'no-store',
    signal: AbortSignal.timeout(10000),
  })
  if (!response.ok) throw new Error('Could not check Google sign-in availability')
  const settings = await response.json() as { external?: { google?: boolean } }
  if (!settings.external?.google) throw new Error('Google provider is not enabled')

  const credentials = {
    provider: 'google' as const,
    options: { redirectTo: `${origin}/app/settings`, skipBrowserRedirect: true },
  }
  // Linking preserves the guest's user ID and data. Never silently switch to sign-in on failure.
  const { data, error } = kind === 'link'
    ? await supabase.auth.linkIdentity(credentials)
    : await supabase.auth.signInWithOAuth(credentials)
  if (error) throw error
  if (!data.url) throw new Error('No Google sign-in URL returned')
  return data.url
}
