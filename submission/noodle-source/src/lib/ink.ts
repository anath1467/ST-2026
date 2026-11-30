// Pen strokes drawn on a slide. Points are fractions of the slide (0 to 1 is the slide itself, and ink can
// go past that onto the paper around it), so a stroke looks the same at any size. Widths are in units of a slide drawn INK_REF wide. Pure data and geometry, no React.

/** Width a slide is imagined at when sizing pen widths. */
export const INK_REF = 1000
export const MAX_POINTS = 800
export const MIN_WIDTH = 1
/** How far past the slide ink can go, as multiples of the slide's size: into the margin beside it and the paper below. */
export const MAX_X = 2.5
export const MAX_Y = 8
export const MAX_WIDTH = 60
/** The page number the shared whiteboard's strokes use. The database allows pages up to 500 and slide decks stop at 60. */
export const WHITEBOARD_PAGE = 500
/**
 * How far the whiteboard reaches in every direction, in board units (one unit is INK_REF world pixels, the width
 * the board starts at). Slides keep their small 0 to MAX_X and 0 to MAX_Y range; the board is open both ways.
 */
export const BOARD_LIMIT = 100

export type InkKind = 'pen' | 'highlighter' | 'line' | 'arrow' | 'rect' | 'ellipse'
export type InkStyle = 'solid' | 'dashed' | 'dotted' | 'neon' | 'rainbow'
export type Pt = [number, number]

export interface Brush {
  kind: InkKind
  style: InkStyle
  color: string
  width: number
}

export interface Stroke {
  id: string
  room_id: string
  author_id: string
  author_name: string
  page: number
  kind: InkKind
  style: InkStyle
  color: string
  width: number
  points: Pt[]
  created_at?: string
}

/** A stroke someone is still drawing. It only exists on screens until they lift the pen. */
export interface LiveStroke {
  id: string
  userId: string
  name: string
  page: number
  kind: InkKind
  style: InkStyle
  color: string
  width: number
  points: Pt[]
  at: number
}

export const KINDS: { id: InkKind; name: string; hint: string }[] = [
  { id: 'pen', name: 'Pen', hint: 'Freehand' },
  { id: 'highlighter', name: 'Marker', hint: 'Wide and see-through' },
  { id: 'line', name: 'Line', hint: 'Drag from one end to the other' },
  { id: 'arrow', name: 'Arrow', hint: 'Drag from the tail to the point' },
  { id: 'rect', name: 'Box', hint: 'Drag across a corner' },
  { id: 'ellipse', name: 'Circle', hint: 'Drag across the box it fits in' },
]

export const STYLES: { id: InkStyle; name: string }[] = [
  { id: 'solid', name: 'Solid' },
  { id: 'dashed', name: 'Dashed' },
  { id: 'dotted', name: 'Dotted' },
  { id: 'neon', name: 'Neon' },
  { id: 'rainbow', name: 'Rainbow' },
]

/** Inks that read on white paper. */
export const INK_COLOURS = ['#111827', '#dc2626', '#ea580c', '#ca8a04', '#059669', '#0891b2', '#2563eb', '#7c3aed', '#db2777', '#ffffff']

export const DEFAULT_BRUSH: Brush = { kind: 'pen', style: 'solid', color: '#2563eb', width: 5 }

const KIND_IDS = new Set<string>(KINDS.map((k) => k.id))
const STYLE_IDS = new Set<string>(STYLES.map((s) => s.id))
const HEX = /^#[0-9a-fA-F]{6}$/

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const round4 = (n: number) => Math.round(n * 10_000) / 10_000

/** Shapes are two corners; everything else is a path. */
export const isShape = (kind: InkKind) => kind === 'line' || kind === 'arrow' || kind === 'rect' || kind === 'ellipse'

/**
 * Keeps only well-formed points, on the slide or the paper around it, to four decimals. Anything else came from a
 * broken or hostile client. Whiteboard points may be negative and reach BOARD_LIMIT either way.
 */
export function cleanPoints(raw: unknown, max = MAX_POINTS, board = false): Pt[] {
  if (!Array.isArray(raw)) return []
  const out: Pt[] = []
  for (const p of raw) {
    if (out.length >= max) break
    if (Array.isArray(p) && typeof p[0] === 'number' && typeof p[1] === 'number' && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
      out.push(board ? [round4(clamp(p[0], -BOARD_LIMIT, BOARD_LIMIT)), round4(clamp(p[1], -BOARD_LIMIT, BOARD_LIMIT))] : [round4(clamp(p[0], 0, MAX_X)), round4(clamp(p[1], 0, MAX_Y))])
    }
  }
  return out
}

/** A brush from anywhere (storage, a classmate) turned into one that is safe to draw with. */
export function cleanBrush(raw: Partial<Brush> | null | undefined): Brush {
  const b = raw ?? {}
  return {
    kind: KIND_IDS.has(b.kind as string) ? (b.kind as InkKind) : DEFAULT_BRUSH.kind,
    style: STYLE_IDS.has(b.style as string) ? (b.style as InkStyle) : DEFAULT_BRUSH.style,
    color: typeof b.color === 'string' && HEX.test(b.color) ? b.color.toLowerCase() : DEFAULT_BRUSH.color,
    width: typeof b.width === 'number' && Number.isFinite(b.width) ? clamp(Math.round(b.width), MIN_WIDTH, MAX_WIDTH) : DEFAULT_BRUSH.width,
  }
}

/** A stroke from the database or a classmate, or null if it cannot be drawn. */
export function cleanStroke(raw: Partial<Stroke> & { points?: unknown }): Stroke | null {
  if (!raw || typeof raw.id !== 'string' || !KIND_IDS.has(raw.kind as string)) return null
  const brush = cleanBrush(raw)
  const points = cleanPoints(raw.points, MAX_POINTS, raw.page === WHITEBOARD_PAGE)
  if (!points.length) return null
  const kind = raw.kind as InkKind
  return {
    id: raw.id,
    room_id: String(raw.room_id ?? ''),
    author_id: String(raw.author_id ?? ''),
    author_name: String(raw.author_name ?? 'Classmate').slice(0, 40),
    page: typeof raw.page === 'number' ? raw.page : 0,
    kind,
    style: brush.style,
    color: brush.color,
    width: brush.width,
    // A shape only ever needs its two corners.
    points: isShape(kind) ? (points.length > 1 ? [points[0], points[points.length - 1]] : [points[0], points[0]]) : points,
    created_at: raw.created_at,
  }
}

/** At most `max` points, always keeping the first and last, so a long scribble stays under the database limit. */
export function thinTo(points: Pt[], max = MAX_POINTS): Pt[] {
  if (points.length <= max) return points
  const out: Pt[] = []
  const step = (points.length - 1) / (max - 1)
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)])
  return out
}

// ---------------------------------------------------------------- geometry
// Everything below works in "view units": x from 0 to INK_REF, y from 0 to INK_REF / aspect.

const toView = (p: Pt, h: number): Pt => [p[0] * INK_REF, p[1] * h]

/** Where the head of an arrow's two barbs sit. */
function arrowHead(from: Pt, to: Pt, width: number): [Pt, Pt] {
  const angle = Math.atan2(to[1] - from[1], to[0] - from[0])
  const size = Math.max(14, width * 4)
  const spread = Math.PI / 7
  return [
    [to[0] - size * Math.cos(angle - spread), to[1] - size * Math.sin(angle - spread)],
    [to[0] - size * Math.cos(angle + spread), to[1] - size * Math.sin(angle + spread)],
  ]
}

const f = (n: number) => Math.round(n * 100) / 100

/** An SVG path for a stroke. `aspect` is the slide's width over its height. */
export function strokePath(s: Pick<Stroke, 'kind' | 'points' | 'width'>, aspect: number): string {
  const h = INK_REF / aspect
  const pts = s.points.map((p) => toView(p, h))
  if (!pts.length) return ''
  const [a, b] = [pts[0], pts[pts.length - 1]]

  if (s.kind === 'line') return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`
  if (s.kind === 'arrow') {
    const [l, r] = arrowHead(a, b, s.width)
    return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}M${f(l[0])} ${f(l[1])}L${f(b[0])} ${f(b[1])}L${f(r[0])} ${f(r[1])}`
  }
  if (s.kind === 'rect') return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}L${f(a[0])} ${f(b[1])}Z`
  if (s.kind === 'ellipse') {
    const cx = (a[0] + b[0]) / 2
    const cy = (a[1] + b[1]) / 2
    const rx = Math.abs(b[0] - a[0]) / 2
    const ry = Math.abs(b[1] - a[1]) / 2
    return `M${f(cx - rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx + rx)} ${f(cy)}A${f(rx)} ${f(ry)} 0 1 0 ${f(cx - rx)} ${f(cy)}Z`
  }

  // Freehand: curves through the midpoints, which smooths out the jitter of a mouse.
  if (pts.length === 1) return `M${f(a[0])} ${f(a[1])}l0.01 0`
  if (pts.length === 2) return `M${f(a[0])} ${f(a[1])}L${f(b[0])} ${f(b[1])}`
  let d = `M${f(a[0])} ${f(a[1])}`
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i][0] + pts[i + 1][0]) / 2
    const my = (pts[i][1] + pts[i + 1][1]) / 2
    d += `Q${f(pts[i][0])} ${f(pts[i][1])} ${f(mx)} ${f(my)}`
  }
  return `${d}L${f(b[0])} ${f(b[1])}`
}

/** A stroke as a polyline in view units, for working out what the eraser touches. */
function outline(s: Pick<Stroke, 'kind' | 'points'>, h: number): Pt[] {
  const pts = s.points.map((p) => toView(p, h))
  if (pts.length < 2) return pts
  const [a, b] = [pts[0], pts[pts.length - 1]]
  if (s.kind === 'rect') return [a, [b[0], a[1]], b, [a[0], b[1]], a]
  if (s.kind === 'ellipse') {
    const cx = (a[0] + b[0]) / 2
    const cy = (a[1] + b[1]) / 2
    const rx = Math.abs(b[0] - a[0]) / 2
    const ry = Math.abs(b[1] - a[1]) / 2
    return Array.from({ length: 33 }, (_, i) => [cx + rx * Math.cos((i / 32) * Math.PI * 2), cy + ry * Math.sin((i / 32) * Math.PI * 2)] as Pt)
  }
  return s.kind === 'pen' || s.kind === 'highlighter' ? pts : [a, b]
}

function distToSegment(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const len = dx * dx + dy * dy
  const t = len === 0 ? 0 : clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len, 0, 1)
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))
}

/** Is the point (a fraction of the slide) within `radius` view units of the stroke's ink? */
export function touches(s: Pick<Stroke, 'kind' | 'points' | 'width'>, x: number, y: number, aspect: number, radius = 14): boolean {
  const h = INK_REF / aspect
  const line = outline(s, h)
  const p: Pt = [x * INK_REF, y * h]
  const reach = radius + s.width / 2
  if (line.length === 1) return Math.hypot(p[0] - line[0][0], p[1] - line[0][1]) <= reach
  for (let i = 1; i < line.length; i++) if (distToSegment(p, line[i - 1], line[i]) <= reach) return true
  return false
}

/** How a stroke is painted: the colour or gradient, dash pattern, opacity and any glow. */
export function paint(s: Pick<Stroke, 'kind' | 'style' | 'color' | 'width'>) {
  const marker = s.kind === 'highlighter'
  return {
    stroke: s.style === 'rainbow' ? 'rainbow' : s.color,
    // A marker is always see-through, whatever its style. It is laid over the page as it is, not multiplied
    // into it, because multiplying turns any colour near-black on a dark slide.
    opacity: marker ? 0.5 : 1,
    cap: marker ? ('butt' as const) : ('round' as const),
    dash: s.style === 'dashed' ? `${f(s.width * 2.4)} ${f(s.width * 2)}` : s.style === 'dotted' ? `0.1 ${f(Math.max(s.width * 2, 6))}` : undefined,
    glow: s.style === 'neon',
  }
}

/** The first and last points are all a shape needs, so a drag can be sent as two. */
export function corners(points: Pt[]): Pt[] {
  return points.length > 1 ? [points[0], points[points.length - 1]] : points
}

/** A colour the picker can show, from anything the user typed. */
export function safeColour(value: string, fallback = DEFAULT_BRUSH.color): string {
  return HEX.test(value) ? value.toLowerCase() : fallback
}

// ---------------------------------------------------------------- text description (for screen readers)

const NAMED_COLOURS: [string, string][] = [
  ['black', '#111827'],
  ['grey', '#6b7280'],
  ['white', '#ffffff'],
  ['red', '#dc2626'],
  ['orange', '#ea580c'],
  ['yellow', '#ca8a04'],
  ['green', '#059669'],
  ['teal', '#0891b2'],
  ['blue', '#2563eb'],
  ['purple', '#7c3aed'],
  ['pink', '#db2777'],
]

/** A plain colour word for a hex colour: the nearest of a small named palette. */
export function colourName(hex: string): string {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  if (!HEX.test(hex)) return 'dark'
  const [r, g, b] = rgb(hex)
  let best = NAMED_COLOURS[0][0]
  let bestDistance = Infinity
  for (const [name, value] of NAMED_COLOURS) {
    const [R, G, B] = rgb(value)
    const d = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2
    if (d < bestDistance) {
      bestDistance = d
      best = name
    }
  }
  return best
}

const NOUNS: Record<InkKind, [one: string, many: string]> = {
  pen: ['pen stroke', 'pen strokes'],
  highlighter: ['highlighter mark', 'highlighter marks'],
  line: ['line', 'lines'],
  arrow: ['arrow', 'arrows'],
  rect: ['box', 'boxes'],
  ellipse: ['circle', 'circles'],
}

function listWords(items: string[]): string {
  if (items.length <= 1) return items.join('')
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

/**
 * A sentence a screen reader can say for a set of strokes, since ink is only pictures: how many of each kind,
 * their colours, who drew them, and roughly where on the slide they are. Empty when there is no ink.
 */
export function describeInk(strokes: Pick<Stroke, 'kind' | 'style' | 'color' | 'points' | 'author_name'>[], opts: { board?: boolean } = {}): string {
  if (!strokes.length) return ''
  const counts = new Map<InkKind, number>()
  const colours = new Set<string>()
  const authors = new Set<string>()
  let sx = 0
  let sy = 0
  let n = 0
  for (const s of strokes) {
    counts.set(s.kind, (counts.get(s.kind) ?? 0) + 1)
    colours.add(s.style === 'rainbow' ? 'rainbow' : colourName(s.color))
    if (s.author_name) authors.add(s.author_name)
    for (const [x, y] of s.points) {
      sx += x
      sy += y
      n++
    }
  }
  const kinds = KINDS.filter((k) => counts.has(k.id)).map((k) => {
    const c = counts.get(k.id)!
    return `${c} ${NOUNS[k.id][c === 1 ? 0 : 1]}`
  })
  const parts = [`${listWords(kinds)} in ${listWords([...colours])}`]

  if (n && !opts.board) {
    const x = sx / n
    const y = sy / n
    const across = x > 1 ? 'in the margin to the right' : x < 1 / 3 ? 'left' : x > 2 / 3 ? 'right' : 'centre'
    const down = y > 1 ? 'below the slide' : y < 1 / 3 ? 'top' : y > 2 / 3 ? 'bottom' : 'middle'
    const where = y > 1 || x > 1 ? (y > 1 ? down : across) : across === 'centre' && down === 'middle' ? 'the centre' : across === 'centre' ? `the ${down}` : down === 'middle' ? `the ${across}` : `the ${down} ${across}`
    parts.push(`mostly ${where === 'below the slide' || where.startsWith('in the margin') ? where : `at ${where}`}`)
  }

  const names = [...authors]
  const by = names.length ? ` by ${names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} others` : listWords(names)}` : ''
  return `Drawing${by}: ${parts.join(', ')}.`
}
