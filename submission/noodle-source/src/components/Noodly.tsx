import { motion, useReducedMotionConfig } from 'motion/react'
import type { ReactNode } from 'react'

export type NoodlyMood = 'idle' | 'happy' | 'cheer' | 'sad' | 'think'

// Noodly is a kung fu master: a noodle with a topknot, red headband, long white eyebrows,
// moustache and beard, in a cream gi with a black belt. Drawn in a 100 x 130 box.
// The small loops (breathing, blinking, drifting whiskers) are CSS in index.css (.noodly-*),
// so the app's animations switch turns them off too.

const INK = 'var(--line)'
const SKIN = '#FFC94A'
const SKIN_LIGHT = '#FFE7A8'
const GI = '#FFF8EC'
const GI_SHADE = '#E6D9BE'
const BELT = '#1b1d3a'
const BAND = '#E2452B'
const SHOE = '#3a3e86'
const CHEEK = '#FF7EB6'

/** A noodle strand: ink outline with a cream core, the same look as the ramen scenes. */
function Whisker({ d, w, className }: { d: string; w: number; className?: string }) {
  return (
    <g className={className} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={INK} strokeWidth={w + 2.8} />
      <path d={d} stroke={GI} strokeWidth={w} />
    </g>
  )
}

function Brows({ mood }: { mood: NoodlyMood }) {
  const d = {
    idle: ['M30 30 Q38 24 47 29', 'M53 29 Q62 24 70 30'],
    happy: ['M30 28 Q38 21 47 26', 'M53 26 Q62 21 70 28'],
    cheer: ['M30 27 Q38 19 47 25', 'M53 25 Q62 19 70 27'],
    // Inner ends high, outer ends low: worried.
    sad: ['M31 32 Q40 29 47 24', 'M53 24 Q60 29 69 32'],
    // One brow up, one down: considering it.
    think: ['M30 26 Q38 19 47 25', 'M53 30 Q61 28 69 31'],
  }[mood]
  return (
    <g>
      {d.map((path) => (
        <Whisker key={path} d={path} w={4} />
      ))}
    </g>
  )
}

function Eyes({ mood }: { mood: NoodlyMood }) {
  if (mood === 'happy' || mood === 'cheer') {
    return (
      <g stroke={INK} strokeWidth={2.8} fill="none" strokeLinecap="round">
        <path d="M37 36 Q41 31 45 36" />
        <path d="M55 36 Q59 31 63 36" />
      </g>
    )
  }
  const look = mood === 'think' ? { x: -1.6, y: -1.4 } : { x: 0, y: 0 }
  return (
    <g className="noodly-blink" fill={INK}>
      <circle cx={41 + look.x} cy={34.5 + look.y} r={2.6} />
      <circle cx={59 + look.x} cy={34.5 + look.y} r={2.6} />
    </g>
  )
}

function Mouth({ mood }: { mood: NoodlyMood }) {
  switch (mood) {
    case 'happy':
      return <path d="M45 46 Q50 52 55 46" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />
    case 'cheer':
      return (
        <g>
          <path d="M45 45 Q50 55 55 45 Z" fill={INK} stroke={INK} strokeWidth={2} strokeLinejoin="round" />
          <path d="M47.5 50 Q50 53 52.5 50" fill={CHEEK} />
        </g>
      )
    case 'sad':
      return <path d="M46 50 Q50 46 54 50" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />
    case 'think':
      return <circle cx={50} cy={48} r={2.3} fill={INK} />
    default:
      return <path d="M46.5 47 Q50 49.5 53.5 47" stroke={INK} strokeWidth={2.6} fill="none" strokeLinecap="round" />
  }
}

/** A sleeve: ink outline around a cream tube, ending where the hand goes. */
function Arm({ d }: { d: string }) {
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} stroke={INK} strokeWidth={15.5} />
      <path d={d} stroke={GI} strokeWidth={10.5} />
    </g>
  )
}

function Hand({ cx, cy, r = 5.5, palm = false, className }: { cx: number; cy: number; r?: number; palm?: boolean; className?: string }) {
  return palm ? (
    <ellipse className={className} cx={cx} cy={cy} rx={r} ry={r + 0.8} fill={SKIN} stroke={INK} strokeWidth={2.8} />
  ) : (
    <circle className={className} cx={cx} cy={cy} r={r} fill={SKIN} stroke={INK} strokeWidth={2.8} />
  )
}

function Arms({ mood }: { mood: NoodlyMood }) {
  switch (mood) {
    case 'cheer':
      return (
        <>
          <Arm d="M31 63 Q14 56 17 40" />
          <Arm d="M69 63 Q86 56 83 40" />
          <Hand cx={17} cy={35} r={6} />
          <Hand cx={83} cy={35} r={6} />
        </>
      )
    case 'sad':
      return (
        <>
          <Arm d="M31 63 Q24 80 27 97" />
          <Arm d="M69 63 Q76 80 73 97" />
          <Hand cx={27} cy={100} r={5} />
          <Hand cx={73} cy={100} r={5} />
        </>
      )
    case 'think':
      return (
        <>
          <Arm d="M31 63 Q22 84 47 82" />
          <Hand cx={48} cy={82} r={5} />
          <g className="noodly-stroke">
            <Arm d="M69 63 Q87 70 63 55" />
            <Hand cx={61} cy={53.5} r={5} />
          </g>
        </>
      )
    default:
      // The salute: a fist held in an open palm.
      return (
        <>
          <Arm d="M69 63 Q78 82 56 79" />
          <Hand cx={55} cy={77} r={5.6} palm />
          <Arm d="M31 63 Q22 82 44 79" />
          <Hand cx={46} cy={77.5} r={5.4} />
        </>
      )
  }
}

export function Noodly({ mood = 'idle', size = 96, className = '' }: { mood?: NoodlyMood; size?: number; className?: string }): ReactNode {
  const reduce = useReducedMotionConfig()
  const bounce = !reduce && mood === 'cheer' ? { y: [0, -12, 0], transition: { duration: 0.5, repeat: Infinity, ease: 'easeOut' as const } } : { y: 0 }
  const shake = !reduce && mood === 'sad' ? { x: [0, -5, 5, -3, 3, 0], transition: { duration: 0.45 } } : { x: 0 }
  const slump = mood === 'sad' ? 'translate(0 3)' : undefined

  return (
    <motion.svg
      viewBox="0 0 100 130"
      width={size}
      height={(size * 130) / 100}
      className={`noodly ${className}`}
      role="img"
      aria-label={`Noodly the kung fu master, looking ${mood === 'idle' ? 'calm' : mood}`}
      animate={{ ...bounce, ...shake }}
    >
      <g className="noodly-breathe" transform={slump}>
        {/* Topknot */}
        <circle cx={50} cy={11} r={6.8} fill={SKIN} stroke={INK} strokeWidth={3} />
        <path d="M46.5 9 Q50 5.5 53.5 9" stroke={SKIN_LIGHT} strokeWidth={2.4} fill="none" strokeLinecap="round" />

        {/* Legs and shoes: a wide, steady stance */}
        <path d="M29 95 H71 L79 119 H57 L50 103 L43 119 H21 Z" fill={GI} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <path d="M50 103 L47 117 M50 103 L53 117" stroke={GI_SHADE} strokeWidth={2} strokeLinecap="round" fill="none" />
        <rect x={17} y={117} width={28} height={9} rx={4.5} fill={SHOE} stroke={INK} strokeWidth={3} />
        <rect x={55} y={117} width={28} height={9} rx={4.5} fill={SHOE} stroke={INK} strokeWidth={3} />

        {/* Gi, lapels and black belt */}
        <path d="M29 57 Q50 52 71 57 L75 96 Q50 103 25 96 Z" fill={GI} stroke={INK} strokeWidth={3} strokeLinejoin="round" />
        <path d="M42 55.5 L50 77 L58 55.5 Z" fill={SKIN} stroke={INK} strokeWidth={2.6} strokeLinejoin="round" />
        <path d="M36 57 L56 88" stroke={INK} strokeWidth={2.6} strokeLinecap="round" fill="none" />
        <path d="M46 95 L41 109 M54 95 L59 109" stroke={INK} strokeWidth={8} strokeLinecap="round" fill="none" />
        <path d="M46 95 L41 109 M54 95 L59 109" stroke={BELT} strokeWidth={4.6} strokeLinecap="round" fill="none" />
        <rect x={25.5} y={86} width={49} height={9.5} rx={2.5} fill={BELT} stroke={INK} strokeWidth={2.8} />
        <path d="M31 88.5 V93 M69 88.5 V93" stroke={SKIN} strokeWidth={2.2} strokeLinecap="round" />
        <circle cx={50} cy={91} r={5} fill={BELT} stroke={INK} strokeWidth={2.6} />

        {/* Beard: behind the head, in front of the robe */}
        <Whisker d="M50 50 Q45 62 50 74" w={4.8} className="noodly-beard" />

        {/* Head */}
        <circle cx={50} cy={34} r={20} fill={SKIN} stroke={INK} strokeWidth={3.5} />
        <path d="M37 24 Q40 18 47 16.5" stroke={SKIN_LIGHT} strokeWidth={3.2} fill="none" strokeLinecap="round" />
        <ellipse cx={34.5} cy={41} rx={3.6} ry={2.2} fill={CHEEK} opacity={0.7} />
        <ellipse cx={65.5} cy={41} rx={3.6} ry={2.2} fill={CHEEK} opacity={0.7} />

        {/* Headband and its tails */}
        <g className="noodly-tails" fill="none" strokeLinecap="round">
          <path d="M69 24 Q81 25 89 33" stroke={INK} strokeWidth={6.4} />
          <path d="M69 25 Q81 17 92 20" stroke={INK} strokeWidth={6.4} />
          <path d="M69 24 Q81 25 89 33" stroke={BAND} strokeWidth={3.4} />
          <path d="M69 25 Q81 17 92 20" stroke={BAND} strokeWidth={3.4} />
        </g>
        <path d="M31 22.5 Q50 29 69 22.5" stroke={INK} strokeWidth={9} fill="none" strokeLinecap="round" />
        <path d="M31 22.5 Q50 29 69 22.5" stroke={BAND} strokeWidth={5.6} fill="none" strokeLinecap="round" />

        <Brows mood={mood} />
        <Eyes mood={mood} />
        <Mouth mood={mood} />

        {/* Long drooping moustache */}
        <g className="noodly-stache">
          <Whisker d="M49 41.5 Q43 40 40 46 Q37.5 53 39.5 65" w={3.2} />
          <Whisker d="M51 41.5 Q57 40 60 46 Q62.5 53 60.5 65" w={3.2} />
        </g>

        <Arms mood={mood} />
      </g>
    </motion.svg>
  )
}
