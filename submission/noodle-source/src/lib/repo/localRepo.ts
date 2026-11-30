// Guest mode: everything lives in this browser's localStorage.
import { mendSymbols } from '../../../shared/sanitize'
import type { Content, GenerateOptions, ModeId } from '../../../shared/types'
import { buyCosmetic, ownedOutfit } from '../cosmetics'
import { appendNotes } from '../extraNotes'
import type { Outfit } from '../cosmeticData'
import { addDays, applyXp, buyIngredient, DEFAULT_PROFILE, localDate, type IngredientId, type Profile } from '../progress'
import type { Account, Generation, GiftResult, ProfilePatch, Repo, SiteStats, StudySet } from './types'

const KEY = 'noodle:v1'
const NO_CLOUD = 'Friends and groups need a cloud account, and cloud sync is off.'

interface Store {
  profile: Profile
  sets: StudySet[]
  generations: Generation[]
  xpByDate: Record<string, number>
}

/** A set with the symbol-font characters in its notes mended (see shared/sanitize.ts), for notes saved before they were. */
const mended = (set: StudySet): StudySet => {
  const notes = mendSymbols(set.notes)
  return notes === set.notes ? set : { ...set, notes }
}

function uid(): string {
  return crypto.randomUUID()
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const saved = JSON.parse(raw) as Store
      // Older saves have no shop fields yet.
      return { ...saved, profile: { ...DEFAULT_PROFILE, ...saved.profile } }
    }
  } catch {
    // Storage blocked or corrupted: start fresh in memory.
  }
  return { profile: { id: uid(), ...DEFAULT_PROFILE }, sets: [], generations: [], xpByDate: {} }
}

export class LocalRepo implements Repo {
  readonly kind = 'local' as const
  private store = load()

  private save() {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.store))
    } catch {
      // Quota exceeded or storage blocked. Progress stays in memory for this tab.
    }
  }

  async account(): Promise<Account> {
    return { kind: 'local', email: null, isAnonymous: true, hasGoogleIdentity: false, usernameChosen: false }
  }

  async getProfile() {
    return this.store.profile
  }

  async updateProfile(patch: ProfilePatch) {
    this.store.profile = { ...this.store.profile, ...patch }
    this.save()
    return this.store.profile
  }

  async awardXp(amount: number, source: string, date: string) {
    const before = this.store.xpByDate[date] ?? 0
    this.store.profile = applyXp(this.store.profile, amount, source, date, before)
    this.store.xpByDate[date] = before + amount
    this.save()
    return this.store.profile
  }

  async buyIngredient(id: IngredientId) {
    this.store.profile = buyIngredient(this.store.profile, id)
    this.save()
    return this.store.profile
  }

  async buyCosmetic(id: string) {
    this.store.profile = buyCosmetic(this.store.profile, id)
    this.save()
    return this.store.profile
  }

  async setOutfit(outfit: Outfit) {
    // Only items the player owns can be worn, the same rule the cloud function applies.
    this.store.profile = { ...this.store.profile, outfit: ownedOutfit({ ownedCosmetics: this.store.profile.ownedCosmetics, outfit }) }
    this.save()
    return this.store.profile
  }

  // Codes and gifts are for Google accounts, which this browser-only mode does not have.
  async redeemCode(): Promise<GiftResult> {
    throw new Error('Sign in with Google to redeem codes.')
  }

  async claimSignupGift(): Promise<GiftResult> {
    return { profile: this.store.profile, granted: [] }
  }

  async siteStats(): Promise<SiteStats | null> {
    return null
  }

  async expressInterest(): Promise<SiteStats> {
    throw new Error('Sign in to say you are interested.')
  }

  async noteDevice() {}

  async activity(days: number) {
    const today = localDate()
    const out: Record<string, number> = {}
    for (let i = days - 1; i >= 0; i--) {
      const d = addDays(today, -i)
      out[d] = this.store.xpByDate[d] ?? 0
    }
    return out
  }

  async listSets() {
    return [...this.store.sets].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).map(mended)
  }

  async getSet(id: string) {
    const set = this.store.sets.find((s) => s.id === id)
    return set ? mended(set) : null
  }

  async createSet(input: { title: string; notes: string; instructions?: string; subject?: string }) {
    const now = new Date().toISOString()
    const set: StudySet = { id: uid(), title: input.title, notes: input.notes, instructions: input.instructions ?? null, subject: input.subject?.trim() || null, createdAt: now, updatedAt: now }
    this.store.sets.push(set)
    this.save()
    return set
  }

  async setSubject(id: string, subject: string) {
    const set = this.store.sets.find((s) => s.id === id)
    if (!set) throw new Error('That study set no longer exists.')
    set.subject = subject.trim() || null
    this.save()
    return set
  }

  async deleteSet(id: string) {
    this.store.sets = this.store.sets.filter((s) => s.id !== id)
    this.store.generations = this.store.generations.filter((g) => g.setId !== id)
    this.save()
  }

  async appendNotes(id: string, extra: string) {
    const current = this.store.sets.find((s) => s.id === id)
    if (!current) throw new Error('That study set no longer exists.')
    const updated = { ...current, notes: appendNotes(current.notes, extra), updatedAt: new Date().toISOString() }
    const next = { ...this.store, sets: this.store.sets.map((s) => s.id === id ? updated : s) }
    localStorage.setItem(KEY, JSON.stringify(next))
    this.store = next
    return updated
  }

  async listGenerations(setId: string) {
    const latest = new Map<ModeId, Generation>()
    for (const g of this.store.generations) {
      if (g.setId !== setId) continue
      const current = latest.get(g.mode)
      if (!current || g.createdAt > current.createdAt) latest.set(g.mode, g)
    }
    return [...latest.values()]
  }

  async saveGeneration<M extends ModeId>(setId: string, mode: M, options: GenerateOptions, content: Content<M>) {
    const generation: Generation<M> = { id: uid(), setId, mode, options, content, progress: {}, createdAt: new Date().toISOString() }
    // Keep only the newest generation per mode to stay well inside the storage quota.
    this.store.generations = this.store.generations.filter((g) => !(g.setId === setId && g.mode === mode))
    this.store.generations.push(generation as Generation)
    const set = this.store.sets.find((s) => s.id === setId)
    if (set) set.updatedAt = generation.createdAt
    this.save()
    return generation
  }

  async saveProgress(generationId: string, progress: Record<string, unknown>) {
    const g = this.store.generations.find((x) => x.id === generationId)
    if (g) {
      g.progress = progress
      this.save()
    }
  }

  async leaderboard() {
    return null
  }

  async friends() {
    return []
  }

  async searchNoodlers(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async requestFriend(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async respondFriend(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async removeFriend(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async groups() {
    return []
  }

  async createGroup(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async joinGroup(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async leaveGroup(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async deleteGroup(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async removeGroupMember(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async groupLeaderboard(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async inviteCandidates(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async inviteToGroup(): Promise<never> {
    throw new Error(NO_CLOUD)
  }

  async groupInvites() {
    return []
  }

  async respondGroupInvite(): Promise<never> {
    throw new Error(NO_CLOUD)
  }
}
