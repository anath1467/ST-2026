import type { SceneFactory } from './common'
import { alpha, disc, halo, rand, sky, seconds, tone, TAU } from './kit'

// Soft blobs, things that fall, things that rise, and clouds.

// ---------------------------------------------------------------- blobs

interface BlobOptions {
  /** Backdrop colours, top to bottom. The blobs use the rest. */
  base: string[]
  blobs: string[]
  /** 'drift' wanders around the screen, 'rise' floats up and down like a lava lamp. */
  mode?: 'drift' | 'rise'
  strength?: number
}

export const blobs =
  ({ base, blobs: colors, mode = 'drift', strength = 0.6 }: BlobOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    const items = colors.map((color, i) => ({ color, a: 0.18 + i * 0.07, b: 0.13 + i * 0.05, p: i * 1.7, q: i * 2.3, r: 0.32 + (i % 3) * 0.1 }))
    return {
      resize(width, height) {
        w = width
        h = height
      },
      draw(_dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)
        const size = Math.max(w, h)
        for (const b of items) {
          const x = w * (0.5 + 0.42 * Math.sin(s * b.a + b.p))
          const y = mode === 'rise' ? h * (0.5 + 0.55 * Math.sin(s * b.b * 0.8 + b.q)) : h * (0.5 + 0.4 * Math.cos(s * b.b + b.q))
          const r = size * b.r * (mode === 'rise' ? 0.55 : 1) * (1 + 0.1 * Math.sin(s * 0.7 + b.p))
          const grad = g.createRadialGradient(x, y, 0, x, y, r)
          const c = night ? b.color : t.fg(b.color)
          grad.addColorStop(0, alpha(c, strength))
          grad.addColorStop(1, alpha(c, 0))
          g.fillStyle = grad
          g.fillRect(x - r, y - r, r * 2, r * 2)
        }
      },
    }
  }

// ---------------------------------------------------------------- falling things

type FallKind = 'snow' | 'leaf' | 'confetti' | 'glitter' | 'ember'

interface FallOptions {
  kind: FallKind
  base: string[]
  colors: string[]
  count: number
  /** Pixels per second, roughly. */
  speed: number
}

interface Piece {
  x: number
  y: number
  s: number
  vy: number
  sway: number
  ph: number
  rot: number
  spin: number
  color: string
}

export const fall =
  ({ kind, base, colors, count, speed }: FallOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let pieces: Piece[] = []
    const up = kind === 'ember'

    const make = (anywhere: boolean): Piece => {
      const s = kind === 'snow' ? rand(1.5, 5) : kind === 'ember' ? rand(1, 3.2) : kind === 'glitter' ? rand(3, 8) : rand(5, 12)
      return {
        x: rand(0, w),
        y: anywhere ? rand(0, h) : up ? h + 10 : -10,
        s,
        vy: speed * rand(0.6, 1.4) * (kind === 'snow' ? 0.4 + s / 8 : 1) * (up ? -1 : 1),
        sway: rand(10, 40),
        ph: rand(0, TAU),
        rot: rand(0, TAU),
        spin: rand(-2, 2),
        color: colors[Math.floor(Math.random() * colors.length)],
      }
    }

    return {
      resize(width, height) {
        w = width
        h = height
        const n = Math.round(count * Math.min(1.4, (w * h) / 900000 + 0.35))
        pieces = Array.from({ length: n }, () => make(true))
      },
      draw(dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)
        if (kind === 'ember') halo(g, w * 0.5, h * 1.05, Math.max(w, h) * 0.7, t.fg('#ff6a1f'), night ? 0.25 : 0.18)
        for (const p of pieces) {
          p.y += p.vy * dt
          p.rot += p.spin * dt
          if (up ? p.y < -12 : p.y > h + 12) Object.assign(p, make(false))
          const x = p.x + Math.sin(s * 0.9 + p.ph) * p.sway
          g.save()
          g.translate(x, p.y)
          g.rotate(p.rot)
          g.fillStyle = t.fg(p.color)
          if (kind === 'snow') {
            g.globalAlpha = 0.55 + p.s / 14
            disc(g, 0, 0, p.s)
            g.fill()
          } else if (kind === 'ember') {
            g.globalAlpha = 0.5 + 0.5 * Math.sin(s * 3 + p.ph)
            disc(g, 0, 0, p.s)
            g.fill()
          } else if (kind === 'leaf') {
            g.beginPath()
            g.moveTo(0, -p.s)
            g.quadraticCurveTo(p.s * 0.9, -p.s * 0.2, 0, p.s)
            g.quadraticCurveTo(-p.s * 0.9, -p.s * 0.2, 0, -p.s)
            g.fill()
            g.strokeStyle = 'rgba(0,0,0,0.25)'
            g.lineWidth = 1
            g.beginPath()
            g.moveTo(0, -p.s)
            g.lineTo(0, p.s)
            g.stroke()
          } else if (kind === 'confetti') {
            // Flipping: the width shrinks to nothing and back.
            g.scale(Math.cos(s * 3 + p.ph), 1)
            g.fillRect(-p.s / 2, -p.s * 0.3, p.s, p.s * 0.6)
          } else {
            // Glitter: a four-point star that twinkles.
            const tw = 0.4 + 0.6 * Math.abs(Math.sin(s * 2.4 + p.ph))
            g.globalAlpha = tw
            g.beginPath()
            g.moveTo(0, -p.s * tw)
            g.quadraticCurveTo(p.s * 0.15, -p.s * 0.15, p.s * tw, 0)
            g.quadraticCurveTo(p.s * 0.15, p.s * 0.15, 0, p.s * tw)
            g.quadraticCurveTo(-p.s * 0.15, p.s * 0.15, -p.s * tw, 0)
            g.quadraticCurveTo(-p.s * 0.15, -p.s * 0.15, 0, -p.s * tw)
            g.fill()
          }
          g.restore()
        }
      },
    }
  }

// ---------------------------------------------------------------- bubbles

interface BubbleOptions {
  base: string[]
  rim: string
  fill?: string
  count: number
  min: number
  max: number
  speed: number
  /** Soap bubbles shift colour around their edge. */
  iridescent?: boolean
  rays?: boolean
}

interface Bubble {
  x: number
  y: number
  r: number
  vy: number
  ph: number
}

export const bubbles =
  ({ base, rim, fill = '#ffffff', count, min, max, speed, iridescent, rays }: BubbleOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let list: Bubble[] = []
    const make = (anywhere: boolean): Bubble => {
      const r = rand(min, max)
      return { x: rand(0, w), y: anywhere ? rand(0, h) : h + r + 4, r, vy: speed * rand(0.7, 1.3) * (0.5 + r / max), ph: rand(0, TAU) }
    }
    return {
      resize(width, height) {
        w = width
        h = height
        list = Array.from({ length: Math.round(count * Math.min(1.4, (w * h) / 900000 + 0.35)) }, () => make(true))
      },
      draw(dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)
        if (rays) {
          g.save()
          g.globalAlpha = night ? 0.1 : 0.12
          g.fillStyle = '#ffffff'
          for (let i = 0; i < 5; i++) {
            const x = w * (0.1 + i * 0.22) + Math.sin(s * 0.2 + i) * 30
            g.beginPath()
            g.moveTo(x, 0)
            g.lineTo(x + 70, 0)
            g.lineTo(x + 240, h)
            g.lineTo(x - 90, h)
            g.fill()
          }
          g.restore()
        }
        for (const b of list) {
          b.y -= b.vy * dt
          if (b.y < -b.r - 4) Object.assign(b, make(false))
          const x = b.x + Math.sin(s * 0.8 + b.ph) * (6 + b.r * 0.4)
          g.save()
          g.globalAlpha = 0.85
          if (iridescent) {
            const hue = (s * 20 + b.ph * 60) % 360
            const grad = g.createRadialGradient(x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.1, x, b.y, b.r)
            grad.addColorStop(0, 'rgba(255,255,255,0.35)')
            grad.addColorStop(0.75, `hsla(${hue},90%,${night ? 70 : 45}%,0.12)`)
            grad.addColorStop(1, `hsla(${(hue + 120) % 360},90%,${night ? 70 : 45}%,0.7)`)
            g.fillStyle = grad
            disc(g, x, b.y, b.r)
            g.fill()
          } else {
            g.fillStyle = alpha(t.fg(fill), 0.16)
            disc(g, x, b.y, b.r)
            g.fill()
            g.strokeStyle = t.fg(rim)
            g.lineWidth = Math.max(1, b.r * 0.08)
            g.stroke()
          }
          g.fillStyle = 'rgba(255,255,255,0.8)'
          disc(g, x - b.r * 0.35, b.y - b.r * 0.35, Math.max(1, b.r * 0.16))
          g.fill()
          g.restore()
        }
      },
    }
  }

// ---------------------------------------------------------------- clouds

interface CloudOptions {
  base: string[]
  cloud: string
  sun?: string
  count: number
}

export const clouds =
  ({ base, cloud, sun, count }: CloudOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let list: { x: number; y: number; s: number; v: number; puffs: { dx: number; dy: number; r: number }[] }[] = []
    return {
      resize(width, height) {
        w = width
        h = height
        list = Array.from({ length: count }, (_, i) => {
          const s = rand(0.6, 1.5)
          return {
            x: rand(-100, w),
            y: h * (0.08 + (i / count) * 0.7) + rand(-20, 20),
            s,
            v: 6 + s * 8,
            puffs: Array.from({ length: 6 }, (_, k) => ({ dx: (k - 2.5) * 38 + rand(-8, 8), dy: rand(-14, 6) - (k === 2 || k === 3 ? 12 : 0), r: rand(26, 46) })),
          }
        })
      },
      draw(dt, now) {
        sky(g, w, h, base, t)
        if (sun) {
          halo(g, w * 0.82, h * 0.18, Math.min(w, h) * 0.5, t.fg(sun), 0.5)
          g.fillStyle = t.fg(sun)
          disc(g, w * 0.82, h * 0.18, Math.min(w, h) * 0.07)
          g.fill()
        }
        void now
        for (const c of list) {
          c.x += c.v * dt
          if (c.x > w + 260) c.x = -260
          g.fillStyle = alpha(t.fg(cloud), 0.88)
          for (const p of c.puffs) {
            disc(g, c.x + p.dx * c.s, c.y + p.dy * c.s, p.r * c.s)
            g.fill()
          }
        }
      },
    }
  }
