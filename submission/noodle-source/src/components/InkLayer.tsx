import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Camera } from '../lib/boardView'
import { BOARD_LIMIT, corners, describeInk, INK_REF, isShape, MAX_WIDTH, MAX_X, MAX_Y, MIN_WIDTH, paint, strokePath, thinTo, touches, type Brush, type LiveStroke, type Pt, type Stroke } from '../lib/ink'

/** A finished drawing, ready to save. */
export interface Draft {
  id: string
  kind: Brush['kind']
  style: Brush['style']
  color: string
  width: number
  points: Pt[]
}

/** Everything the layer needs to let someone draw, as opposed to only showing ink. */
export interface Drawing {
  /** The pen. Null means the eraser. */
  brush: Brush | null
  /** Strokes classmates are drawing right now. */
  live: LiveStroke[]
  /** Strokes already erased on this device but not yet gone from the list. */
  hidden: Set<string>
  canErase: (s: Stroke) => boolean
  onDraw: (page: number, draft: Draft) => void
  /** Called as a stroke grows, so classmates can watch it. Not called for erasing. */
  onProgress: (page: number, draft: Draft, finished: boolean) => void
  onErase: (stroke: Stroke) => void
  onMove?: (page: number, p: { x: number; y: number } | null) => void
}

/** Where the whiteboard's view sits: the screen position of world (0, 0), and the zoom. */
/** Lets the board stop a stroke that has already started, like when a second finger lands to pan or pinch. */
export interface InkControl {
  cancel: () => void
}

interface Props {
  page: number
  /** Width over height of the slide. */
  aspect: number
  /** How far the layer reaches, as multiples of the slide's width and height. Over 1 covers the paper around the slide. */
  extent?: { x: number; y: number }
  strokes: Stroke[]
  drawing?: Drawing
  /** Set for the whiteboard: the layer fills its box and ink is placed through this view instead of fitting a slide. */
  camera?: Camera
  controlRef?: React.MutableRefObject<InkControl | null>
}

type Paintable = Pick<Stroke, 'kind' | 'style' | 'color' | 'width' | 'points'>

export const StrokeShape = memo(function StrokeShape({ s, aspect, rainbow, glow, faded }: { s: Paintable; aspect: number; rainbow: string; glow: string; faded?: boolean }) {
  const p = paint(s)
  const d = strokePath(s, aspect)
  if (!d) return null
  const common = { d, fill: 'none', strokeLinecap: p.cap, strokeLinejoin: 'round' as const, strokeDasharray: p.dash }
  return (
    <g opacity={faded ? p.opacity * 0.7 : p.opacity}>
      {p.glow && <path {...common} stroke={s.color} strokeWidth={s.width * 2.6} opacity={0.5} filter={`url(#${glow})`} strokeDasharray={undefined} />}
      <path {...common} stroke={p.stroke === 'rainbow' ? `url(#${rainbow})` : p.stroke} strokeWidth={s.width} />
    </g>
  )
})

const RAINBOW = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899']

/** A stroke's box in board units, worked out once. With thousands of strokes this keeps panning smooth. */
const boxes = new WeakMap<object, [number, number, number, number]>()
function boxOf(s: Pick<Stroke, 'points' | 'width'>): [number, number, number, number] {
  let b = boxes.get(s)
  if (!b) {
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [x, y] of s.points) {
      if (x < x0) x0 = x
      if (x > x1) x1 = x
      if (y < y0) y0 = y
      if (y > y1) y1 = y
    }
    // Room for the pen's width, and for arrowheads, which reach past the end of the line.
    const pad = (Math.max(s.width * 4, 14) / INK_REF) * 2
    b = [x0 - pad, y0 - pad, x1 + pad, y1 + pad]
    boxes.set(s, b)
  }
  return b
}

/**
 * The ink on one slide. Always shows strokes; when given `drawing` it also takes the pointer, so
 * dragging draws (or erases) instead of selecting text or dropping a dot. With `camera` it is the
 * whiteboard's ink, which can be panned and zoomed.
 */
export function InkLayer({ page, aspect, extent = { x: 1, y: 1 }, strokes, drawing, camera, controlRef }: Props) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const rainbow = `rb${uid}`
  const glow = `gl${uid}`
  const board = !!camera
  const k = camera?.k ?? 1
  // The board is measured in square units, so its aspect is 1.
  const useAspect = board ? 1 : aspect
  const h = INK_REF / useAspect
  const [draft, setDraft] = useState<Draft | null>(null)
  const dragging = useRef<{ draft: Draft; lastSent: number; erased: Set<string> } | null>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const brush = drawing?.brush ?? null
  const erasing = !!drawing && !brush
  // Where the eraser is, so there is a ring to show what it will rub out. Null when it is not over the layer.
  const [ring, setRing] = useState<Pt | null>(null)

  // The board needs its own size to know which strokes are on screen.
  useLayoutEffect(() => {
    if (!board || !svg.current) return
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(svg.current)
    return () => ro.disconnect()
  }, [board])

  if (controlRef) {
    controlRef.current = {
      cancel: () => {
        const run = dragging.current
        dragging.current = null
        setDraft(null)
        // Tell classmates the half-drawn stroke is gone, without saving it.
        if (run && drawing && brush) drawing.onProgress(page, run.draft, true)
      },
    }
  }

  const at = (e: React.PointerEvent): Pt => {
    const r = (e.currentTarget as SVGElement).getBoundingClientRect()
    if (camera) {
      const world = (v: number, from: number, shift: number) => (v - from - shift) / camera.k / INK_REF
      return [Math.min(BOARD_LIMIT, Math.max(-BOARD_LIMIT, world(e.clientX, r.left, camera.x))), Math.min(BOARD_LIMIT, Math.max(-BOARD_LIMIT, world(e.clientY, r.top, camera.y)))]
    }
    // Points are fractions of the slide, so divide by the slide's share of the layer, not the whole layer.
    return [Math.min(MAX_X, Math.max(0, (e.clientX - r.left) / (r.width / extent.x))), Math.min(MAX_Y, Math.max(0, (e.clientY - r.top) / (r.height / extent.y)))]
  }

  function erase(p: Pt) {
    const run = dragging.current
    if (!run || !drawing) return
    for (const s of strokes) {
      if (run.erased.has(s.id) || drawing.hidden.has(s.id) || !drawing.canErase(s)) continue
      // The eraser is the same size on screen at any zoom, so its reach in the board shrinks as you zoom in.
      if (touches(s, p[0], p[1], useAspect, 14 / k)) {
        run.erased.add(s.id)
        drawing.onErase(s)
      }
    }
  }

  function down(e: React.PointerEvent) {
    if (!drawing || (e.pointerType === 'mouse' && e.button !== 0)) return
    e.preventDefault()
    ;(e.currentTarget as SVGElement).setPointerCapture(e.pointerId)
    const p = at(e)
    if (erasing) setRing(p)
    // On the board a pen keeps its size on screen whatever the zoom, so its width in the board is divided by the zoom.
    const width = board ? Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, Math.round(((brush?.width ?? 1) / k) * 10) / 10)) : Math.max(MIN_WIDTH, brush?.width ?? 1)
    const first: Draft = brush
      ? { id: crypto.randomUUID(), kind: brush.kind, style: brush.style, color: brush.color, width, points: isShape(brush.kind) ? [p, p] : [p] }
      : { id: '', kind: 'pen', style: 'solid', color: '#000000', width: 1, points: [p] }
    dragging.current = { draft: first, lastSent: 0, erased: new Set() }
    if (brush) {
      setDraft(first)
      drawing.onProgress(page, first, false)
    } else erase(p)
  }

  function move(e: React.PointerEvent) {
    if (!drawing) return
    const p = at(e)
    if (erasing) setRing(p)
    drawing.onMove?.(page, { x: p[0], y: p[1] })
    const run = dragging.current
    if (!run) return
    if (!brush) return erase(p)
    const last = run.draft.points[run.draft.points.length - 1]
    let next: Draft
    if (isShape(run.draft.kind)) next = { ...run.draft, points: [run.draft.points[0], p] }
    else {
      // Skip tiny moves: they add weight to the stroke and nothing to how it looks.
      if (Math.hypot((p[0] - last[0]) * INK_REF, (p[1] - last[1]) * h) < 1.5 / k) return
      next = { ...run.draft, points: [...run.draft.points, p] }
    }
    run.draft = next
    setDraft(next)
    const now = performance.now()
    if (now - run.lastSent > 70) {
      run.lastSent = now
      drawing.onProgress(page, next, false)
    }
  }

  function up() {
    const run = dragging.current
    dragging.current = null
    if (!run || !drawing || !brush) return
    setDraft(null)
    const d = run.draft
    // A shape that was only clicked has no size, so it is dropped instead of saved as a speck.
    const moved = d.points.length > 1 && (d.points[0][0] !== d.points[d.points.length - 1][0] || d.points[0][1] !== d.points[d.points.length - 1][1])
    if (isShape(d.kind) && !moved) return drawing.onProgress(page, d, true)
    const done: Draft = { ...d, points: isShape(d.kind) ? corners(d.points) : thinTo(d.points) }
    drawing.onProgress(page, done, true)
    drawing.onDraw(page, done)
  }

  // On the board, only strokes near the screen are drawn.
  const view = (() => {
    if (!camera || !size.w) return null
    const f = (px: number, shift: number) => (px - shift) / camera.k / INK_REF
    return [f(0, camera.x), f(0, camera.y), f(size.w, camera.x), f(size.h, camera.y)] as const
  })()
  const near = (s: Pick<Stroke, 'points' | 'width'>) => {
    if (!view) return true
    const [x0, y0, x1, y1] = boxOf(s)
    return x1 >= view[0] && x0 <= view[2] && y1 >= view[1] && y0 <= view[3]
  }

  const visible = strokes.filter((s) => !drawing?.hidden.has(s.id) && near(s))
  const others = drawing?.live.filter((l) => l.page === page) ?? []

  // Ink is only pictures, so a screen reader gets a sentence about it instead: what was drawn, in which colours, by whom.
  const description = useMemo(() => describeInk(strokes.filter((s) => !drawing?.hidden.has(s.id)), { board }), [strokes, drawing?.hidden, board])
  const label = description ? `${board ? 'Whiteboard' : `Slide ${page + 1}`}. ${description}` : null

  return (
    <svg
      ref={svg}
      className={`absolute ${board ? 'inset-0 size-full' : 'left-0 top-0'} ${drawing ? 'pointer-events-auto' : 'pointer-events-none'} ${drawing ? (erasing ? (ring ? 'cursor-none' : 'cursor-cell') : 'cursor-crosshair') : ''}`}
      viewBox={board ? undefined : `0 0 ${INK_REF * extent.x} ${h * extent.y}`}
      preserveAspectRatio={board ? undefined : 'none'}
      style={board ? { touchAction: 'none' } : { width: `${extent.x * 100}%`, height: `${extent.y * 100}%`, touchAction: drawing ? 'none' : undefined }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      onPointerDown={drawing ? down : undefined}
      onPointerMove={drawing ? move : undefined}
      onPointerUp={drawing ? up : undefined}
      onPointerCancel={drawing ? up : undefined}
      onPointerLeave={
        drawing
          ? () => {
              setRing(null)
              drawing.onMove?.(page, null)
            }
          : undefined
      }
    >
      <defs>
        <linearGradient id={rainbow} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={board ? INK_REF : INK_REF * extent.x} y2="0" spreadMethod={board ? 'reflect' : undefined}>
          {RAINBOW.map((c, i) => (
            <stop key={c} offset={i / (RAINBOW.length - 1)} stopColor={c} />
          ))}
        </linearGradient>
        <filter id={glow} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
      </defs>
      <g transform={camera ? `translate(${camera.x} ${camera.y}) scale(${camera.k})` : undefined}>
        {visible.map((s) => (
          <StrokeShape key={s.id} s={s} aspect={useAspect} rainbow={rainbow} glow={glow} />
        ))}
        {others.map((l) => (
          <StrokeShape key={l.id} s={l} aspect={useAspect} rainbow={rainbow} glow={glow} faded />
        ))}
        {draft && <StrokeShape s={draft} aspect={useAspect} rainbow={rainbow} glow={glow} />}
        {erasing && ring && (
          // The size of the eraser's reach, the same on screen at any zoom. White under dark, so it reads on any paper.
          <g pointerEvents="none" fill="none">
            <circle cx={ring[0] * INK_REF} cy={ring[1] * h} r={14 / k} stroke="#ffffff" strokeWidth={5 / k} />
            <circle cx={ring[0] * INK_REF} cy={ring[1] * h} r={14 / k} stroke="#111827" strokeWidth={2 / k} fill="rgba(255,255,255,0.25)" />
          </g>
        )}
      </g>
    </svg>
  )
}
