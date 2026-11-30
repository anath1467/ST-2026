import { useId, type ReactNode } from 'react'
import { cleanOutfit, COSMETIC_BY_ID, type Look, type Outfit } from '../lib/cosmeticData'
import { sfx } from '../lib/sound'
import { ANCHOR, AURA, BACKDROP, ColourFilter, EYES, FRAME, HAT, NECK } from './avatarArt'

// Showdown avatars: eight little Japanese characters drawn as inline SVG in the same sticker style
// as the rest of the app (ink outline, flat colour). Drawn in a 64 x 64 box.

const INK = 'var(--line)'
const W = 3

const line = { stroke: INK, strokeWidth: W, strokeLinejoin: 'round', strokeLinecap: 'round' } as const

function Stroke({ d, w = W }: { d: string; w?: number }) {
  return <path d={d} fill="none" stroke={INK} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" />
}

function Dot({ x, y, r = 2.3 }: { x: number; y: number; r?: number }) {
  return <circle cx={x} cy={y} r={r} fill={INK} />
}

export interface AvatarInfo {
  id: string
  name: string
  art: ReactNode
}

export const AVATARS: AvatarInfo[] = [
  {
    id: 'neko',
    name: 'Maneki-neko',
    art: (
      <>
        <path d="M14 28 L12 6 L29 17 Z" fill="#FFF8EC" {...line} />
        <path d="M50 28 L52 6 L35 17 Z" fill="#FFF8EC" {...line} />
        <path d="M16 20 L15 11 L23 16 Z" fill="#FF7EB6" />
        <path d="M48 20 L49 11 L41 16 Z" fill="#FF7EB6" />
        <ellipse cx="32" cy="36" rx="22" ry="19" fill="#FFF8EC" {...line} />
        <ellipse cx="45" cy="28" rx="6" ry="5" fill="#FFC94A" />
        <Stroke d="M19 34 q3 -4 6 0" />
        <Stroke d="M39 34 q3 -4 6 0" />
        <path d="M29.5 39 h5 l-2.5 3 Z" fill="#FF7EB6" {...line} strokeWidth={2} />
        <Stroke d="M32 42 v2 M32 44 q-3 3 -6 1 M32 44 q3 3 6 1" w={2} />
        <Stroke d="M8 38 l8 1 M8 44 l8 -2 M56 38 l-8 1 M56 44 l-8 -2" w={2} />
        <Stroke d="M17 51 q15 9 30 0" w={6} />
        <path d="M17 51 q15 9 30 0" fill="none" stroke="#E2452B" strokeWidth={3} strokeLinecap="round" />
        <circle cx="32" cy="57" r="3.5" fill="#FFC94A" {...line} strokeWidth={2} />
      </>
    ),
  },
  {
    id: 'kitsune',
    name: 'Kitsune',
    art: (
      <>
        <path d="M11 32 L9 5 L29 18 Z" fill="#FF7A45" {...line} />
        <path d="M53 32 L55 5 L35 18 Z" fill="#FF7A45" {...line} />
        <path d="M13 22 L12 12 L21 18 Z" fill="#FFE7A8" />
        <path d="M51 22 L52 12 L43 18 Z" fill="#FFE7A8" />
        <path d="M7 30 Q32 8 57 30 Q54 50 32 60 Q10 50 7 30 Z" fill="#FF7A45" {...line} />
        <path d="M8 33 Q22 34 32 59 Q12 52 8 33 Z" fill="#FFF8EC" />
        <path d="M56 33 Q42 34 32 59 Q52 52 56 33 Z" fill="#FFF8EC" />
        <Stroke d="M16 31 l8 3 M48 31 l-8 3" w={3.5} />
        <path d="M14 26 l5 2 M50 26 l-5 2" stroke="#E2452B" strokeWidth={3} strokeLinecap="round" />
        <ellipse cx="32" cy="53" rx="3.5" ry="2.6" fill={INK} />
      </>
    ),
  },
  {
    id: 'tanuki',
    name: 'Tanuki',
    art: (
      <>
        <circle cx="14" cy="18" r="7.5" fill="#8A5A2B" {...line} />
        <circle cx="50" cy="18" r="7.5" fill="#8A5A2B" {...line} />
        <ellipse cx="32" cy="37" rx="23" ry="20" fill="#A9743A" {...line} />
        <ellipse cx="32" cy="45" rx="13" ry="10" fill="#FFE7A8" />
        <ellipse cx="21" cy="33" rx="6.5" ry="5" fill="#3A2A1A" transform="rotate(-20 21 33)" />
        <ellipse cx="43" cy="33" rx="6.5" ry="5" fill="#3A2A1A" transform="rotate(20 43 33)" />
        <circle cx="21" cy="33" r="2" fill="#fff" />
        <circle cx="43" cy="33" r="2" fill="#fff" />
        <ellipse cx="32" cy="41" rx="3.5" ry="2.5" fill={INK} />
        <Stroke d="M32 43 v2 M32 45 q-3 3 -6 1 M32 45 q3 3 6 1" w={2} />
        <path d="M32 3 q12 1 12 10 q-12 0 -12 -10 Z" fill="#5BE0A6" {...line} strokeWidth={2.5} />
      </>
    ),
  },
  {
    id: 'shiba',
    name: 'Shiba',
    art: (
      <>
        <path d="M9 30 L11 6 L29 17 Z" fill="#E9A84A" {...line} />
        <path d="M55 30 L53 6 L35 17 Z" fill="#E9A84A" {...line} />
        <path d="M14 21 L15 12 L23 17 Z" fill="#FFE7A8" />
        <path d="M50 21 L49 12 L41 17 Z" fill="#FFE7A8" />
        <ellipse cx="32" cy="37" rx="23" ry="20" fill="#E9A84A" {...line} />
        <path d="M32 22 Q16 25 14 41 Q20 55 32 55 Q44 55 50 41 Q48 25 32 22 Z" fill="#FFF4DE" />
        <Dot x={24} y={35} />
        <Dot x={40} y={35} />
        <circle cx="24" cy="28" r="1.8" fill="#FFF4DE" />
        <circle cx="40" cy="28" r="1.8" fill="#FFF4DE" />
        <ellipse cx="32" cy="43" rx="3.6" ry="2.6" fill={INK} />
        <Stroke d="M32 45.5 v3 M32 48.5 q-4 4 -7 1 M32 48.5 q4 4 7 1" w={2.2} />
      </>
    ),
  },
  {
    id: 'daruma',
    name: 'Daruma',
    art: (
      <>
        <circle cx="32" cy="34" r="27" fill="#E2452B" {...line} />
        <ellipse cx="32" cy="29" rx="18" ry="15.5" fill="#FFF8EC" {...line} strokeWidth={2.5} />
        <Stroke d="M15 21 q7 -7 14 0 M35 21 q7 -7 14 0" w={4} />
        <circle cx="24" cy="30" r="4.2" fill="#fff" {...line} strokeWidth={2.2} />
        <circle cx="40" cy="30" r="4.2" fill="#fff" {...line} strokeWidth={2.2} />
        <Dot x={24} y={30} r={2} />
        <Stroke d="M18 39 q7 -4 14 1 q7 -5 14 -1" w={3} />
        <path d="M11 51 Q32 63 53 51" fill="none" stroke="#FFC94A" strokeWidth={5} strokeLinecap="round" />
      </>
    ),
  },
  {
    id: 'onigiri',
    name: 'Onigiri',
    art: (
      <>
        <path d="M32 5 Q37 5 41 12 L56 46 Q60 58 49 58 L15 58 Q4 58 8 46 L23 12 Q27 5 32 5 Z" fill="#FFF8EC" {...line} />
        <path d="M10 44 L54 44 L55 52 Q56 58 49 58 L15 58 Q8 58 9 52 Z" fill="#1F3B2C" {...line} strokeWidth={2.5} />
        <Dot x={25} y={29} />
        <Dot x={39} y={29} />
        <circle cx="19.5" cy="35" r="3" fill="#FF7EB6" opacity="0.75" />
        <circle cx="44.5" cy="35" r="3" fill="#FF7EB6" opacity="0.75" />
        <Stroke d="M28.5 34 q3.5 3.5 7 0" w={2.5} />
        <circle cx="32" cy="16" r="1.4" fill="#E6D9BE" />
      </>
    ),
  },
  {
    id: 'oni',
    name: 'Oni',
    art: (
      <>
        <path d="M19 20 L15 3 L30 14 Z" fill="#FFF8EC" {...line} />
        <path d="M45 20 L49 3 L34 14 Z" fill="#FFF8EC" {...line} />
        <circle cx="32" cy="37" r="24" fill="#E2452B" {...line} />
        <Stroke d="M15 27 L28 33 M49 27 L36 33" w={4} />
        <circle cx="22.5" cy="37" r="4" fill="#fff" {...line} strokeWidth={2.2} />
        <circle cx="41.5" cy="37" r="4" fill="#fff" {...line} strokeWidth={2.2} />
        <Dot x={23.5} y={37.5} r={1.8} />
        <Dot x={40.5} y={37.5} r={1.8} />
        <path d="M18 47 Q32 58 46 47 Q32 51 18 47 Z" fill="#fff" {...line} strokeWidth={2.5} />
        <path d="M22 49 L24.5 43 L27.5 50 Z" fill="#fff" {...line} strokeWidth={2} />
        <path d="M42 49 L39.5 43 L36.5 50 Z" fill="#fff" {...line} strokeWidth={2} />
      </>
    ),
  },
  {
    id: 'koi',
    name: 'Koi',
    art: (
      <>
        <path d="M46 32 L61 18 Q56 32 61 46 Z" fill="#FF7A45" {...line} />
        <ellipse cx="28" cy="32" rx="22" ry="15" fill="#FFF8EC" {...line} />
        <ellipse cx="30" cy="25" rx="10" ry="6" fill="#FF7A45" />
        <ellipse cx="38" cy="39" rx="7" ry="4" fill="#FF7A45" />
        <path d="M24 44 Q28 56 38 50 Z" fill="#FF7A45" {...line} strokeWidth={2.5} />
        <Dot x={14} y={29} />
        <Stroke d="M7 35 q3 2 6 0" w={2} />
        <Stroke d="M20 22 q2 5 0 10" w={1.8} />
        <circle cx="6" cy="20" r="2.5" fill="none" stroke="#8CC0EB" strokeWidth={2} />
        <circle cx="11" cy="12" r="1.6" fill="none" stroke="#8CC0EB" strokeWidth={2} />
      </>
    ),
  },
]

export const DEFAULT_AVATAR = AVATARS[0].id

/** Accepts any string from the network and returns a real avatar id. */
export function safeAvatar(id: unknown): string {
  return AVATARS.some((a) => a.id === id) ? (id as string) : DEFAULT_AVATAR
}

/**
 * A character, plus anything worn on it. Pass `look` for a full avatar (the character and its outfit),
 * or just `id` for a bare character. Layers go: backdrop, character, neck, eyes, hat, aura, frame.
 */
export function Avatar({ id, look, size = 40, className }: { id?: string; look?: Look; size?: number; className?: string }) {
  const u = useId().replace(/W/g, '')
  const avatar = AVATARS.find((a) => a.id === (look?.base ?? id)) ?? AVATARS[0]
  const outfit = look ? cleanOutfit(look) : {}
  const worn = Object.values(outfit)
  if (!worn.length) {
    return (
      <svg viewBox="0 0 64 64" width={size} height={size} className={className} role="img" aria-label={avatar.name}>
        {avatar.art}
      </svg>
    )
  }
  const a = ANCHOR[avatar.id]
  const place = ([x, y, s]: [number, number, number]) => `translate(${x} ${y}) scale(${s})`
  const label = `${avatar.name}, wearing ${worn.map((w) => COSMETIC_BY_ID[w]?.name.toLowerCase()).join(', ')}`
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className={className} role="img" aria-label={label}>
      <defs>
        {outfit.colour && <ColourFilter id={`${u}c`} name={outfit.colour} />}
        <clipPath id={`${u}k`}>
          <rect width="64" height="64" rx="10" />
        </clipPath>
      </defs>
      {outfit.backdrop && <g clipPath={`url(#${u}k)`}>{BACKDROP[outfit.backdrop]?.(u)}</g>}
      <g filter={outfit.colour ? `url(#${u}c)` : undefined}>{avatar.art}</g>
      {outfit.neck && <g transform={place(a.neck)}>{NECK[outfit.neck]}</g>}
      {outfit.eyes && <g transform={place(a.eyes)}>{EYES[outfit.eyes]}</g>}
      {outfit.hat && <g transform={place(a.hat)}>{HAT[outfit.hat]}</g>}
      {outfit.aura && AURA[outfit.aura]?.(u)}
      {outfit.frame && FRAME[outfit.frame]?.(u)}
    </svg>
  )
}

/** Picks a character. Pass `outfit` to see every character wearing it, which is how others will see you. */
export function AvatarPicker({ value, onChange, outfit, footer }: { value: string; onChange: (id: string) => void; outfit?: Outfit; footer?: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-bold text-soft">Pick your avatar</legend>
      <div role="radiogroup" aria-label="Avatar" className="grid grid-cols-4 gap-2">
        {AVATARS.map((a) => {
          const on = a.id === value
          return (
            <button
              key={a.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={a.name}
              title={a.name}
              onClick={() => {
                sfx.tap()
                onChange(a.id)
              }}
              className={`flex flex-col items-center gap-1 rounded-control border-(length:--bw) border-line p-2 transition-[transform,background-color,box-shadow] duration-100 ${on ? 'bg-broth text-on-accent shadow-(--sh-lift-m) -translate-y-0.5' : 'bg-surface-2 hover:bg-surface'}`}
            >
              <Avatar id={a.id} look={outfit ? { ...outfit, base: a.id } : undefined} size={48} />
              <span className="text-xs font-extrabold leading-tight">{a.name}</span>
            </button>
          )
        })}
      </div>
      {footer}
    </fieldset>
  )
}
