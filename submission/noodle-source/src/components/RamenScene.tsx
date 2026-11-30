import { useId, useState, type CSSProperties, type ReactNode } from 'react'

// Little cooking scenes for the loader. Motion lives in index.css (.ramen-*) so reduced motion can switch it off.

const INK = 'var(--line)'
const NOODLE = '#FFE7A8'
const BROTH = '#E8963A'
const WOOD = '#C98F1F'
const CREAM = '#FFF8EC'

const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` })

function Strand({ d, className, style, pathLength }: { d: string; className?: string; style?: CSSProperties; pathLength?: number }) {
  return (
    <g className={className} style={style} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d={d} pathLength={pathLength} stroke={INK} strokeWidth={7} />
      <path d={d} pathLength={pathLength} stroke={NOODLE} strokeWidth={4} />
    </g>
  )
}

function Stick({ x1, y1, x2, y2 }: { x1: number; y1: number; x2: number; y2: number }) {
  return (
    <g strokeLinecap="round">
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={INK} strokeWidth={7} />
      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={WOOD} strokeWidth={4} />
    </g>
  )
}

function Steam({ y, xs = [78, 100, 122] }: { y: number; xs?: number[] }) {
  return (
    <g fill="none" stroke="var(--text-soft)" strokeWidth={4} strokeLinecap="round">
      {xs.map((x, i) => (
        <path key={x} className="ramen-steam" style={delay(i * 0.6)} d={`M${x} ${y} q-6 -7 0 -14 t0 -14`} />
      ))}
    </g>
  )
}

// Bowl seen from slightly above. `inside` is clipped to the broth, `onTop` sits on it, both behind the bowl's front.
function Bowl({ color, inside, onTop }: { color: string; inside?: ReactNode; onTop?: ReactNode }) {
  const clip = useId()
  return (
    <g strokeLinejoin="round">
      <path d="M80 146 H120 L116 158 H84 Z" fill={color} stroke={INK} strokeWidth={3.5} />
      <ellipse cx={100} cy={92} rx={74} ry={16} fill={color} stroke={INK} strokeWidth={3.5} />
      <ellipse cx={100} cy={93} rx={65} ry={12} fill={BROTH} stroke={INK} strokeWidth={2.5} />
      <clipPath id={clip}>
        <ellipse cx={100} cy={93} rx={63} ry={10.5} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>{inside}</g>
      {onTop}
      <path d="M26 92 A74 16 0 0 0 174 92 C172 128 142 150 100 150 C58 150 28 128 26 92 Z" fill={color} stroke={INK} strokeWidth={3.5} />
      <path d="M44 120 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" fill="none" stroke={CREAM} strokeWidth={3} strokeLinecap="round" opacity={0.8} />
    </g>
  )
}

function Stir() {
  return (
    <>
      <Steam y={62} />
      <Bowl
        color="var(--sakura)"
        inside={
          <>
            <Strand d="M52 93 a48 7.5 0 1 0 96 0 a48 7.5 0 1 0 -96 0" pathLength={100} className="ramen-swirl" style={{ strokeDasharray: '16 9', ['--dash' as string]: '-25' }} />
            <Strand d="M72 93 a28 4.5 0 1 1 56 0 a28 4.5 0 1 1 -56 0" pathLength={100} className="ramen-swirl" style={{ strokeDasharray: '22 11.33', ['--dash' as string]: '-33.33', animationDuration: '1.4s' }} />
          </>
        }
        onTop={
          <g className="ramen-stir-x">
            <g className="ramen-stir-y">
              <Stick x1={94} y1={90} x2={126} y2={12} />
              <Stick x1={103} y1={91} x2={142} y2={16} />
            </g>
          </g>
        }
      />
    </>
  )
}

function Slurp() {
  const clip = useId()
  const wave = (x: number, y: number) => `M${x} ${y}` + ' q3 4 0 8 t0 8'.repeat(7)
  return (
    <>
      <Bowl
        color="var(--sky)"
        inside={
          <>
            <Strand d="M40 90 q8 -5 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" />
            <Strand d="M44 98 q8 -5 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" />
            {[0, 0.45].map((d) => (
              <ellipse key={d} className="ramen-ripple" style={delay(d)} cx={100} cy={92} rx={20} ry={4} fill="none" stroke={CREAM} strokeWidth={2} />
            ))}
          </>
        }
      />
      <g className="ramen-chomp">
        {/* Noodly the kung fu master: topknot, red headband, and a mouth full of noodles */}
        <circle cx={100} cy={8} r={5.5} fill="var(--broth)" stroke={INK} strokeWidth={3} />
        <circle cx={100} cy={32} r={19} fill="var(--broth)" stroke={INK} strokeWidth={3.5} />
        <path d="M87 26 Q90 20 97 18.5" stroke={NOODLE} strokeWidth={3} fill="none" strokeLinecap="round" />
        <path d="M83 26 Q100 33 117 26" stroke={INK} strokeWidth={8.5} fill="none" strokeLinecap="round" />
        <path d="M83 26 Q100 33 117 26" stroke="#E2452B" strokeWidth={5} fill="none" strokeLinecap="round" />
        <g stroke={INK} strokeWidth={2.8} fill="none" strokeLinecap="round">
          <path d="M88 39 Q92 34 96 39" />
          <path d="M104 39 Q108 34 112 39" />
        </g>
        <ellipse cx={85} cy={43} rx={3.4} ry={2.1} fill="#FF7EB6" opacity={0.8} />
        <ellipse cx={115} cy={43} rx={3.4} ry={2.1} fill="#FF7EB6" opacity={0.8} />
        <ellipse cx={100} cy={47} rx={6} ry={4.5} fill={INK} />
      </g>
      <clipPath id={clip}>
        <rect x={80} y={47} width={40} height={44} />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <g className="ramen-wiggle">
          <g className="ramen-suck">
            <Strand d={wave(95, 44)} />
            <Strand d={wave(105, 48)} />
            <Strand d={wave(100, 40)} />
          </g>
        </g>
      </g>
      <g className="ramen-blink" stroke="var(--text-soft)" strokeWidth={3} strokeLinecap="round" fill="none">
        <path d="M70 14 l-8 -4" />
        <path d="M68 26 h-9" />
        <path d="M130 14 l8 -4" />
        <path d="M132 26 h9" />
      </g>
    </>
  )
}

function Boil() {
  return (
    <>
      <path d="M44 160 H156" stroke={INK} strokeWidth={4} strokeLinecap="round" />
      {[72, 100, 128].map((x, i) => (
        <g key={x} transform={`translate(${x} 158)`}>
          <g className="ramen-flicker" style={delay(i * -0.23)}>
            <path d="M0 0 C-10 -4 -9 -17 0 -28 C9 -17 10 -4 0 0 Z" fill="var(--lantern)" stroke={INK} strokeWidth={3} strokeLinejoin="round" />
            <path d="M0 -3 C-4 -5 -4 -11 0 -16 C4 -11 4 -5 0 -3 Z" fill="var(--broth)" />
          </g>
        </g>
      ))}
      <g strokeLinejoin="round" stroke={INK} strokeWidth={3.5}>
        <rect x={28} y={82} width={20} height={11} rx={5.5} fill="var(--sky-lip)" />
        <rect x={152} y={82} width={20} height={11} rx={5.5} fill="var(--sky-lip)" />
        <path d="M44 72 H156 V128 Q156 142 142 142 H58 Q44 142 44 128 Z" fill="var(--sky)" />
        <rect x={40} y={66} width={120} height={10} rx={5} fill="var(--sky)" />
      </g>
      <path d="M52 110 q8 -6 16 0 t16 0 t16 0 t16 0 t16 0 t16 0" fill="none" stroke={CREAM} strokeWidth={3} strokeLinecap="round" opacity={0.8} />
      <Strand d="M148 70 q12 4 8 16 q-4 12 6 20" className="ramen-dangle" style={{ transformOrigin: '148px 70px' }} />
      <Strand d="M58 70 q-10 6 -6 16" className="ramen-dangle" style={{ ...delay(-0.6), transformOrigin: '58px 70px' }} />
      {[
        [44, 'ramen-puff-l', 0],
        [44, 'ramen-puff-l', 0.7],
        [156, 'ramen-puff-r', 0.35],
        [156, 'ramen-puff-r', 1.05],
      ].map(([x, cls, d], i) => (
        <g key={i} transform={`translate(${x} 62)`}>
          <circle r={7} className={cls as string} style={delay(d as number)} fill="var(--text-soft)" />
        </g>
      ))}
      <g className="ramen-rattle" strokeLinejoin="round" stroke={INK}>
        <rect x={92} y={40} width={16} height={10} rx={4} fill="var(--broth)" strokeWidth={3} />
        <path d="M42 68 C46 44 154 44 158 68 Z" fill="var(--sky-lip)" strokeWidth={3.5} />
        <path d="M64 60 Q76 52 92 50" fill="none" stroke={CREAM} strokeWidth={3} strokeLinecap="round" opacity={0.7} />
      </g>
    </>
  )
}

function Toppings() {
  const drop = (x: number, y: number, d: number, shape: ReactNode) => (
    <g transform={`translate(${x} ${y})`}>
      <g className="ramen-drop" style={delay(d)}>
        {shape}
      </g>
    </g>
  )
  return (
    <>
      <Steam y={60} xs={[70, 92, 114]} />
      <Bowl
        color="var(--good)"
        inside={
          <>
            <Strand d="M36 88 q8 -5 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" />
            <Strand d="M40 95 q8 -5 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" />
            <Strand d="M44 102 q8 -5 16 0 t16 0 t16 0 t16 0 t16 0 t16 0 t16 0" />
          </>
        }
        onTop={
          <g stroke={INK} strokeLinejoin="round">
            {drop(130, 76, 0, <rect x={-11} y={-15} width={22} height={30} rx={2} fill="#23443A" strokeWidth={3} transform="rotate(12)" />)}
            {drop(
              78,
              88,
              0.5,
              <>
                <ellipse rx={14} ry={8} fill={CREAM} strokeWidth={3} />
                <ellipse cx={1} rx={7} ry={4} fill="#FF9F1C" strokeWidth={2} />
              </>,
            )}
            {drop(
              112,
              93,
              1,
              <>
                <ellipse rx={12} ry={7} fill={CREAM} strokeWidth={3} />
                <path d="M-5 0 a5 3 0 1 1 5 2.5 a3 2 0 1 1 -2 -2" fill="none" stroke="var(--sakura)" strokeWidth={2} strokeLinecap="round" />
              </>,
            )}
            {drop(
              105,
              90,
              1.5,
              [
                [-9, -6],
                [-15, 6],
                [27, 6],
                [-41, 4],
                [41, -2],
              ].map(([cx, cy]) => <circle key={cx} cx={cx} cy={cy} r={3.2} fill="#7BD67B" strokeWidth={1.8} />),
            )}
          </g>
        }
      />
    </>
  )
}

function Drain() {
  const clip = useId()
  return (
    <>
      <Steam y={144} xs={[70, 90, 110]} />
      <g strokeLinejoin="round" stroke={INK} strokeWidth={3.5}>
        <path d="M40 172 V156 H140 V172" fill="var(--surface-2)" />
        <rect x={34} y={150} width={112} height={9} rx={4.5} fill="var(--lantern)" />
      </g>
      {[76, 90, 104].map((x, i) => (
        <circle key={x} className="ramen-drip" style={delay(i * 0.25)} cx={x} cy={118} r={3} fill="var(--sky)" stroke={INK} strokeWidth={1.5} />
      ))}
      <g className="ramen-toss">
        <g className="ramen-hop">
          <Strand d="M62 76 q6 -20 12 0 t12 0 t12 0 t12 0 t12 0" />
          <Strand d="M68 78 q6 -16 12 0 t12 0 t12 0 t12 0" />
        </g>
        <clipPath id={clip}>
          <path d="M58 78 H122 L112 116 Q90 124 68 116 Z" />
        </clipPath>
        <path d="M58 78 H122 L112 116 Q90 124 68 116 Z" fill="var(--sky)" stroke={INK} strokeWidth={3.5} strokeLinejoin="round" />
        <g clipPath={`url(#${clip})`} stroke={INK} strokeWidth={1.5} opacity={0.45}>
          {[66, 74, 82, 90, 98, 106, 114].map((x) => (
            <line key={x} x1={x} y1={78} x2={x} y2={124} />
          ))}
          {[88, 98, 108].map((y) => (
            <line key={y} x1={56} y1={y} x2={124} y2={y} />
          ))}
        </g>
        <path d="M124 77 L180 70" stroke={INK} strokeWidth={9} strokeLinecap="round" />
        <path d="M124 77 L180 70" stroke={WOOD} strokeWidth={5} strokeLinecap="round" />
        <rect x={54} y={72} width={72} height={9} rx={4.5} fill="var(--sky-lip)" stroke={INK} strokeWidth={3} />
      </g>
    </>
  )
}

const SCENES = [
  { Scene: Stir, label: 'Chopsticks stirring a bowl of ramen' },
  { Scene: Slurp, label: 'Noodly slurping noodles from a bowl' },
  { Scene: Boil, label: 'A pot of noodles boiling on the stove' },
  { Scene: Toppings, label: 'Toppings dropping into a bowl of ramen' },
  { Scene: Drain, label: 'Noodles being tossed in a strainer' },
]

// Shuffled once per page load, then stepped through so back-to-back loaders never repeat.
const order = SCENES.map((_, i) => i).sort(() => Math.random() - 0.5)
let next = 0

export function RamenScene({ size = 220 }: { size?: number }) {
  const [{ Scene, label }] = useState(() => SCENES[order[next++ % order.length]])
  return (
    <svg className="ramen" viewBox="0 0 200 170" width={size} height={(size * 170) / 200} role="img" aria-label={label}>
      <Scene />
    </svg>
  )
}
