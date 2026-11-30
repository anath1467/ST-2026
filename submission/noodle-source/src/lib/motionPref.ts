import { useSyncExternalStore } from 'react'
import { useSettings } from '../store/settings'

// Animations follow the device setting unless the student picks on or off in the app.

const query = typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null

function subscribe(cb: () => void) {
  query?.addEventListener('change', cb)
  return () => query?.removeEventListener('change', cb)
}

/** True when the app should keep things still. */
export function useReduceMotion(): boolean {
  const pref = useSettings((s) => s.motion)
  const device = useSyncExternalStore(subscribe, () => query?.matches ?? false, () => false)
  return pref === 'off' || (pref === 'auto' && device)
}
