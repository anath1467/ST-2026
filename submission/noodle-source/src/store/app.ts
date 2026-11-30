import { create } from 'zustand'
import type { Outfit } from '../lib/cosmeticData'
import { localDate, type IngredientId, type Profile } from '../lib/progress'
import { rememberGuest } from '../lib/guestDevice'
import { LocalRepo } from '../lib/repo/localRepo'
import { SupabaseRepo } from '../lib/repo/supabaseRepo'
import type { Account, ProfilePatch, Repo } from '../lib/repo/types'
import { supabase } from '../lib/supabase'

export interface AwardResult {
  before: Profile
  after: Profile
  todayBefore: number
  todayAfter: number
}

interface AppState {
  /** 'signin' means Supabase is on and the visitor must choose guest or Google. */
  status: 'booting' | 'ready' | 'signin'
  repo: Repo
  profile: Profile | null
  account: Account | null
  activity: Record<string, number>
  /** Why we fell back to local mode, if Supabase is configured but unusable. */
  notice: string | null
  boot(): Promise<void>
  award(amount: number, source: string, setId?: string): Promise<AwardResult | null>
  updateProfile(patch: ProfilePatch): Promise<void>
  /** Spend XP on a bowl ingredient. */
  buyIngredient(id: IngredientId): Promise<void>
  /** Spend XP on an avatar item or wallpaper. */
  buyCosmetic(id: string): Promise<void>
  /** Change what the avatar wears. */
  setOutfit(outfit: Outfit): Promise<void>
  /** Redeem a code. Resolves with the ids of the free items it gave. */
  redeemCode(code: string): Promise<string[]>
  /** The items the Google sign-up gift just gave, until the player has seen them. */
  gift: string[] | null
  dismissGift(): void
}

/** Who the current repo belongs to, so a session refresh for the same person does not rebuild it. */
let bootedUser: string | null = null
let bootVersion = 0

async function createRepo(): Promise<{ repo: Repo; notice: string | null; needsSignIn?: boolean }> {
  if (!supabase) return { repo: new LocalRepo(), notice: null }
  bootedUser = null
  try {
    const client = supabase
    // Restore either kind of session. New visitors explicitly choose guest or Google on the entry screen.
    const {
      data: { session },
    } = await client.auth.getSession()
    if (!session) return { repo: new LocalRepo(), notice: null, needsSignIn: true }
    rememberGuest(session)
    bootedUser = session.user.id
    return { repo: new SupabaseRepo(supabase, session.user.id), notice: null }
  } catch (err) {
    console.warn('[noodle] Could not restore the cloud session', err)
    return {
      repo: new LocalRepo(),
      notice: 'Could not restore your session. Please choose guest or Google again.',
      needsSignIn: true,
    }
  }
}

export const useApp = create<AppState>((set, get) => ({
  status: 'booting',
  repo: new LocalRepo(),
  profile: null,
  account: null,
  activity: {},
  notice: null,
  gift: null,

  async boot() {
    const version = ++bootVersion
    set({ status: 'booting' })
    const { repo, notice, needsSignIn } = await createRepo()
    if (version !== bootVersion) return
    if (needsSignIn) {
      bootedUser = null
      set({ status: 'signin', repo, notice, profile: null, account: null, activity: {}, gift: null })
      return
    }
    const [profile, account, activity] = await Promise.all([
      repo.getProfile(),
      repo.account(),
      repo.activity(7),
      // Helps deduplicate guests in the noodler counter; a failure must not stop the app.
      repo.noteDevice().catch((err) => console.warn('[noodle] could not note this device', err)),
    ])
    if (version !== bootVersion) return
    set({ repo, notice, profile, account, activity, status: 'ready', gift: null })
    // Signing up with Google comes with a gift, handed over the first time the new account opens.
    if (account.hasGoogleIdentity && !account.isAnonymous) {
      try {
        const gift = await repo.claimSignupGift()
        if (version === bootVersion && gift.granted.length) set({ profile: gift.profile, gift: gift.granted })
      } catch (err) {
        // The gift is a bonus. If the function is not deployed yet, the app carries on without it.
        console.warn('[noodle] could not check the sign-up gift', err)
      }
    }
  },

  async award(amount, source, setId) {
    const { repo, profile, activity } = get()
    const xp = Math.round(amount)
    if (!profile || xp <= 0) return null
    const today = localDate()
    const todayBefore = activity[today] ?? 0
    // Server caps a single award at 400 XP.
    const after = await repo.awardXp(Math.min(xp, 400), source, today, setId)
    const todayAfter = todayBefore + Math.min(xp, 400)
    set({ profile: after, activity: { ...activity, [today]: todayAfter } })
    return { before: profile, after, todayBefore, todayAfter }
  },

  async updateProfile(patch) {
    const profile = await get().repo.updateProfile(patch)
    set({ profile })
  },

  async buyIngredient(id) {
    const profile = await get().repo.buyIngredient(id)
    set({ profile })
  },

  async buyCosmetic(id) {
    const profile = await get().repo.buyCosmetic(id)
    set({ profile })
  },

  async setOutfit(outfit) {
    const profile = await get().repo.setOutfit(outfit)
    set({ profile })
  },

  async redeemCode(code) {
    const { profile, granted } = await get().repo.redeemCode(code)
    set({ profile })
    return granted
  },

  dismissGift() {
    set({ gift: null })
  },
}))

// Re-boot after Google sign-in/linking. Defer auth calls until the SDK releases its session lock.
supabase?.auth.onAuthStateChange((event, session) => {
  rememberGuest(session)
  const current = useApp.getState()
  if (event === 'SIGNED_OUT') {
    bootVersion++
    bootedUser = null
    useApp.setState({ status: 'signin', repo: new LocalRepo(), profile: null, account: null, activity: {}, gift: null, notice: null })
    return
  }
  if (current.status === 'booting') return
  // The SDK announces SIGNED_IN again whenever the tab regains focus. For the same person that changes
  // nothing, and rebuilding the repo would restart anything in flight, like an activity being cooked.
  if (event === 'SIGNED_IN' && session?.user.id === bootedUser && current.account?.isAnonymous === !!session.user.is_anonymous) return
  if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session) {
    setTimeout(() => { void useApp.getState().boot() }, 0)
  }
})
