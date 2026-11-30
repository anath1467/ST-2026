import { lazy, type ComponentType } from 'react'

const KEY = 'noodle:chunk-reload'

/**
 * A new deploy removes the old hashed files, so a tab opened before it fails to load the next piece of the app.
 * Reload once to pick up the new version. The flag stops a loop if the files are really missing.
 * Returns true when a reload was started.
 */
export function reloadOnce(): boolean {
  try {
    if (sessionStorage.getItem(KEY) === '1') return false
    sessionStorage.setItem(KEY, '1')
  } catch {
    return false
  }
  window.location.reload()
  return true
}

/** React.lazy that recovers from a stale deploy instead of showing "Unexpected Application Error". */
export function lazyWithReload<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return lazy(async () => {
    try {
      const mod = await load()
      try {
        sessionStorage.removeItem(KEY)
      } catch {
        // Storage blocked: nothing to reset.
      }
      return mod
    } catch (err) {
      // The page is reloading, so never settle and nothing flashes an error first.
      if (reloadOnce()) return new Promise<never>(() => {})
      throw err
    }
  })
}
