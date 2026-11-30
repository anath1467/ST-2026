import { AnimatePresence, motion, useReducedMotionConfig } from 'motion/react'
import type { Ref } from 'react'
import type { IngredientId } from '../lib/progress'

const INK = '#0B0C22'

interface BowlProps {
  /** Daily-goal progress, 0 to 1. The broth rises with it. */
  level: number
  toppings: IngredientId[]
  size?: number
  steaming?: boolean
  ref?: Ref<SVGSVGElement>
  className?: string
}

function Topping({ id }: { id: IngredientId }) {
  switch (id) {
    case 'nori':
      return <rect x={44} y={-40} width={26} height={34} rx={3} fill="#1F3B2C" stroke={INK} strokeWidth={2.5} transform="rotate(12 57 -23)" />
    case 'egg':
      return (
        <g>
          <ellipse cx={-46} cy={-4} rx={17} ry={12} fill="#FFFDF5" stroke={INK} strokeWidth={2.5} transform="rotate(-12 -46 -4)" />
          <ellipse cx={-46} cy={-4} rx={8} ry={6} fill="#FFA928" />
        </g>
      )
    case 'chashu':
      return (
        <g>
          <ellipse cx={24} cy={0} rx={17} ry={11} fill="#E3A07C" stroke={INK} strokeWidth={2.5} />
          <ellipse cx={24} cy={0} rx={10} ry={6} fill="#F5C7A6" />
          <path d="M16 -1 Q24 -6 32 -1" stroke="#B5694A" strokeWidth={2} fill="none" />
        </g>
      )
    case 'naruto':
      return (
        <g>
          <ellipse cx={-10} cy={-10} rx={11} ry={8} fill="#FFFDF5" stroke={INK} strokeWidth={2.5} />
          <path d="M-15 -10 Q-10 -15 -6 -10 Q-10 -6 -13 -9" stroke="#FF5FA2" strokeWidth={2.2} fill="none" strokeLinecap="round" />
        </g>
      )
    case 'corn':
      return (
        <g fill="#FFD84A" stroke={INK} strokeWidth={1.2}>
          {[
            [-22, 8],
            [-15, 11],
            [-28, 12],
            [-19, 15],
            [-11, 16],
          ].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r={3.2} />
          ))}
        </g>
      )
    case 'menma':
      return (
        <g fill="#C9A46A" stroke={INK} strokeWidth={1.8}>
          <rect x={48} y={6} width={16} height={6} rx={2} transform="rotate(-18 56 9)" />
          <rect x={54} y={12} width={15} height={6} rx={2} transform="rotate(10 61 15)" />
        </g>
      )
    case 'scallions':
      return (
        <g fill="#7FE08A" stroke="#1F6B32" strokeWidth={1.5}>
          {[
            [2, -18],
            [10, -12],
            [-2, 6],
            [40, -8],
            [-32, -16],
            [6, 12],
          ].map(([x, y]) => (
            <circle key={`${x}${y}`} cx={x} cy={y} r={3.4} fillOpacity={0.9} />
          ))}
        </g>
      )
    case 'chili':
      return (
        <g fill="#E8452C" opacity={0.85}>
          {[
            [-62, 6, 5],
            [66, -6, 4],
            [-4, 16, 3.5],
            [36, 14, 4.5],
          ].map(([x, y, r]) => (
            <ellipse key={`${x}${y}`} cx={x} cy={y} rx={r} ry={r * 0.6} />
          ))}
        </g>
      )
    case 'sesame':
      return (
        <g fill="#FFF3D0" stroke={INK} strokeWidth={0.8}>
          {[
            [12, -2],
            [16, 4],
            [-30, 0],
            [-36, 4],
            [30, -12],
            [-2, -4],
          ].map(([x, y]) => (
            <ellipse key={`${x}${y}`} cx={x} cy={y} rx={2} ry={1.2} transform={`rotate(30 ${x} ${y})`} />
          ))}
        </g>
      )
  }
}

export function Bowl({ level, toppings, size = 240, steaming = false, ref, className }: BowlProps) {
  const reduce = useReducedMotionConfig()
  const l = Math.max(0, Math.min(1, level))
  const brothY = 118 - 24 * l
  const brothRx = 70 + 18 * l
  const brothRy = 11 + 6 * l

  return (
    <svg ref={ref} viewBox="0 0 240 210" width={size} height={(size * 210) / 240} className={className} role="img" aria-label={`Noodle bowl, ${Math.round(l * 100)}% of today's goal, ${toppings.length} toppings`}>
      <defs>
        <clipPath id="bowl-inside">
          <ellipse cx={120} cy={96} rx={90} ry={20} />
          <rect x={30} y={96} width={180} height={40} />
        </clipPath>
        <linearGradient id="broth" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#F7C46A" />
          <stop offset="100%" stopColor="#E09A3C" />
        </linearGradient>
      </defs>

      {steaming &&
        [90, 120, 150].map((x, i) => (
          <motion.path
            key={x}
            d={`M${x} 70 Q${x - 7} 55 ${x} 42 Q${x + 7} 30 ${x} 18`}
            stroke="#C4BFE3"
            strokeWidth={4}
            strokeLinecap="round"
            fill="none"
            initial={{ opacity: 0, y: 6 }}
            animate={reduce ? { opacity: 0.5 } : { opacity: [0, 0.7, 0], y: [6, -8, -18] }}
            transition={{ duration: 2.2, delay: i * 0.6, repeat: Infinity, ease: 'easeOut' }}
          />
        ))}

      {/* Chopsticks behind the rim */}
      <rect x={150} y={26} width={7} height={86} rx={3.5} fill="#C8845A" stroke={INK} strokeWidth={2.5} transform="rotate(24 153 69)" />
      <rect x={165} y={22} width={7} height={86} rx={3.5} fill="#D9955F" stroke={INK} strokeWidth={2.5} transform="rotate(30 168 65)" />

      {/* Bowl back and inside */}
      <ellipse cx={120} cy={96} rx={100} ry={24} fill="#FFEBCC" stroke={INK} strokeWidth={4} />
      <ellipse cx={120} cy={97} rx={89} ry={19} fill="#3B2A3A" />

      <g clipPath="url(#bowl-inside)">
        <motion.g initial={false} animate={{ y: brothY - 118 }} transition={{ type: 'spring', stiffness: 60, damping: 14 }}>
          <ellipse cx={120} cy={118} rx={brothRx} ry={brothRy} fill="url(#broth)" />
          {/* Noodles */}
          <g stroke="#FFE08A" strokeWidth={4.5} fill="none" strokeLinecap="round">
            <path d="M68 116 Q80 104 92 116 Q104 128 116 116 Q128 104 140 116" />
            <path d="M92 122 Q104 110 116 122 Q128 134 140 122 Q152 110 166 120" stroke="#F5CD6A" />
            <path d="M78 110 Q90 100 102 110 Q114 120 126 110" stroke="#FFD778" />
          </g>
          <g transform="translate(120 112)">
            <AnimatePresence>
              {toppings.map((id, i) => (
                <motion.g
                  key={id}
                  initial={reduce ? { opacity: 0 } : { opacity: 0, y: -60 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 16, delay: i * 0.05 }}
                >
                  <Topping id={id} />
                </motion.g>
              ))}
            </AnimatePresence>
          </g>
        </motion.g>
      </g>

      {/* Bowl front */}
      <path d="M20 96 Q22 190 120 196 Q218 190 220 96 Q210 122 120 122 Q30 122 20 96 Z" fill="#FFEBCC" stroke={INK} strokeWidth={4} strokeLinejoin="round" />
      <path d="M34 140 Q120 160 206 140" stroke="#8CC0EB" strokeWidth={5} fill="none" strokeLinecap="round" />
      <path d="M44 160 Q120 178 196 160" stroke="#8CC0EB" strokeWidth={3} fill="none" strokeLinecap="round" opacity={0.7} />
      <ellipse cx={120} cy={196} rx={44} ry={8} fill="#FFEBCC" stroke={INK} strokeWidth={3.5} />
    </svg>
  )
}
