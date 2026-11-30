// Helpers for the shop wallpapers. Unlike the Japanese scenes, these paint their own full background,
// so each one carries a palette. In the Day theme the colours are washed toward cream (backgrounds)
// or darkened a little (things in front), which keeps text readable and the scene recognisable.

export const TAU = Math.PI * 2

const RGB_TEXT = /^rgb\((\d+),(\d+),(\d+)\)$/

/** Accepts #rgb, #rrggbb, or the rgb(r,g,b) text that mix() and tone() hand back. */
function rgb(color: string): [number, number, number] {
  const m = RGB_TEXT.exec(color)
  if (m) return [Number(m[1]), Number(m[2]), Number(m[3])]
  let h = color.replace('#', '')
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]
  const n = parseInt(h, 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Blends two colours. `t` is how much of `b` to use. */
export function mix(a: string, b: string, t: number): string {
  const [r1, g1, b1] = rgb(a)
  const [r2, g2, b2] = rgb(b)
  const c = (x: number, y: number) => Math.round(x + (y - x) * t)
  return `rgb(${c(r1, r2)},${c(g1, g2)},${c(b1, b2)})`
}

export function alpha(color: string, a: number): string {
  const [r, g, b] = rgb(color)
  return `rgba(${r},${g},${b},${a})`
}

export interface Tone {
  night: boolean
  /** A colour for the backdrop. */
  bg(color: string): string
  /** A colour for things drawn on top of the backdrop. */
  fg(color: string): string
}

export function tone(night: boolean): Tone {
  return {
    night,
    bg: (c) => (night ? c : mix(c, '#FFF9D2', 0.7)),
    fg: (c) => (night ? c : mix(c, '#2B2F55', 0.28)),
  }
}

/** Fills the whole canvas with a top-to-bottom gradient. */
export function sky(g: CanvasRenderingContext2D, w: number, h: number, stops: string[], t: Tone) {
  const grad = g.createLinearGradient(0, 0, 0, h)
  stops.forEach((c, i) => grad.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), t.bg(c)))
  g.fillStyle = grad
  g.fillRect(0, 0, w, h)
}

export function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
}

/** A soft round glow that fades to nothing at its edge. */
export function halo(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, a: number) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, alpha(color, a))
  grad.addColorStop(1, alpha(color, 0))
  g.fillStyle = grad
  g.fillRect(x - r, y - r, r * 2, r * 2)
}

export const rand = (min: number, max: number) => min + Math.random() * (max - min)
export const seconds = (t: number) => t / 1000
