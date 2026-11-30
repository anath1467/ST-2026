import type { ReactNode } from 'react'

// Drawings for the avatar wardrobe, one per id in src/lib/cosmeticData.ts. Everything is plain SVG in the
// same sticker style as the characters: ink outline, flat colour. The characters are drawn in a 64 x 64 box.
//
// Hats, eyewear and neckwear are drawn around their own origin and placed on each character with ANCHOR.
//   hat:  origin at the middle of the hat's base, the hat grows upward
//   eyes: origin halfway between the eyes, lenses sit 10 units either side
//   neck: origin at the middle of the chin, the item hangs below

const INK = 'var(--line)'
const ink = { stroke: INK, strokeWidth: 2.4, strokeLinejoin: 'round', strokeLinecap: 'round' } as const
const thin = { ...ink, strokeWidth: 1.6 } as const

const STAR = 'M0 -8 L2.3 -2.5 L8 -2.5 L3.5 1.2 L5 7 L0 3.5 L-5 7 L-3.5 1.2 L-8 -2.5 L-2.3 -2.5 Z'
const HEART = 'M0 6 C-9 0 -7 -8 0 -4 C7 -8 9 0 0 6 Z'
const SPARK = 'M0 -4 Q0.6 -0.6 4 0 Q0.6 0.6 0 4 Q-0.6 0.6 -4 0 Q-0.6 -0.6 0 -4 Z'

/** Where each item goes on each character: [x, y, scale]. */
export const ANCHOR: Record<string, { hat: [number, number, number]; eyes: [number, number, number]; neck: [number, number, number] }> = {
  neko: { hat: [32, 17, 1], eyes: [32, 33, 1], neck: [32, 54, 1] },
  kitsune: { hat: [32, 19, 1.05], eyes: [32, 32, 1.2], neck: [32, 58, 1] },
  tanuki: { hat: [32, 18, 1], eyes: [32, 33, 1.1], neck: [32, 56, 1] },
  shiba: { hat: [32, 18, 1], eyes: [32, 35, 0.85], neck: [32, 56, 1] },
  daruma: { hat: [32, 9, 1.15], eyes: [32, 30, 0.85], neck: [32, 58, 1.1] },
  onigiri: { hat: [32, 9, 0.7], eyes: [32, 29, 0.7], neck: [32, 56, 1] },
  oni: { hat: [32, 15, 1], eyes: [32, 37, 0.95], neck: [32, 59, 1] },
  koi: { hat: [24, 18, 0.8], eyes: [14, 29, 0.55], neck: [26, 47, 0.8] },
}

// ---------------------------------------------------------------- hats

export const HAT: Record<string, ReactNode> = {
  hachimaki: (
    <>
      <path d="M-15 -3 Q0 -9 15 -3 L15 2 Q0 -4 -15 2 Z" fill="#E2452B" {...ink} />
      <circle cx="0" cy="-2.6" r="2.4" fill="#fff" />
      <path d="M15 -1 l6 -3 M15 1 l7 2" fill="none" {...ink} />
    </>
  ),
  sprout: (
    <>
      <path d="M0 1 Q0 -4 0 -9" fill="none" stroke="#3FAE6B" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M0 -9 Q-9 -9 -10 -17 Q-1 -16 0 -9 Z" fill="#5BE0A6" {...thin} />
      <path d="M0 -9 Q9 -9 10 -17 Q1 -16 0 -9 Z" fill="#7BEFB6" {...thin} />
    </>
  ),
  beanie: (
    <>
      <path d="M-14 0 Q-14 -15 0 -15 Q14 -15 14 0 Z" fill="#5B7FE0" {...ink} />
      <rect x="-15" y="-4.5" width="30" height="6" rx="3" fill="#3E5BC0" {...ink} />
      <circle cx="0" cy="-17" r="3.6" fill="#fff" {...ink} />
    </>
  ),
  kasa: (
    <>
      <path d="M-20 1 L0 -15 L20 1 Q0 5 -20 1 Z" fill="#E9C27A" {...ink} />
      <path d="M-10 -2 L0 -12 L10 -2" fill="none" stroke="#B98A3E" strokeWidth="1.5" strokeLinecap="round" />
    </>
  ),
  party: (
    <>
      <path d="M-9 1 L0 -22 L9 1 Z" fill="#FF7EB6" {...ink} />
      <circle cx="-2" cy="-9" r="1.6" fill="#fff" />
      <circle cx="2.5" cy="-4" r="1.6" fill="#FFC94A" />
      <circle cx="0" cy="-23" r="3" fill="#FFC94A" {...thin} />
    </>
  ),
  toque: (
    <path d="M-10 1 L-11 -6 Q-17 -8 -14 -15 Q-9 -21 -3 -18 Q0 -23 4 -18 Q10 -21 14 -15 Q17 -8 11 -6 L10 1 Z M-10 -3 H10" fill="#fff" {...ink} />
  ),
  sakura: (
    <>
      {[-10, 0, 10].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i === 1 ? -5 : -2})`}>
          {[0, 72, 144, 216, 288].map((a) => (
            <ellipse key={a} cx="0" cy="-3.2" rx="2.6" ry="3.4" fill="#FFB3D1" {...thin} transform={`rotate(${a})`} />
          ))}
          <circle r="1.7" fill="#FFC94A" />
        </g>
      ))}
    </>
  ),
  tophat: (
    <>
      <rect x="-10" y="-18" width="20" height="17" rx="2" fill="#2B2F55" {...ink} />
      <rect x="-10" y="-8" width="20" height="4" fill="#E2452B" />
      <rect x="-16" y="-3" width="32" height="5" rx="2.5" fill="#2B2F55" {...ink} />
    </>
  ),
  gradcap: (
    <>
      <path d="M-8 -5 L-8 1 Q0 5 8 1 L8 -5" fill="#2B2F55" {...ink} />
      <path d="M-17 -8 L0 -14 L17 -8 L0 -2 Z" fill="#3A3F6B" {...ink} />
      <path d="M13 -9 L14 0" stroke="#FFC94A" strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="14" cy="1" r="1.9" fill="#FFC94A" {...thin} />
    </>
  ),
  halo: (
    <>
      <ellipse cx="0" cy="-16" rx="10" ry="3.5" fill="none" stroke={INK} strokeWidth="5.6" />
      <ellipse cx="0" cy="-16" rx="10" ry="3.5" fill="none" stroke="#FFC94A" strokeWidth="3" />
    </>
  ),
  horns: (
    <>
      <path d="M-9 1 Q-15 -5 -12 -14 Q-6 -9 -4 -1 Z" fill="#E2452B" {...ink} />
      <path d="M9 1 Q15 -5 12 -14 Q6 -9 4 -1 Z" fill="#E2452B" {...ink} />
    </>
  ),
  wizard: (
    <>
      <ellipse cx="0" cy="1" rx="19" ry="4" fill="#5A3CA8" {...ink} />
      <path d="M-14 0 L2 -24 Q8 -26 10 -21 L14 0 Z" fill="#6A4BC0" {...ink} />
      <circle cx="-3" cy="-8" r="1.5" fill="#FFC94A" />
      <circle cx="5" cy="-4" r="1.2" fill="#FFC94A" />
      <circle cx="3" cy="-13" r="1" fill="#fff" />
    </>
  ),
  propeller: (
    <>
      <path d="M-12 0 Q-12 -10 0 -10 Q12 -10 12 0 Z" fill="#8CC0EB" {...ink} />
      <path d="M0 -10 V0" stroke={INK} strokeWidth="1.5" />
      <path d="M0 -10 V-14" {...ink} />
      <ellipse cx="-8" cy="-14.5" rx="7" ry="2" fill="#FF7EB6" {...thin} />
      <ellipse cx="8" cy="-14.5" rx="7" ry="2" fill="#FFC94A" {...thin} />
    </>
  ),
  ramenbowl: (
    <>
      <path d="M-15 1 Q-15 -16 0 -16 Q15 -16 15 1 Z" fill="#fff" {...ink} />
      <path d="M-15 -4 H15" stroke="#E2452B" strokeWidth="3" />
      <path d="M-12 1 q-1 5 1 8 M-6 1 q1 5 -1 7 M7 1 q-1 5 1 8 M12 1 q1 4 0 7" fill="none" stroke="#FFE7A8" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="0" cy="-18" r="4" fill="#fff" {...ink} />
      <path d="M-2 -18 q2 -2 4 0" fill="none" stroke="#FF7EB6" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  pirate: (
    <>
      <path d="M-18 1 Q-14 -5 -8 -7 Q0 -21 8 -7 Q14 -5 18 1 Q0 -2 -18 1 Z" fill="#2B2F55" {...ink} />
      <circle cx="0" cy="-8" r="3" fill="#fff" />
      <path d="M-4 -3.5 L4 -1 M4 -3.5 L-4 -1" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  kabuto: (
    <>
      <path d="M-14 1 Q-15 -14 0 -16 Q15 -14 14 1 Z" fill="#3A3F6B" {...ink} />
      <path d="M0 -16 L-9 -27 Q-3 -22 0 -19 Q3 -22 9 -27 Z" fill="#FFC94A" {...ink} />
      <path d="M-14 -6 H14" stroke="#E2452B" strokeWidth="2" />
      <path d="M-17 -2 Q-14 3 -10 2 M17 -2 Q14 3 10 2" fill="none" {...ink} />
    </>
  ),
  crown: (
    <>
      <path d="M-14 1 L-15 -12 L-8 -6 L0 -15 L8 -6 L15 -12 L14 1 Z" fill="#FFC94A" {...ink} />
      <circle cx="-7" cy="-3" r="1.8" fill="#E2452B" />
      <circle cx="0" cy="-3" r="1.8" fill="#5B7FE0" />
      <circle cx="7" cy="-3" r="1.8" fill="#5BE0A6" />
      {[-15, 0, 15].map((x) => (
        <circle key={x} cx={x} cy={x === 0 ? -16 : -13} r="1.7" fill="#FFC94A" {...thin} />
      ))}
    </>
  ),
  goldkabuto: (
    <>
      <path d="M-14 1 Q-15 -14 0 -16 Q15 -14 14 1 Z" fill="#FFC94A" {...ink} />
      <path d="M0 -15 L-12 -30 Q-4 -24 0 -20 Q4 -24 12 -30 Z" fill="#E2452B" {...ink} />
      <path d="M-14 -6 H14" stroke="#B98A3E" strokeWidth="2" />
      <circle cx="0" cy="-9" r="2.4" fill="#5BE0A6" {...thin} />
      <path d="M-17 -2 Q-14 3 -10 2 M17 -2 Q14 3 10 2" fill="none" {...ink} />
    </>
  ),
}

// ---------------------------------------------------------------- eyewear

const lens = (x: number, fill = 'rgba(255,255,255,0.28)') => <circle cx={x} cy="0" r="7" fill={fill} {...ink} />

export const EYES: Record<string, ReactNode> = {
  roundglasses: (
    <>
      {lens(-10)}
      {lens(10)}
      <path d="M-3 -1 q3 -2.5 6 0 M-17 -1 l-4 -2 M17 -1 l4 -2" fill="none" {...ink} />
    </>
  ),
  shades: (
    <>
      <path d="M-18 -5 H-3 V1 Q-3 7 -10.5 7 Q-18 7 -18 1 Z M18 -5 H3 V1 Q3 7 10.5 7 Q18 7 18 1 Z" fill="#1d1f3a" {...ink} />
      <path d="M-3 -4 H3" fill="none" {...ink} />
      <path d="M-15 -2 l3 -1.5 M5 -2 l3 -1.5" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  monocle: (
    <>
      <circle cx="10" cy="0" r="7.5" fill="rgba(255,255,255,0.3)" stroke="#FFC94A" strokeWidth="2.6" />
      <circle cx="10" cy="0" r="8.8" fill="none" stroke={INK} strokeWidth="1" />
      <path d="M10 8 Q15 16 8 24" fill="none" stroke="#FFC94A" strokeWidth="1.6" strokeLinecap="round" />
    </>
  ),
  heartshades: (
    <>
      <path d={HEART} transform="translate(-10 -1) scale(1.15)" fill="#FF4F8B" {...ink} />
      <path d={HEART} transform="translate(10 -1) scale(1.15)" fill="#FF4F8B" {...ink} />
      <path d="M-3 -4 q3 -2 6 0" fill="none" {...ink} />
    </>
  ),
  eyepatch: (
    <>
      <path d="M-4 -5 L20 -9 M-17 -3 L-24 -8" fill="none" {...ink} />
      <ellipse cx="-10" cy="0" rx="7.5" ry="6.5" fill="#1d1f3a" {...ink} />
    </>
  ),
  starshades: (
    <>
      <path d={STAR} transform="translate(-10 0) scale(1.05)" fill="#FFC94A" {...ink} />
      <path d={STAR} transform="translate(10 0) scale(1.05)" fill="#FFC94A" {...ink} />
      <path d="M-3 -1 q3 -2 6 0" fill="none" {...ink} />
    </>
  ),
  threed: (
    <>
      <rect x="-18" y="-6" width="36" height="13" rx="3" fill="#fff" {...ink} />
      <rect x="-15" y="-4" width="13" height="9" rx="1.5" fill="#FF4F4F" />
      <rect x="2" y="-4" width="13" height="9" rx="1.5" fill="#4FD8FF" />
    </>
  ),
  goggles: (
    <>
      <path d="M-18 -1 H-22 M18 -1 H22" fill="none" stroke="#E9A84A" strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="-10" cy="0" r="7.5" fill="rgba(140,192,235,0.55)" stroke="#E9A84A" strokeWidth="3" />
      <circle cx="10" cy="0" r="7.5" fill="rgba(140,192,235,0.55)" stroke="#E9A84A" strokeWidth="3" />
      <circle cx="-10" cy="0" r="9" fill="none" stroke={INK} strokeWidth="1" />
      <circle cx="10" cy="0" r="9" fill="none" stroke={INK} strokeWidth="1" />
      <path d="M-13 -3 l3 -2 M7 -3 l3 -2" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" />
    </>
  ),
  visor: (
    <>
      <rect x="-19" y="-5.5" width="38" height="11" rx="5.5" fill="#0E1230" {...ink} />
      <rect x="-16" y="-1.6" width="32" height="3.2" rx="1.6" fill="#4FFFE0" />
      <circle cx="16" cy="0" r="1.8" fill="#FF4F8B" />
    </>
  ),
  analyser: (
    <>
      <path d="M-17 -6 L-23 -15 L-19 -16" fill="none" {...ink} />
      <circle cx="-10" cy="0" r="7.5" fill="rgba(91,224,166,0.5)" {...ink} />
      <path d="M-10 -6 V6 M-16 0 H-4" stroke="#fff" strokeWidth="1" strokeLinecap="round" />
      <path d="M-3 -4 L8 -4" fill="none" {...ink} />
    </>
  ),
}

// ---------------------------------------------------------------- neckwear

export const NECK: Record<string, ReactNode> = {
  scarf: (
    <>
      <path d="M-16 -1 Q0 7 16 -1 L15 5 Q0 12 -15 5 Z" fill="#E2452B" {...ink} />
      <path d="M8 7 L12 17 L5 15 L4 8 Z" fill="#E2452B" {...ink} />
    </>
  ),
  bowtie: (
    <>
      <path d="M0 3 L-10 -2 L-10 8 Z M0 3 L10 -2 L10 8 Z" fill="#FF4F8B" {...ink} />
      <circle cx="0" cy="3" r="2.6" fill="#C23570" {...thin} />
    </>
  ),
  bandana: (
    <>
      <path d="M-15 -1 Q0 5 15 -1 L0 14 Z" fill="#E2452B" {...ink} />
      <circle cx="-6" cy="2" r="1" fill="#fff" />
      <circle cx="6" cy="2" r="1" fill="#fff" />
      <circle cx="0" cy="6" r="1" fill="#fff" />
      <circle cx="0" cy="10" r="1" fill="#fff" />
    </>
  ),
  bell: (
    <>
      <path d="M-14 0 Q0 7 14 0" fill="none" stroke={INK} strokeWidth="5.6" strokeLinecap="round" />
      <path d="M-14 0 Q0 7 14 0" fill="none" stroke="#E2452B" strokeWidth="3" strokeLinecap="round" />
      <circle cx="0" cy="6.5" r="3.8" fill="#FFC94A" {...thin} />
      <path d="M-2.5 7.5 H2.5" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
    </>
  ),
  necktie: (
    <>
      <path d="M-12 -1 L0 3 L-6 8 Z M12 -1 L0 3 L6 8 Z" fill="#fff" {...ink} />
      <path d="M-3 2 H3 L2 6 H-2 Z" fill="#2B6FE0" {...thin} />
      <path d="M-2 6 H2 L4 15 L0 18 L-4 15 Z" fill="#2B6FE0" {...ink} />
    </>
  ),
  lei: (
    <>
      {[
        [-13, 0],
        [-8, 3],
        [-3, 5],
        [3, 5],
        [8, 3],
        [13, 0],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="3.1" fill={i % 2 ? '#FFC94A' : '#FF7EB6'} {...thin} />
      ))}
    </>
  ),
  noodlescarf: (
    <>
      <path d="M-16 0 q4 6 8 0 t8 0 t8 0 t8 0" fill="none" stroke={INK} strokeWidth="5.6" strokeLinecap="round" />
      <path d="M-16 0 q4 6 8 0 t8 0 t8 0 t8 0" fill="none" stroke="#FFE7A8" strokeWidth="3" strokeLinecap="round" />
      <path d="M10 4 q4 6 0 12 q-4 5 1 10" fill="none" stroke={INK} strokeWidth="5.4" strokeLinecap="round" />
      <path d="M10 4 q4 6 0 12 q-4 5 1 10" fill="none" stroke="#FFE7A8" strokeWidth="2.8" strokeLinecap="round" />
    </>
  ),
  medal: (
    <>
      <path d="M-6 0 L0 9 L6 0" fill="none" stroke={INK} strokeWidth="6" strokeLinejoin="round" />
      <path d="M-6 0 L0 9 L6 0" fill="none" stroke="#E2452B" strokeWidth="3.4" strokeLinejoin="round" />
      <circle cx="0" cy="12" r="5.6" fill="#FFC94A" {...ink} />
      <path d={STAR} transform="translate(0 12) scale(0.45)" fill="#fff" />
    </>
  ),
  chain: (
    <>
      <path d="M-13 0 Q0 9 13 0" fill="none" stroke={INK} strokeWidth="5.6" strokeLinecap="round" />
      <path d="M-13 0 Q0 9 13 0" fill="none" stroke="#FFC94A" strokeWidth="3" strokeLinecap="round" strokeDasharray="3.2 1.4" />
      <circle cx="0" cy="9" r="2.6" fill="#FFC94A" {...thin} />
    </>
  ),
  pendant: (
    <>
      <path d="M-12 0 Q0 9 12 0" fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="0" cy="11" r="6.5" fill="rgba(79,216,255,0.25)" />
      <path d={STAR} transform="translate(0 11) scale(0.7)" fill="#4FD8FF" {...ink} />
    </>
  ),
}

// ---------------------------------------------------------------- backdrops, frames, auras (drawn over the whole 64 x 64 box)

type Layer = (u: string) => ReactNode

const FULL = { x: 0, y: 0, width: 64, height: 64 }

function Grad({ id, stops, vertical = true }: { id: string; stops: string[]; vertical?: boolean }) {
  return (
    <linearGradient id={id} x1="0" y1="0" x2={vertical ? 0 : 1} y2={vertical ? 1 : 0}>
      {stops.map((c, i) => (
        <stop key={i} offset={stops.length === 1 ? 0 : i / (stops.length - 1)} stopColor={c} />
      ))}
    </linearGradient>
  )
}

const diagonal = (n: number, color: string, w: number) =>
  Array.from({ length: n }, (_, i) => <path key={i} d={`M${i * 14 - 20} 64 L${i * 14 + 44} 0`} stroke={color} strokeWidth={w} />)

export const BACKDROP: Record<string, Layer> = {
  peach: () => <rect {...FULL} fill="#FFD9C2" />,
  mint: () => <rect {...FULL} fill="#C9F2DD" />,
  stripes: () => (
    <>
      <rect {...FULL} fill="#FFE7A8" />
      {diagonal(8, '#FFC94A', 6)}
    </>
  ),
  checker: () => (
    <>
      <rect {...FULL} fill="#FFE0F0" />
      {Array.from({ length: 64 }, (_, i) => ((i % 8) + Math.floor(i / 8)) % 2 ? <rect key={i} x={(i % 8) * 8} y={Math.floor(i / 8) * 8} width="8" height="8" fill="#FFB3D1" /> : null)}
    </>
  ),
  dusk: (u) => (
    <>
      <defs>
        <Grad id={`${u}d`} stops={['#7B4BC0', '#E0508A', '#FF9A6B']} />
      </defs>
      <rect {...FULL} fill={`url(#${u}d)`} />
    </>
  ),
  stars: (u) => (
    <>
      <defs>
        <Grad id={`${u}s`} stops={['#15172e', '#2B2F55']} />
      </defs>
      <rect {...FULL} fill={`url(#${u}s)`} />
      {[
        [8, 9, 1.2],
        [20, 5, 0.9],
        [52, 8, 1.3],
        [58, 22, 0.9],
        [6, 30, 0.9],
        [14, 52, 1.1],
        [56, 50, 1.2],
        [46, 58, 0.8],
      ].map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill="#fff" />
      ))}
      <path d="M50 10 a8 8 0 1 0 6 12 a6.4 6.4 0 0 1 -6 -12 Z" fill="#FFF3B0" />
    </>
  ),
  waves: () => (
    <>
      <rect {...FULL} fill="#8CC0EB" />
      {[0, 1, 2, 3, 4].flatMap((row) =>
        [0, 1, 2, 3, 4].map((col) => {
          const x = col * 16 + (row % 2 ? 8 : 0)
          const y = row * 9 + 10
          return (
            <g key={`${row}-${col}`} fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.2">
              <path d={`M${x - 8} ${y} a8 8 0 0 1 16 0`} />
              <path d={`M${x - 5} ${y} a5 5 0 0 1 10 0`} />
              <path d={`M${x - 2} ${y} a2 2 0 0 1 4 0`} />
            </g>
          )
        }),
      )}
    </>
  ),
  steam: (u) => (
    <>
      <defs>
        <Grad id={`${u}m`} stops={['#FFF3D6', '#FFD59A']} />
      </defs>
      <rect {...FULL} fill={`url(#${u}m)`} />
      {[14, 32, 50].map((x, i) => (
        <path key={x} d={`M${x} 64 q-8 -10 0 -20 t0 -20 t0 -16`} fill="none" stroke="#fff" strokeOpacity={0.75 - i * 0.1} strokeWidth="4" strokeLinecap="round" />
      ))}
    </>
  ),
  fuji: (u) => (
    <>
      <defs>
        <Grad id={`${u}f`} stops={['#FF7EB6', '#FFB36B', '#FFE7A8']} />
      </defs>
      <rect {...FULL} fill={`url(#${u}f)`} />
      <circle cx="46" cy="22" r="8" fill="#FFF3B0" />
      <path d="M0 54 L25 25 L35 25 L64 54 V64 H0 Z" fill="#3A4A8A" />
      <path d="M19 32 L25 25 L35 25 L41 32 L36 30 L32 33 L28 30 Z" fill="#fff" />
    </>
  ),
  rain: (u) => (
    <>
      <defs>
        <Grad id={`${u}r`} stops={['#0E1230', '#1B1F4D']} />
      </defs>
      <rect {...FULL} fill={`url(#${u}r)`} />
      {Array.from({ length: 16 }, (_, i) => (
        <path key={i} d={`M${(i * 11) % 70} ${(i * 17) % 50} l-3 10`} stroke={i % 2 ? '#4FFFE0' : '#FF4F8B'} strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />
      ))}
    </>
  ),
  city: (u) => (
    <>
      <defs>
        <Grad id={`${u}c`} stops={['#1B1F4D', '#5B2A86', '#FF4F8B']} />
      </defs>
      <rect {...FULL} fill={`url(#${u}c)`} />
      {[
        [0, 36, 12],
        [11, 28, 10],
        [20, 40, 12],
        [31, 24, 11],
        [41, 34, 10],
        [50, 30, 14],
      ].map(([x, y, w], i) => (
        <g key={i}>
          <rect x={x} y={y} width={w} height={64 - y} fill="#0E1230" />
          {[0, 1, 2].map((r) => (
            <rect key={r} x={x + 2 + (r % 2) * 4} y={y + 4 + r * 7} width="2.4" height="2.4" fill={r === 1 ? '#FFC94A' : '#4FFFE0'} />
          ))}
        </g>
      ))}
      <rect x="31" y="20" width="11" height="3" rx="1" fill="#4FFFE0" />
    </>
  ),
  aurora: (u) => (
    <>
      <defs>
        <Grad id={`${u}a`} stops={['#06102a', '#0B2540']} />
        <Grad id={`${u}b`} stops={['#3DFFA0', '#7A6BFF']} />
      </defs>
      <rect {...FULL} fill={`url(#${u}a)`} />
      <path d="M0 22 Q16 4 32 20 T64 14 V36 Q48 46 32 34 T0 42 Z" fill={`url(#${u}b)`} opacity="0.7" />
      <path d="M0 34 Q18 18 36 34 T64 28 V44 Q44 54 28 46 T0 52 Z" fill="#38D9FF" opacity="0.35" />
      {[
        [10, 8],
        [26, 6],
        [48, 5],
        [58, 14],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="0.9" fill="#fff" />
      ))}
    </>
  ),
}

/** A rounded ring around the avatar: an ink outline outside, the colour inside. */
const ring = (color: string, w = 3.4, extra?: ReactNode) => (
  <>
    <rect x="0.8" y="0.8" width="62.4" height="62.4" rx="10" fill="none" stroke={INK} strokeWidth="1.6" />
    <rect x="2.4" y="2.4" width="59.2" height="59.2" rx="8.6" fill="none" stroke={color} strokeWidth={w} />
    {extra}
  </>
)

const corners = [
  [4, 4],
  [60, 4],
  [4, 60],
  [60, 60],
]

export const FRAME: Record<string, Layer> = {
  bronze: () => ring('#C07A3E'),
  silver: () => ring('#C9D2E3'),
  sakuraring: () =>
    ring(
      '#FFB3D1',
      3.4,
      corners.map(([x, y], i) => <circle key={i} cx={x} cy={y} r="3.4" fill="#FF7EB6" {...thin} />),
    ),
  gold: () =>
    ring(
      '#FFC94A',
      3.6,
      <rect x="4.2" y="4.2" width="55.6" height="55.6" rx="7" fill="none" stroke="#FFF3B0" strokeWidth="0.9" />,
    ),
  neonring: () => (
    <>
      <rect x="2.2" y="2.2" width="59.6" height="59.6" rx="9" fill="none" stroke="#4FFFE0" strokeOpacity="0.3" strokeWidth="5" />
      <rect x="2.4" y="2.4" width="59.2" height="59.2" rx="8.6" fill="none" stroke="#4FFFE0" strokeWidth="2.2" />
      <rect x="5.2" y="5.2" width="53.6" height="53.6" rx="6" fill="none" stroke="#FF4F8B" strokeWidth="1.1" />
    </>
  ),
  rainbow: (u) => (
    <>
      <defs>
        <linearGradient id={`${u}rb`} x1="0" y1="0" x2="1" y2="1">
          {['#FF4F4F', '#FFC94A', '#7AFF6A', '#4FD8FF', '#B58CFF', '#FF4FD8'].map((c, i) => (
            <stop key={c} offset={i / 5} stopColor={c} />
          ))}
        </linearGradient>
      </defs>
      <rect x="0.8" y="0.8" width="62.4" height="62.4" rx="10" fill="none" stroke={INK} strokeWidth="1.6" />
      <rect x="2.6" y="2.6" width="58.8" height="58.8" rx="8.4" fill="none" stroke={`url(#${u}rb)`} strokeWidth="3.6" />
    </>
  ),
  flames: () =>
    ring(
      '#FF7A45',
      3,
      [8, 18, 28, 38, 48, 56].map((x, i) => <path key={x} d={`M${x - 3} 62 Q${x - 4} 54 ${x} 50 Q${x + 1} 55 ${x + 3} 52 Q${x + 5} 58 ${x + 3} 62 Z`} fill={i % 2 ? '#FFC94A' : '#FF4F1F'} {...thin} />),
    ),
  diamond: () =>
    ring(
      '#8CE9FF',
      3,
      <>
        <rect x="4.4" y="4.4" width="55.2" height="55.2" rx="7" fill="none" stroke="#fff" strokeOpacity="0.8" strokeWidth="0.8" />
        {corners.map(([x, y], i) => (
          <path key={i} d={`M${x} ${y - 5} L${x + 4} ${y} L${x} ${y + 5} L${x - 4} ${y} Z`} fill="#fff" {...thin} />
        ))}
      </>,
    ),
}

const spark = (x: number, y: number, s: number, fill: string, key: number) => <path key={key} d={SPARK} transform={`translate(${x} ${y}) scale(${s})`} fill={fill} />

export const AURA: Record<string, Layer> = {
  sparkles: () => (
    <>
      {spark(8, 11, 1.6, '#FFE27A', 0)}
      {spark(55, 14, 1.2, '#FFF3B0', 1)}
      {spark(54, 50, 1.7, '#FFE27A', 2)}
      {spark(9, 52, 1.1, '#FFF3B0', 3)}
      {spark(31, 5, 0.8, '#fff', 4)}
    </>
  ),
  notes: () => (
    <>
      {[
        [9, 14, '#8CC0EB'],
        [53, 11, '#FF7EB6'],
        [55, 46, '#FFC94A'],
        [8, 48, '#5BE0A6'],
      ].map(([x, y, c], i) => (
        <g key={i} transform={`translate(${x} ${y})`}>
          <path d="M3 8 V-4 L8 -6" fill="none" stroke={INK} strokeWidth="1.8" strokeLinecap="round" />
          <ellipse cx="1" cy="8" rx="3.2" ry="2.4" fill={String(c)} {...thin} />
        </g>
      ))}
    </>
  ),
  hearts: () => (
    <>
      {[
        [9, 12, 0.7],
        [55, 9, 0.55],
        [56, 42, 0.8],
        [8, 46, 0.6],
      ].map(([x, y, s], i) => (
        <path key={i} d={HEART} transform={`translate(${x} ${y}) scale(${s})`} fill="#FF7EB6" {...thin} strokeWidth="2" />
      ))}
    </>
  ),
  bubbles: () => (
    <>
      {[
        [8, 50, 4],
        [14, 36, 2.4],
        [54, 44, 3.6],
        [50, 56, 2],
        [10, 14, 2.6],
        [56, 12, 3],
      ].map(([x, y, r], i) => (
        <g key={i}>
          <circle cx={x} cy={y} r={r} fill="rgba(255,255,255,0.3)" stroke="#8CE9FF" strokeWidth="1.2" />
          <circle cx={x - r * 0.35} cy={y - r * 0.35} r={r * 0.22} fill="#fff" />
        </g>
      ))}
    </>
  ),
  snow: () => (
    <>
      {[
        [8, 8],
        [22, 4],
        [40, 7],
        [57, 10],
        [6, 26],
        [58, 30],
        [10, 44],
        [54, 52],
        [20, 58],
        [44, 60],
      ].map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r={i % 3 ? 1.5 : 2.2} fill="#fff" stroke="#B8C7E8" strokeWidth="0.6" />
      ))}
    </>
  ),
  petals: () => (
    <>
      {[
        [8, 10, 20],
        [24, 5, -30],
        [55, 12, 50],
        [58, 34, -10],
        [10, 38, 70],
        [52, 56, 30],
        [18, 58, -50],
      ].map(([x, y, a], i) => (
        <ellipse key={i} cx={x} cy={y} rx="3.4" ry="2" fill="#FFB3D1" {...thin} strokeWidth="1.2" transform={`rotate(${a} ${x} ${y})`} />
      ))}
    </>
  ),
  embers: () => (
    <>
      {[
        [8, 56, 1.8],
        [16, 50, 1.2],
        [24, 59, 1.4],
        [44, 58, 1.6],
        [52, 50, 1.2],
        [58, 56, 1.8],
        [10, 38, 1],
        [56, 36, 1],
      ].map(([x, y, r], i) => (
        <circle key={i} cx={x} cy={y} r={r} fill={i % 2 ? '#FFC94A' : '#FF6A1F'} />
      ))}
      {spark(6, 24, 0.9, '#FF6A1F', 20)}
      {spark(58, 22, 0.9, '#FFC94A', 21)}
    </>
  ),
  lightning: () => (
    <>
      {[
        [9, 14, 1],
        [55, 12, 0.8],
        [56, 48, 1],
        [8, 50, 0.8],
      ].map(([x, y, s], i) => (
        <path key={i} d="M0 -6 L-3 1 L0 1 L-1 7 L4 -1 L1 -1 Z" transform={`translate(${x} ${y}) scale(${Number(s) * 1.2})`} fill="#FFE27A" {...thin} />
      ))}
    </>
  ),
}

// ---------------------------------------------------------------- colourways

/** A colourway recolours the character only, never the things worn on it. */
export const COLOURWAY: Record<string, { hue?: number; sat?: number; bright?: number; sepia?: boolean }> = {
  ember: { hue: -28, sat: 1.25 },
  ocean: { hue: 160 },
  forest: { hue: 85 },
  grape: { hue: 235 },
  blossom: { hue: 300 },
  ghost: { sat: 0, bright: 1.12 },
  midnight: { hue: 215, bright: 0.72 },
  neon: { hue: 175, sat: 2 },
  gilded: { sepia: true, sat: 2.4 },
}

const SEPIA = '0.393 0.769 0.189 0 0  0.349 0.686 0.168 0 0  0.272 0.534 0.131 0 0  0 0 0 1 0'

export function ColourFilter({ id, name }: { id: string; name: string }) {
  const c = COLOURWAY[name]
  if (!c) return null
  return (
    <filter id={id} colorInterpolationFilters="sRGB">
      {c.sepia && <feColorMatrix type="matrix" values={SEPIA} />}
      {c.hue !== undefined && <feColorMatrix type="hueRotate" values={String(c.hue)} />}
      {c.sat !== undefined && <feColorMatrix type="saturate" values={String(c.sat)} />}
      {c.bright !== undefined && (
        <feComponentTransfer>
          <feFuncR type="linear" slope={c.bright} />
          <feFuncG type="linear" slope={c.bright} />
          <feFuncB type="linear" slope={c.bright} />
        </feComponentTransfer>
      )}
    </filter>
  )
}
