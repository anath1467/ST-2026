// Buying and wearing wardrobe items. Pure rules, like progress.ts. The SQL buy_cosmetic() and set_outfit()
// functions repeat them for cloud accounts.
import { COSMETIC_BY_ID, COSMETICS, cleanOutfit, DEFAULT_SKIN, isAvatarKind, RARITIES, SLOTS, type CosmeticDef, type ItemKind, type Look, type Outfit, type Slot } from './cosmeticData'
import { availableXp, levelFromXp, type Profile } from './progress'

export type { CosmeticDef, ItemKind, Outfit, Slot }

type Progress = Pick<Profile, 'xp' | 'longestStreak' | 'goalDays' | 'cramsCompleted'>

/** What still stands between a player and an item, other than XP. Empty when nothing does. */
export function missingRequirements(profile: Progress, def: CosmeticDef): string[] {
  const out: string[] = []
  if (levelFromXp(profile.xp) < def.level) out.push(`Reach level ${def.level}`)
  if (profile.longestStreak < def.streak) out.push(`Reach a ${def.streak}-day streak`)
  if (profile.goalDays < def.goals) out.push(`Hit your daily goal ${def.goals} times`)
  if (profile.cramsCompleted < def.crams) out.push(`Finish ${def.crams} Instant Ramen ${def.crams === 1 ? 'cram' : 'crams'}`)
  return out
}

export const owns = (profile: Pick<Profile, 'ownedCosmetics'>, id: string) => (profile.ownedCosmetics ?? []).includes(id)

/** Buy an item with XP. Throws a readable message when it cannot be bought. */
export function buyCosmetic(profile: Profile, id: string): Profile {
  const def = COSMETIC_BY_ID[id]
  if (!def) throw new Error('That item does not exist.')
  if (owns(profile, id)) throw new Error(`You already own ${def.name.toLowerCase()}.`)
  const missing = missingRequirements(profile, def)
  if (missing.length) throw new Error(`${missing[0]} first.`)
  const spendable = availableXp(profile)
  if (spendable < def.price) throw new Error(`You need ${def.price - spendable} more XP for ${def.name.toLowerCase()}.`)
  return { ...profile, spentXp: (profile.spentXp ?? 0) + def.price, ownedCosmetics: [...(profile.ownedCosmetics ?? []), id] }
}

/** Wear an item, or take the slot off with null. Only owned items can be worn. */
export function wear(profile: Profile, slot: Slot, id: string | null): Profile {
  const outfit: Outfit = { ...(profile.outfit ?? {}) }
  if (id === null) {
    delete outfit[slot]
  } else {
    const def = COSMETIC_BY_ID[id]
    if (!def || def.slot !== slot) throw new Error('That does not go there.')
    if (!owns(profile, id)) throw new Error('Buy that first.')
    outfit[slot] = id
  }
  return { ...profile, outfit }
}

/** Keeps the owned items of an outfit, so a stale or tampered outfit never shows something unbought. */
export function ownedOutfit(profile: Pick<Profile, 'ownedCosmetics' | 'outfit'>): Outfit {
  const clean = cleanOutfit(profile.outfit)
  const out: Outfit = {}
  for (const { id: slot } of SLOTS) {
    const id = clean[slot]
    if (id && owns(profile, id)) out[slot] = id
  }
  return out
}

/** Builds a full look from a character id and an outfit that may have come from another player. */
export const lookOf = (base: string | undefined, outfit?: unknown): Look => ({ ...cleanOutfit(outfit), base: base ?? '' })

export const itemsIn = (slot: ItemKind) => COSMETICS.filter((c) => c.slot === slot)

/** How much of the wardrobe is owned, for the headline on the wardrobe page. */
export function collection(profile: Pick<Profile, 'ownedCosmetics'>) {
  const avatar = COSMETICS.filter((c) => isAvatarKind(c.slot))
  const wallpapers = COSMETICS.filter((c) => c.slot === 'wallpaper')
  const sounds = COSMETICS.filter((c) => c.slot === 'sound')
  const themes = COSMETICS.filter((c) => c.slot === 'skin')
  const has = (list: CosmeticDef[]) => list.filter((c) => owns(profile, c.id)).length
  return {
    avatar: { owned: has(avatar), total: avatar.length },
    wallpapers: { owned: has(wallpapers), total: wallpapers.length },
    sounds: { owned: has(sounds), total: sounds.length },
    themes: { owned: has(themes), total: themes.length },
  }
}

const pick = <T>(list: readonly T[], rng: () => number): T => list[Math.min(list.length - 1, Math.floor(rng() * list.length))]

/** A random outfit from what the player owns: one owned item for every slot that has any. */
export function randomOutfit(profile: Pick<Profile, 'ownedCosmetics'>, rng: () => number = Math.random): Outfit {
  const out: Outfit = {}
  for (const { id: slot } of SLOTS) {
    const mine = itemsIn(slot).filter((c) => owns(profile, c.id))
    if (mine.length) out[slot] = pick(mine, rng).id
  }
  return out
}

/** A random wallpaper from the free ones plus the ones owned, different from the current one when there is a choice. */
export function randomWallpaper(profile: Pick<Profile, 'ownedCosmetics'>, freeIds: readonly string[], current?: string, rng: () => number = Math.random): string {
  const all = [...freeIds, ...itemsIn('wallpaper').filter((c) => owns(profile, c.id)).map((c) => c.id)]
  const others = all.filter((id) => id !== current)
  return pick(others.length ? others : all, rng)
}

/**
 * The theme to draw: the one picked, if it is Classic or a real theme the player owns. Anything else, like a
 * stale choice or an edited setting, falls back to Classic so nobody wears a theme they have not bought.
 */
export function resolveSkin(chosen: string | undefined, ownedCosmetics: readonly string[]): string {
  if (!chosen || chosen === DEFAULT_SKIN) return DEFAULT_SKIN
  return COSMETIC_BY_ID[chosen]?.slot === 'skin' && ownedCosmetics.includes(chosen) ? chosen : DEFAULT_SKIN
}

const RARITY_RANK: Record<string, number> = Object.fromEntries(RARITIES.map((r, i) => [r.id, i]))

/** Rarest first, then by name, so a collection opens with its best items. */
export const byRarity = (list: readonly CosmeticDef[]): CosmeticDef[] =>
  [...list].sort((a, b) => RARITY_RANK[b.rarity] - RARITY_RANK[a.rarity] || a.name.localeCompare(b.name))

/** Everything the player owns in a kind of item (every avatar slot when omitted), rarest first. */
export const ownedItems = (profile: Pick<Profile, 'ownedCosmetics'>, kind?: ItemKind): CosmeticDef[] =>
  byRarity(COSMETICS.filter((c) => owns(profile, c.id) && (kind ? c.slot === kind : isAvatarKind(c.slot))))
