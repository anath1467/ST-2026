import type { Session, SupabaseClient } from '@supabase/supabase-js'

// A guest is an anonymous Supabase account, and the only way back into one is its session. Supabase keeps a
// single session per browser, so signing out (or a lost session) would otherwise mint a brand new guest and
// strand the old progress. We keep a copy of the guest's session so a device always returns to the same guest.
const KEY = 'noodle.guest-session'
const LOCK = 'noodle.guest-session.lock'

interface RememberedGuest {
  userId: string
  accessToken: string
  refreshToken: string
}

function read(): RememberedGuest | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<RememberedGuest> | null
    if (raw && typeof raw.userId === 'string' && typeof raw.accessToken === 'string' && typeof raw.refreshToken === 'string') {
      return { userId: raw.userId, accessToken: raw.accessToken, refreshToken: raw.refreshToken }
    }
  } catch {
    // Unreadable or unavailable storage: behave as if no guest was remembered.
  }
  return null
}

function clear(): void {
  try {
    localStorage.removeItem(KEY)
  } catch {
    // Nothing to forget if storage is unavailable.
  }
}

/**
 * Keep this device's guest session up to date. Refresh tokens rotate, so call it on every auth event.
 * A signed-in session for the remembered user means the guest was upgraded to a real account: forget it,
 * or signing out would drop the player straight back into that account.
 */
export function rememberGuest(session: Session | null): void {
  if (!session) return
  if (session.user.is_anonymous) {
    try {
      const guest: RememberedGuest = {
        userId: session.user.id,
        accessToken: session.access_token,
        refreshToken: session.refresh_token,
      }
      localStorage.setItem(KEY, JSON.stringify(guest))
    } catch {
      // The guest still works for this session, it just cannot be recovered after a sign-out.
    }
  } else if (read()?.userId === session.user.id) {
    clear()
  }
}

/** Sign back in as this device's guest. Resolves with null when there is none, or it no longer exists. */
export async function restoreGuest(client: SupabaseClient): Promise<Session | null> {
  const guest = read()
  if (!guest) return null
  try {
    const { data, error } = await client.auth.setSession({ access_token: guest.accessToken, refresh_token: guest.refreshToken })
    if (!error && data.session?.user.is_anonymous && data.session.user.id === guest.userId) return data.session
  } catch {
    // Treated like a rejected session below.
  }
  clear()
  return null
}

/**
 * Run `task` with no other tab doing the same, so two tabs opening together do not each create a guest.
 * Falls back to running straight away where the Web Locks API is missing.
 */
export function withGuestLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks
  return locks ? locks.request(LOCK, task) : task()
}

/** Explicit guest entry reuses an active or remembered session before creating an account. */
export async function signInGuest(client: SupabaseClient): Promise<void> {
  await withGuestLock(async () => {
    const current = await client.auth.getSession()
    if (current.error) throw current.error
    if (current.data.session) return
    if (await restoreGuest(client)) return
    const { data, error } = await client.auth.signInAnonymously()
    if (error) throw error
    if (!data.session) throw new Error('Guest sign-in did not return a session.')
    rememberGuest(data.session)
  })
}

/**
 * Traits of this machine that a private window shares with a normal one, but that usually differ between two
 * people on the same Wi-Fi with the same browser. The server mixes them with the IP address and browser and keeps
 * only a hash, so private windows on one device count as one noodler without merging a lecture hall into one.
 * Canvas and audio readings are left out on purpose: Safari and Firefox add noise to them in private windows.
 */
export function deviceTraits(): string {
  const read = (fn: () => unknown) => {
    try {
      return String(fn() ?? '')
    } catch {
      return ''
    }
  }
  const nav = typeof navigator === 'undefined' ? undefined : (navigator as Navigator & { deviceMemory?: number })
  return [
    // Physical pixels, so zooming the page does not change it.
    read(() => `${Math.round(screen.width * devicePixelRatio)}x${Math.round(screen.height * devicePixelRatio)}x${screen.colorDepth}`),
    read(() => Intl.DateTimeFormat().resolvedOptions().timeZone),
    read(() => nav?.languages.join(',')),
    read(() => nav?.hardwareConcurrency),
    read(() => nav?.deviceMemory),
    read(() => nav?.maxTouchPoints),
    read(gpu),
  ].join('|')
}

function gpu(): string {
  const gl = document.createElement('canvas').getContext('webgl')
  if (!gl) return ''
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '')
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return name
}
