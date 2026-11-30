// The avatar wardrobe: what exists, what it costs and what it takes to unlock.
// Plain data with no imports, so the SQL migration is generated from it and a test checks they match.
// The drawings live in src/components/avatarArt.tsx, keyed by the same ids.

/** The places on an avatar that can hold an item. */
export type Slot = 'hat' | 'eyes' | 'neck' | 'backdrop' | 'frame' | 'aura' | 'colour'
/** Everything in the shop: avatar items, and wallpapers, sound packs and themes, which the app uses instead of the avatar. */
export type ItemKind = Slot | 'wallpaper' | 'sound' | 'skin'
export type Rarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary'

export interface CosmeticDef {
  id: string
  slot: ItemKind
  name: string
  rarity: Rarity
  /** XP it costs. Spent XP comes out of the same pool as bowl toppings. */
  price: number
  /** Lifetime-XP level needed before it can be bought. Spending never lowers the level. */
  level: number
  /** Longest streak (days) needed. 0 means none. */
  streak: number
  /** Daily goals hit needed. */
  goals: number
  /** Instant Ramen crams finished needed. */
  crams: number
}

/** Is this item worn on the avatar, as opposed to a wallpaper, sound pack or theme? */
export const isAvatarKind = (kind: ItemKind): kind is Slot => kind !== 'wallpaper' && kind !== 'sound' && kind !== 'skin'

/** The theme everybody has: the look Noodle always had. Not sold. */
export const DEFAULT_SKIN = 'classic'

export const SLOTS: { id: Slot; name: string }[] = [
  { id: 'hat', name: 'Hats' },
  { id: 'eyes', name: 'Eyewear' },
  { id: 'neck', name: 'Neckwear' },
  { id: 'backdrop', name: 'Backdrops' },
  { id: 'frame', name: 'Frames' },
  { id: 'aura', name: 'Auras' },
  { id: 'colour', name: 'Colourways' },
]

export const RARITIES: { id: Rarity; name: string }[] = [
  { id: 'common', name: 'Common' },
  { id: 'uncommon', name: 'Uncommon' },
  { id: 'rare', name: 'Rare' },
  { id: 'epic', name: 'Epic' },
  { id: 'legendary', name: 'Legendary' },
]

/** The level each rarity needs. Level 12 is 6,600 lifetime XP, so legendary items take weeks. */
const LEVEL: Record<Rarity, number> = { common: 1, uncommon: 3, rare: 6, epic: 9, legendary: 12 }

interface Gates {
  streak?: number
  goals?: number
  crams?: number
}

function item(slot: ItemKind, id: string, name: string, rarity: Rarity, price: number, gates: Gates = {}): CosmeticDef {
  return { id, slot, name, rarity, price, level: LEVEL[rarity], streak: gates.streak ?? 0, goals: gates.goals ?? 0, crams: gates.crams ?? 0 }
}

export const COSMETICS: CosmeticDef[] = [
  // Hats
  item('hat', 'hachimaki', 'Headband', 'common', 250),
  item('hat', 'sprout', 'Sprout', 'common', 300),
  item('hat', 'beanie', 'Beanie', 'common', 350),
  item('hat', 'kasa', 'Straw hat', 'common', 400),
  item('hat', 'party', 'Party hat', 'uncommon', 650),
  item('hat', 'toque', "Chef's toque", 'uncommon', 700),
  item('hat', 'sakura', 'Sakura crown', 'uncommon', 800),
  item('hat', 'tophat', 'Top hat', 'uncommon', 850),
  item('hat', 'gradcap', 'Graduation cap', 'uncommon', 900),
  item('hat', 'halo', 'Halo', 'rare', 1600),
  item('hat', 'horns', 'Devil horns', 'rare', 1700),
  item('hat', 'wizard', 'Wizard hat', 'rare', 1800),
  item('hat', 'propeller', 'Propeller cap', 'rare', 2000),
  item('hat', 'ramenbowl', 'Ramen bowl helmet', 'rare', 2300),
  item('hat', 'pirate', 'Pirate hat', 'epic', 4200),
  item('hat', 'kabuto', 'Kabuto helmet', 'epic', 4800, { goals: 10 }),
  item('hat', 'crown', 'Crown', 'legendary', 9500, { streak: 14 }),
  item('hat', 'goldkabuto', 'Golden kabuto', 'legendary', 14000, { goals: 30 }),

  // Eyewear
  item('eyes', 'roundglasses', 'Round glasses', 'common', 300),
  item('eyes', 'shades', 'Sunglasses', 'uncommon', 700),
  item('eyes', 'monocle', 'Monocle', 'uncommon', 750),
  item('eyes', 'heartshades', 'Heart shades', 'uncommon', 800),
  item('eyes', 'eyepatch', 'Eyepatch', 'rare', 1500),
  item('eyes', 'starshades', 'Star shades', 'rare', 1700),
  item('eyes', 'threed', '3D glasses', 'rare', 1900),
  item('eyes', 'goggles', 'Goggles', 'rare', 2000),
  item('eyes', 'visor', 'Neon visor', 'epic', 4500),
  item('eyes', 'analyser', 'Analyser lens', 'epic', 5200, { crams: 5 }),

  // Neckwear
  item('neck', 'scarf', 'Red scarf', 'common', 300),
  item('neck', 'bowtie', 'Bow tie', 'common', 350),
  item('neck', 'bandana', 'Bandana', 'common', 400),
  item('neck', 'bell', 'Bell collar', 'uncommon', 650),
  item('neck', 'necktie', 'Necktie', 'uncommon', 700),
  item('neck', 'lei', 'Flower lei', 'uncommon', 900),
  item('neck', 'noodlescarf', 'Noodle scarf', 'rare', 2200),
  item('neck', 'medal', 'Gold medal', 'rare', 2600, { goals: 5 }),
  item('neck', 'chain', 'Gold chain', 'epic', 5000),
  item('neck', 'pendant', 'Star pendant', 'epic', 6000, { streak: 7 }),

  // Backdrops
  item('backdrop', 'peach', 'Peach', 'common', 250),
  item('backdrop', 'mint', 'Mint', 'common', 250),
  item('backdrop', 'stripes', 'Candy stripes', 'common', 350),
  item('backdrop', 'checker', 'Checkerboard', 'common', 400),
  item('backdrop', 'dusk', 'Dusk', 'uncommon', 700),
  item('backdrop', 'stars', 'Night sky', 'uncommon', 900),
  item('backdrop', 'waves', 'Seigaiha waves', 'uncommon', 950),
  item('backdrop', 'steam', 'Ramen steam', 'rare', 1800),
  item('backdrop', 'fuji', 'Fuji sunrise', 'rare', 2200),
  item('backdrop', 'rain', 'Neon rain', 'rare', 2500),
  item('backdrop', 'city', 'Neon city', 'epic', 5500),
  item('backdrop', 'aurora', 'Aurora', 'legendary', 11000, { streak: 14 }),

  // Frames
  item('frame', 'bronze', 'Bronze ring', 'common', 300),
  item('frame', 'silver', 'Silver ring', 'uncommon', 800),
  item('frame', 'sakuraring', 'Sakura ring', 'uncommon', 900),
  item('frame', 'gold', 'Gold ring', 'rare', 2200),
  item('frame', 'neonring', 'Neon ring', 'epic', 4500),
  item('frame', 'rainbow', 'Rainbow ring', 'epic', 5500),
  item('frame', 'flames', 'Ring of flames', 'legendary', 10000, { streak: 30 }),
  item('frame', 'diamond', 'Diamond ring', 'legendary', 12000, { goals: 40 }),

  // Auras
  item('aura', 'sparkles', 'Sparkles', 'uncommon', 800),
  item('aura', 'notes', 'Music notes', 'uncommon', 850),
  item('aura', 'hearts', 'Hearts', 'uncommon', 900),
  item('aura', 'bubbles', 'Bubbles', 'rare', 1700),
  item('aura', 'snow', 'Snowfall', 'rare', 1800),
  item('aura', 'petals', 'Petal storm', 'rare', 2000),
  item('aura', 'embers', 'Embers', 'epic', 5000),
  item('aura', 'lightning', 'Lightning', 'epic', 5800),

  // Colourways
  item('colour', 'ember', 'Ember', 'common', 400),
  item('colour', 'ocean', 'Ocean', 'common', 400),
  item('colour', 'forest', 'Forest', 'uncommon', 800),
  item('colour', 'grape', 'Grape', 'uncommon', 800),
  item('colour', 'blossom', 'Blossom', 'uncommon', 900),
  item('colour', 'ghost', 'Ghost', 'rare', 1900),
  item('colour', 'midnight', 'Midnight', 'rare', 2200),
  item('colour', 'neon', 'Neon', 'epic', 4800),
  item('colour', 'gilded', 'Gilded', 'epic', 5200),

  // Wallpapers. The Japanese scenes (Neon city, Cherry blossoms, Fuji, Koi pond, Sky lanterns) are free and are not listed here.
  item('wallpaper', 'wp-gradient-cotton', 'Cotton candy', 'common', 500),
  item('wallpaper', 'wp-gradient-ocean', 'Ocean mist', 'common', 500),
  item('wallpaper', 'wp-gradient-smoke', 'Smoke', 'common', 600),
  item('wallpaper', 'wp-snow', 'Snowfall', 'common', 600),
  item('wallpaper', 'wp-bubbles-ocean', 'Ocean depths', 'common', 650),
  item('wallpaper', 'wp-bubbles-soda', 'Soda pop', 'common', 700),
  item('wallpaper', 'wp-clouds-sunny', 'Sunny sky', 'common', 700),
  item('wallpaper', 'wp-confetti', 'Confetti', 'common', 750),
  item('wallpaper', 'wp-stars-deep', 'Deep space', 'common', 800),
  item('wallpaper', 'wp-hex', 'Honeycomb', 'common', 800),
  item('wallpaper', 'wp-autumn', 'Autumn leaves', 'uncommon', 1200),
  item('wallpaper', 'wp-gradient-haze', 'Sunset haze', 'uncommon', 1300),
  item('wallpaper', 'wp-clouds-pink', 'Pink clouds', 'uncommon', 1300),
  item('wallpaper', 'wp-bubbles-soap', 'Soap bubbles', 'uncommon', 1400),
  item('wallpaper', 'wp-stars-meteor', 'Meteor shower', 'uncommon', 1500),
  item('wallpaper', 'wp-wave-sunset', 'Sunset sea', 'uncommon', 1500),
  item('wallpaper', 'wp-wave-mint', 'Mint tide', 'uncommon', 1600),
  item('wallpaper', 'wp-mountain-alpine', 'Alpine dawn', 'uncommon', 1700),
  item('wallpaper', 'wp-fireflies', 'Fireflies', 'uncommon', 1700),
  item('wallpaper', 'wp-triangles', 'Shards', 'uncommon', 1800),
  item('wallpaper', 'wp-bubbles-champagne', 'Champagne', 'uncommon', 1800),
  item('wallpaper', 'wp-glitter', 'Glitter', 'uncommon', 1900),
  item('wallpaper', 'wp-ash', 'Ash and embers', 'uncommon', 1900),
  item('wallpaper', 'wp-mountain-desert', 'Desert dusk', 'uncommon', 2000),
  item('wallpaper', 'wp-gradient-toxic', 'Toxic', 'rare', 3100),
  item('wallpaper', 'wp-stars-constellation', 'Constellations', 'rare', 3200),
  item('wallpaper', 'wp-plankton', 'Glow plankton', 'rare', 3300),
  item('wallpaper', 'wp-matrix', 'Green code', 'rare', 3400),
  item('wallpaper', 'wp-cipher', 'Blue cipher', 'rare', 3400),
  item('wallpaper', 'wp-lava', 'Lava lamp', 'rare', 3600),
  item('wallpaper', 'wp-orbits', 'Orbit rings', 'rare', 3700),
  item('wallpaper', 'wp-vapor', 'Vaporwave', 'rare', 3800),
  item('wallpaper', 'wp-mountain-arctic', 'Arctic night', 'rare', 3900),
  item('wallpaper', 'wp-synth', 'Synthwave', 'rare', 4000),
  item('wallpaper', 'wp-jellyfish', 'Jellyfish', 'rare', 4200),
  item('wallpaper', 'wp-storm', 'Thunderstorm', 'rare', 4400),
  item('wallpaper', 'wp-wave-midnight', 'Midnight ocean', 'rare', 3000),
  item('wallpaper', 'wp-aurora-north', 'Northern lights', 'rare', 3500),
  item('wallpaper', 'wp-stars-warp', 'Warp speed', 'epic', 6000),
  item('wallpaper', 'wp-aurora-violet', 'Violet aurora', 'epic', 6500),
  item('wallpaper', 'wp-tron', 'Blue grid', 'epic', 6800),
  item('wallpaper', 'wp-grid-orange', 'Sunset grid', 'epic', 6800),
  item('wallpaper', 'wp-redalert', 'Red alert', 'epic', 7200),
  item('wallpaper', 'wp-goldcode', 'Gold code', 'epic', 7800),
  item('wallpaper', 'wp-wave-lava', 'Lava flow', 'epic', 8200),
  item('wallpaper', 'wp-monsoon', 'Monsoon', 'epic', 8600),
  item('wallpaper', 'wp-aurora-solar', 'Solar flare', 'legendary', 13000, { streak: 14 }),
  item('wallpaper', 'wp-glitchpink', 'Pink glitch', 'legendary', 14000, { goals: 25 }),
  item('wallpaper', 'wp-nebula', 'Nebula', 'legendary', 16000, { streak: 21 }),
  item('wallpaper', 'wp-eclipse', 'Total eclipse', 'legendary', 18000, { goals: 50 }),

  // Sound packs: what taps, right and wrong answers and level-ups sound like. The sounds are made in
  // src/lib/soundPacks.ts, keyed by the same ids. Classic Noodle is free and is not sold.
  item('sound', 'sfx-bubbles', 'Bubble pop', 'common', 450),
  item('sound', 'sfx-woodblock', 'Wood block', 'common', 500),
  item('sound', 'sfx-chiptune', '8-bit', 'common', 600),
  item('sound', 'sfx-chimes', 'Wind chimes', 'uncommon', 1100),
  item('sound', 'sfx-marimba', 'Marimba', 'uncommon', 1200),
  item('sound', 'sfx-koto', 'Koto', 'uncommon', 1400),
  item('sound', 'sfx-arcade', 'Arcade cabinet', 'rare', 2800),
  item('sound', 'sfx-taiko', 'Taiko drums', 'rare', 3200),
  item('sound', 'sfx-glass', 'Glass harp', 'rare', 3600),
  item('sound', 'sfx-synthwave', 'Synthwave', 'epic', 6500),
  item('sound', 'sfx-laser', 'Laser blasters', 'epic', 7200),
  item('sound', 'sfx-orchestra', 'Orchestra hits', 'legendary', 12000, { streak: 14 }),

  // Themes: how the buttons, panels, nav bar and colours look across the whole app. Each has a night and a day
  // palette and its own shapes in src/themes.css, keyed by the same ids. Classic Noodle is free and is not sold.
  item('skin', 'theme-matcha', 'Matcha', 'common', 600),
  item('skin', 'theme-blush', 'Blush', 'common', 650),
  item('skin', 'theme-deepsea', 'Deep sea', 'common', 700),
  item('skin', 'theme-cloud', 'Cloud', 'uncommon', 1500),
  item('skin', 'theme-sunset', 'Sunset', 'uncommon', 1700),
  item('skin', 'theme-paper', 'Paper', 'uncommon', 1900),
  item('skin', 'theme-terminal', 'Terminal', 'rare', 3500),
  item('skin', 'theme-arcade', 'Arcade', 'rare', 3900),
  item('skin', 'theme-neon', 'Neon nights', 'epic', 7000),
  item('skin', 'theme-glass', 'Frosted glass', 'epic', 7600),
  item('skin', 'theme-gilded', 'Gilded temple', 'legendary', 15000, { goals: 30 }),
  item('skin', 'theme-contrast', 'High contrast', 'common', 500),
  item('skin', 'theme-lavender', 'Lavender', 'common', 600),
  item('skin', 'theme-coral', 'Coral reef', 'common', 700),
  item('skin', 'theme-graphite', 'Graphite', 'uncommon', 1500),
  item('skin', 'theme-bubble', 'Bubble', 'uncommon', 1600),
  item('skin', 'theme-library', 'Old library', 'uncommon', 1800),
  item('skin', 'theme-blueprint', 'Blueprint', 'rare', 3600),
  item('skin', 'theme-ember', 'Ember', 'rare', 3800),
  item('skin', 'theme-vapor', 'Vaporwave', 'rare', 4000),
  item('skin', 'theme-aurora', 'Aurora', 'epic', 7200),
  item('skin', 'theme-cyber', 'Cyberpunk', 'epic', 7800),
  item('skin', 'theme-holo', 'Holographic', 'legendary', 16000, { streak: 21 }),
  item('wallpaper', 'wp-orbital-garden', 'Orbital Garden', 'common', 800),
  item('skin', 'theme-orbital-garden', 'Orbital Garden', 'common', 800),
  item('wallpaper', 'wp-clockwork', 'Clockwork Observatory', 'common', 825),
  item('skin', 'theme-clockwork', 'Clockwork Observatory', 'common', 825),
  item('wallpaper', 'wp-crystal-cavern', 'Crystal Cavern', 'common', 850),
  item('skin', 'theme-crystal-cavern', 'Crystal Cavern', 'common', 850),
  item('wallpaper', 'wp-paper-sea', 'Paper Sea', 'common', 875),
  item('skin', 'theme-paper-sea', 'Paper Sea', 'common', 875),
  item('wallpaper', 'wp-dream-railway', 'Dream Railway', 'common', 900),
  item('skin', 'theme-dream-railway', 'Dream Railway', 'common', 900),
  item('wallpaper', 'wp-bamboo-moon', 'Bamboo Moon', 'common', 925),
  item('skin', 'theme-bamboo-moon', 'Bamboo Moon', 'common', 925),
  item('wallpaper', 'wp-floating-islands', 'Floating Islands', 'common', 950),
  item('skin', 'theme-floating-islands', 'Floating Islands', 'common', 950),
  item('wallpaper', 'wp-prism-rain', 'Prism Rain', 'common', 975),
  item('skin', 'theme-prism-rain', 'Prism Rain', 'common', 975),
  item('wallpaper', 'wp-living-reef', 'Living Reef', 'common', 1000),
  item('skin', 'theme-living-reef', 'Living Reef', 'common', 1000),
  item('wallpaper', 'wp-celestial-library', 'Celestial Library', 'common', 1025),
  item('skin', 'theme-celestial-library', 'Celestial Library', 'common', 1025),
]

/** What a player wears besides the character itself. Missing means nothing in that slot. */
export type Outfit = Partial<Record<Slot, string>>

/** A whole avatar: the character plus its outfit. This is what other players see. */
export type Look = Outfit & { base: string }

export const COSMETIC_BY_ID: Record<string, CosmeticDef> = Object.fromEntries(COSMETICS.map((c) => [c.id, c]))

/** Keeps only real items that sit in the slot they were given. Anything else, like data from the network, is dropped. */
export function cleanOutfit(input: unknown): Outfit {
  const out: Outfit = {}
  if (!input || typeof input !== 'object') return out
  for (const { id: slot } of SLOTS) {
    const value = (input as Record<string, unknown>)[slot]
    if (typeof value === 'string' && COSMETIC_BY_ID[value]?.slot === slot) out[slot] = value
  }
  return out
}
