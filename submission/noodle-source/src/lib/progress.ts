// Pure XP, level, streak and bowl-ingredient rules. The SQL award_xp() function mirrors applyXp().
import type { Outfit } from './cosmeticData'

export interface Profile {
  id: string
  displayName: string
  xp: number
  dailyGoal: number
  currentStreak: number
  longestStreak: number
  lastStudyDate: string | null
  goalDays: number
  cramsCompleted: number
  interests: string[]
  /** XP spent in the ingredient shop. Level and the leaderboard use `xp`, which never goes down. */
  spentXp: number
  /** Ingredients bought with XP. */
  ownedIngredients: IngredientId[]
  /** Avatar items and wallpapers bought with XP. Paid for from the same pool as ingredients. */
  ownedCosmetics: string[]
  /** What the avatar is wearing. */
  outfit: Outfit
}

export const DEFAULT_PROFILE: Omit<Profile, 'id'> = {
  displayName: 'Noodler',
  xp: 0,
  dailyGoal: 50,
  currentStreak: 0,
  longestStreak: 0,
  lastStudyDate: null,
  goalDays: 0,
  cramsCompleted: 0,
  interests: [],
  spentXp: 0,
  ownedIngredients: [],
  ownedCosmetics: [],
  outfit: {},
}

/** Every bit of XP a game earns is multiplied by this, so the shop fills up faster. */
export const XP_BOOST = 2

/** XP you can spend: everything earned, minus what is already spent. */
export const availableXp = (profile: Pick<Profile, 'xp' | 'spentXp'>) => Math.max(0, profile.xp - (profile.spentXp ?? 0))

/** Calendar date in the player's own timezone, as YYYY-MM-DD. */
export function localDate(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  return localDate(new Date(y, m - 1, d + days))
}

/** Total XP needed to reach a level. Level 1 = 0, 2 = 100, 3 = 300, 4 = 600, 5 = 1000. */
export function xpForLevel(level: number): number {
  return 50 * level * (level - 1)
}

export function levelFromXp(xp: number): number {
  let level = 1
  while (xpForLevel(level + 1) <= xp) level++
  return level
}

export function levelProgress(xp: number) {
  const level = levelFromXp(xp)
  const floor = xpForLevel(level)
  const needed = xpForLevel(level + 1) - floor
  const into = xp - floor
  return { level, into, needed, ratio: into / needed }
}

/** The streak as the player should see it today: it lapses once a full day is missed. */
export function liveStreak(profile: Pick<Profile, 'currentStreak' | 'lastStudyDate'>, today = localDate()): number {
  if (!profile.lastStudyDate) return 0
  return profile.lastStudyDate >= addDays(today, -1) ? profile.currentStreak : 0
}

export function studiedToday(profile: Pick<Profile, 'lastStudyDate'>, today = localDate()): boolean {
  return profile.lastStudyDate === today
}

/** Apply an XP award. `todayTotalBefore` is XP already earned on `date` before this award. */
export function applyXp(profile: Profile, amount: number, source: string, date: string, todayTotalBefore: number): Profile {
  let streak: number
  if (!profile.lastStudyDate || profile.lastStudyDate < addDays(date, -1)) streak = 1
  else if (profile.lastStudyDate === addDays(date, -1)) streak = profile.currentStreak + 1
  else streak = Math.max(profile.currentStreak, 1)

  const crossedGoal = todayTotalBefore < profile.dailyGoal && todayTotalBefore + amount >= profile.dailyGoal
  return {
    ...profile,
    xp: profile.xp + amount,
    currentStreak: streak,
    longestStreak: Math.max(profile.longestStreak, streak),
    lastStudyDate: !profile.lastStudyDate || date > profile.lastStudyDate ? date : profile.lastStudyDate,
    goalDays: profile.goalDays + (crossedGoal ? 1 : 0),
    cramsCompleted: profile.cramsCompleted + (source === 'cram' ? 1 : 0),
  }
}

// ---------------------------------------------------------------- bowl ingredients

export type IngredientId = 'scallions' | 'egg' | 'naruto' | 'nori' | 'chashu' | 'corn' | 'menma' | 'chili' | 'sesame'

export interface Ingredient {
  id: IngredientId
  name: string
  /** What earns it for free. */
  requirement: string
  /** XP it costs in the shop. */
  price: number
  /** Bought with XP. */
  owned: boolean
  /** Earned for free through play, without buying. */
  earned: boolean
  /** On the bowl: bought or earned. */
  unlocked: boolean
}

/** XP price of each ingredient. The SQL buy_ingredient() function repeats these. */
export const PRICES: Record<IngredientId, number> = {
  scallions: 30,
  egg: 60,
  naruto: 90,
  nori: 120,
  corn: 150,
  menma: 180,
  chashu: 240,
  chili: 300,
  sesame: 360,
}

const RULES: { id: IngredientId; name: string; requirement: string; test: (p: Profile) => boolean }[] = [
  { id: 'scallions', name: 'Scallions', requirement: 'Hit your daily goal once', test: (p) => p.goalDays >= 1 },
  { id: 'egg', name: 'Soft-boiled egg', requirement: 'Reach a 3-day streak', test: (p) => p.longestStreak >= 3 },
  { id: 'naruto', name: 'Naruto', requirement: 'Hit your daily goal 5 times', test: (p) => p.goalDays >= 5 },
  { id: 'nori', name: 'Nori', requirement: 'Reach level 3', test: (p) => levelFromXp(p.xp) >= 3 },
  { id: 'corn', name: 'Sweet corn', requirement: 'Finish an Instant Ramen cram', test: (p) => p.cramsCompleted >= 1 },
  { id: 'chashu', name: 'Chashu pork', requirement: 'Reach a 7-day streak', test: (p) => p.longestStreak >= 7 },
  { id: 'menma', name: 'Bamboo shoots', requirement: 'Hit your daily goal 10 times', test: (p) => p.goalDays >= 10 },
  { id: 'chili', name: 'Chili oil', requirement: 'Reach level 6', test: (p) => levelFromXp(p.xp) >= 6 },
  { id: 'sesame', name: 'Sesame seeds', requirement: 'Reach a 14-day streak', test: (p) => p.longestStreak >= 14 },
]

export function ingredients(profile: Profile): Ingredient[] {
  const bought = new Set(profile.ownedIngredients ?? [])
  return RULES.map(({ test, ...rest }) => {
    const owned = bought.has(rest.id)
    const earned = test(profile)
    return { ...rest, price: PRICES[rest.id], owned, earned, unlocked: owned || earned }
  })
}

/** Spend XP on an ingredient. Throws a readable message when it cannot be bought. */
export function buyIngredient(profile: Profile, id: IngredientId): Profile {
  const item = ingredients(profile).find((i) => i.id === id)
  if (!item) throw new Error('That ingredient does not exist.')
  if (item.unlocked) throw new Error(`You already have ${item.name.toLowerCase()}.`)
  if (availableXp(profile) < item.price) throw new Error(`You need ${item.price - availableXp(profile)} more XP for ${item.name.toLowerCase()}.`)
  return { ...profile, spentXp: (profile.spentXp ?? 0) + item.price, ownedIngredients: [...(profile.ownedIngredients ?? []), id] }
}

export function newlyUnlocked(before: Profile, after: Profile): Ingredient[] {
  const had = new Set(ingredients(before).filter((i) => i.unlocked).map((i) => i.id))
  return ingredients(after).filter((i) => i.unlocked && !had.has(i.id))
}
