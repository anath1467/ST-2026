// The whiteboard's view: where the screen sits over the board, and how far it is zoomed. Pure maths, so the
// parts that are easy to get subtly wrong (zooming about the pointer, staying inside the board) are tested.
import type { CSSProperties } from 'react'
import { BOARD_LIMIT, clamp, INK_REF } from './ink'

export interface Camera {
  /** Screen position of the board's origin. */
  x: number
  y: number
  /** Screen pixels per world pixel. */
  k: number
}

export const MIN_ZOOM = 0.02
export const MAX_ZOOM = 4
export const START_ZOOM = 0.8

/** Keeps the zoom in range and the middle of the screen inside the board. */
export function limit(cam: Camera, w: number, h: number): Camera {
  const k = clamp(cam.k, MIN_ZOOM, MAX_ZOOM)
  const edge = BOARD_LIMIT * INK_REF * k
  return { k, x: clamp(cam.x, w / 2 - edge, w / 2 + edge), y: clamp(cam.y, h / 2 - edge, h / 2 + edge) }
}

/** Zooms by `factor` while the board point under (px, py) stays under it. */
export function zoomAbout(cam: Camera, factor: number, px: number, py: number, w: number, h: number): Camera {
  const k = clamp(cam.k * factor, MIN_ZOOM, MAX_ZOOM)
  return limit({ k, x: px - ((px - cam.x) * k) / cam.k, y: py - ((py - cam.y) * k) / cam.k }, w, h)
}

/** A screen position as a point on the board, in board units. */
export const toBoard = (cam: Camera, sx: number, sy: number): [number, number] => [(sx - cam.x) / cam.k / INK_REF, (sy - cam.y) / cam.k / INK_REF]

/** A board point (in board units) as a screen position. */
export const toScreen = (cam: Camera, x: number, y: number) => ({ left: cam.x + x * INK_REF * cam.k, top: cam.y + y * INK_REF * cam.k })

/** The view that frames a box of board points (board units) with room around it, or the start view when there is none. */
export function frame(points: [number, number][], w: number, h: number): Camera {
  if (!points.length) return limit({ x: w / 2, y: h / 2, k: START_ZOOM }, w, h)
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of points) {
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
  }
  const [bw, bh] = [Math.max((x1 - x0) * INK_REF, 200), Math.max((y1 - y0) * INK_REF, 200)]
  const k = clamp(Math.min((w - 160) / bw, (h - 160) / bh), MIN_ZOOM, 1.5)
  return limit({ k, x: w / 2 - ((x0 + x1) / 2) * INK_REF * k, y: h / 2 - ((y0 + y1) / 2) * INK_REF * k }, w, h)
}

/**
 * Where to put a picture that has just arrived, in world pixels: across the top of the view, in the middle, at a size
 * that reads well without hiding the board. `aspect` is the picture's width over its height.
 */
export function placePicture(cam: Camera, w: number, h: number, aspect: number): { x: number; y: number; w: number } {
  let width = clamp(w * 0.36, 200, 520)
  if (width / aspect > h * 0.5) width = h * 0.5 * aspect
  return { x: ((w - width) / 2 - cam.x) / cam.k, y: (64 - cam.y) / cam.k, w: width / cam.k }
}

/** World pixels between dots on dotted paper, and between lines on ruled and squared paper. */
export const DOT_STEP = 50
export const RULE_STEP = 40

/** Grid spacing on screen: dots every 50 world pixels, thinning out by 5 as you zoom away so they never smear. */
export function dotSpacing(k: number): number {
  let step = DOT_STEP
  while (step * k < 14) step *= 5
  return step * k
}

/** The same for ruled and squared paper: a line every 40 world pixels, thinning out as you zoom away. */
export function ruleSpacing(k: number): number {
  let step = RULE_STEP
  while (step * k < 12) step *= 5
  return step * k
}

const PAPER = 'rgba(96,140,200,0.4)'

/** The CSS for a kind of paper under a view, so the pattern moves and zooms with the board. */
export function paperStyle(template: 'blank' | 'dots' | 'lines' | 'grid', cam: Camera): CSSProperties {
  if (template === 'blank') return {}
  if (template === 'dots') {
    const s = dotSpacing(cam.k)
    return { backgroundImage: `radial-gradient(${PAPER} 1px, transparent 1.5px)`, backgroundSize: `${s}px ${s}px`, backgroundPosition: `${cam.x}px ${cam.y}px` }
  }
  const s = ruleSpacing(cam.k)
  const across = `linear-gradient(to bottom, transparent calc(100% - 1.5px), ${PAPER} 0)`
  if (template === 'lines') return { backgroundImage: across, backgroundSize: `100% ${s}px`, backgroundPosition: `0 ${cam.y}px` }
  const down = `linear-gradient(to right, transparent calc(100% - 1.5px), ${PAPER} 0)`
  return { backgroundImage: `${across}, ${down}`, backgroundSize: `100% ${s}px, ${s}px 100%`, backgroundPosition: `0 ${cam.y}px, ${cam.x}px 0` }
}
