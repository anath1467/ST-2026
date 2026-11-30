// Features that are not open to everyone yet. Which accounts may use one is kept in the feature_access table,
// which a player can read for themselves but not change. The server checks it again on every request, so hiding
// a button here is only a courtesy.
import { useEffect, useState } from 'react'
import { useApp } from '../store/app'
import { supabase } from './supabase'

const checked = new Map<string, Promise<boolean>>()

/** Is this account on the list for the feature? False with no cloud account, or if the lookup fails. */
export function hasFeature(feature: string, userId: string): Promise<boolean> {
  if (!supabase) return Promise.resolve(false)
  const key = `${userId}:${feature}`
  let known = checked.get(key)
  if (!known) {
    known = Promise.resolve(supabase.from('feature_access').select('feature').eq('feature', feature).limit(1))
      .then(({ data, error }) => !error && !!data?.length)
      .catch(() => false)
    checked.set(key, known)
    // A failed lookup should not stick, so try again next time.
    void known.then((ok) => !ok && checked.delete(key))
  }
  return known
}

/** undefined while checking, then true or false. */
export function useFeature(feature: string): boolean | undefined {
  const userId = useApp((s) => s.profile?.id)
  const [state, setState] = useState<{ key: string; ok: boolean } | null>(null)
  const key = `${userId}:${feature}`
  useEffect(() => {
    if (!userId) return
    let alive = true
    void hasFeature(feature, userId).then((ok) => alive && setState({ key, ok }))
    return () => {
      alive = false
    }
  }, [feature, userId, key])
  if (!userId) return false
  return state?.key === key ? state.ok : undefined
}
