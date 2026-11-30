// Shared pieces for the animated wallpapers. Every scene draws in CSS pixels onto one fixed canvas
// (the sky is left clear, so the page background shows through), keeps its still scenery on an
// offscreen layer, and only redraws what moves.

export interface Scene {
  resize(w: number, h: number, dpr: number): void
  draw(dt: number, t: number): void
}

/** `night` follows the app theme: Tokyo Night is true, Day is false. */
export type SceneFactory = (ctx: CanvasRenderingContext2D, night: boolean) => Scene

export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

/** Paints still scenery once onto an offscreen canvas, in CSS pixel coordinates. */
export function layer(w: number, h: number, dpr: number, paint: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * dpr))
  canvas.height = Math.max(1, Math.round(h * dpr))
  const g = canvas.getContext('2d')!
  g.scale(dpr, dpr)
  paint(g)
  return canvas
}

export function pick<T>(rand: () => number, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length)]
}

/** A petal: a soft heart shape, `s` is its half length. Draws at the current origin. */
export function petalPath(g: CanvasRenderingContext2D, s: number) {
  g.beginPath()
  g.moveTo(0, -s * 0.6)
  g.bezierCurveTo(s * 0.5, -s * 1.1, s * 1.0, -s * 0.1, 0, s)
  g.bezierCurveTo(-s * 1.0, -s * 0.1, -s * 0.5, -s * 1.1, 0, -s * 0.6)
  g.closePath()
}

/** Mount Fuji: a concave cone with a snow cap. `baseY` is the foot, `ph` the height. */
export function fuji(g: CanvasRenderingContext2D, cx: number, baseY: number, bw: number, ph: number, body: string, snow: string) {
  const top = baseY - ph
  const pw = bw * 0.035
  const shape = () => {
    g.beginPath()
    g.moveTo(cx - bw / 2, baseY)
    g.quadraticCurveTo(cx - bw * 0.16, baseY - ph * 0.3, cx - pw, top)
    g.lineTo(cx + pw, top)
    g.quadraticCurveTo(cx + bw * 0.16, baseY - ph * 0.3, cx + bw / 2, baseY)
    g.closePath()
  }
  shape()
  g.fillStyle = body
  g.fill()
  g.save()
  shape()
  g.clip()
  g.fillStyle = snow
  g.beginPath()
  g.moveTo(cx - bw, top - 2)
  g.lineTo(cx + bw, top - 2)
  const steps = 9
  const edge = top + ph * 0.24
  for (let i = 0; i <= steps; i++) {
    const x = cx + bw * (0.5 - i / steps)
    g.lineTo(x, edge + (i % 2 ? ph * 0.07 : -ph * 0.03) + Math.sin(i * 1.7) * ph * 0.02)
  }
  g.closePath()
  g.fill()
  g.restore()
}

/** A row of rolling hills along the bottom. */
export function hills(g: CanvasRenderingContext2D, w: number, h: number, baseY: number, amp: number, seed: number, color: string) {
  const rand = rng(seed)
  const a = 0.6 + rand() * 0.8
  const b = 1.3 + rand() * 1.4
  const p1 = rand() * 6
  const p2 = rand() * 6
  g.fillStyle = color
  g.beginPath()
  g.moveTo(0, h)
  for (let x = 0; x <= w + 8; x += 8) {
    g.lineTo(x, baseY - amp * (0.55 * Math.sin((x / w) * Math.PI * a + p1) + 0.45 * Math.sin((x / w) * Math.PI * b + p2)))
  }
  g.lineTo(w + 8, h)
  g.closePath()
  g.fill()
}

export function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) {
  const grad = g.createRadialGradient(x, y, 0, x, y, r)
  grad.addColorStop(0, color.replace('A', String(alpha)))
  grad.addColorStop(1, color.replace('A', '0'))
  g.fillStyle = grad
  g.fillRect(x - r, y - r, r * 2, r * 2)
}

/** A five-tier pagoda, drawn in one flat colour. */
export function pagoda(g: CanvasRenderingContext2D, x: number, baseY: number, s: number, color: string) {
  g.fillStyle = color
  let y = baseY
  let width = s
  for (let i = 0; i < 5; i++) {
    const bodyH = s * 0.16
    g.fillRect(x - width * 0.34, y - bodyH, width * 0.68, bodyH)
    const roofY = y - bodyH
    g.beginPath()
    g.moveTo(x - width * 0.62, roofY + s * 0.02)
    g.quadraticCurveTo(x - width * 0.3, roofY, x, roofY - s * 0.07)
    g.quadraticCurveTo(x + width * 0.3, roofY, x + width * 0.62, roofY + s * 0.02)
    g.quadraticCurveTo(x + width * 0.3, roofY + s * 0.045, x, roofY + s * 0.045)
    g.quadraticCurveTo(x - width * 0.3, roofY + s * 0.045, x - width * 0.62, roofY + s * 0.02)
    g.closePath()
    g.fill()
    y = roofY - s * 0.05
    width *= 0.84
  }
  g.fillRect(x - s * 0.012, y - s * 0.24, s * 0.024, s * 0.26)
}
