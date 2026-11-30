import type { SceneFactory } from './common'
import { alpha, disc, halo, rand, seconds, sky, tone, TAU } from './kit'

// The night sky, flat patterns, and the eclipse.

// ---------------------------------------------------------------- stars

interface StarOptions {
  mode: 'twinkle' | 'meteor' | 'constellation' | 'warp' | 'nebula'
  base: string[]
  /** Big soft colour clouds, for 'nebula'. */
  nebula?: string[]
  /** What the stars and trails are drawn in. */
  star?: string
}

interface Star {
  x: number
  y: number
  r: number
  ph: number
  vx: number
  vy: number
}

export const stars =
  ({ mode, base, nebula = [], star = '#ffffff' }: StarOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let list: Star[] = []
    let meteors: { x: number; y: number; vx: number; vy: number; life: number }[] = []
    let nextMeteor = 0
    let streaks: { a: number; d: number; v: number }[] = []

    const diag = () => Math.hypot(w, h) / 2

    return {
      resize(width, height) {
        w = width
        h = height
        const area = Math.min(1.6, (w * h) / 900000 + 0.35)
        const n = Math.round((mode === 'constellation' ? 80 : mode === 'warp' ? 180 : 190) * area)
        list = Array.from({ length: n }, () => ({
          x: rand(0, w),
          y: rand(0, h),
          r: rand(0.5, mode === 'constellation' ? 2.2 : 1.8),
          ph: rand(0, TAU),
          vx: rand(-9, 9),
          vy: rand(-9, 9),
        }))
        streaks = Array.from({ length: Math.round(150 * area) }, () => ({ a: rand(0, TAU), d: rand(0, 1), v: rand(0.25, 0.9) }))
      },
      draw(dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)
        const color = t.fg(night ? star : '#2B2F55')

        if (mode === 'nebula') {
          nebula.forEach((c, i) => {
            const x = w * (0.5 + 0.34 * Math.sin(s * 0.05 + i * 2.1))
            const y = h * (0.5 + 0.3 * Math.cos(s * 0.04 + i * 1.3))
            halo(g, x, y, Math.max(w, h) * (0.5 + 0.08 * Math.sin(s * 0.2 + i)), t.fg(c), 0.5)
          })
        }

        if (mode === 'warp') {
          const cx = w / 2
          const cy = h / 2
          const reach = diag()
          g.lineCap = 'round'
          for (const k of streaks) {
            const before = k.d
            k.d += k.v * dt * (0.25 + k.d * 2.2)
            if (k.d > 1) {
              k.d = rand(0, 0.08)
              k.a = rand(0, TAU)
            }
            const r0 = before * reach
            const r1 = k.d * reach
            g.strokeStyle = alpha(color, Math.min(1, 0.15 + k.d))
            g.lineWidth = 0.6 + k.d * 2.2
            g.beginPath()
            g.moveTo(cx + Math.cos(k.a) * r0, cy + Math.sin(k.a) * r0)
            g.lineTo(cx + Math.cos(k.a) * (r1 + 2), cy + Math.sin(k.a) * (r1 + 2))
            g.stroke()
          }
          return
        }

        if (mode === 'constellation') {
          for (const p of list) {
            p.x += p.vx * dt
            p.y += p.vy * dt
            if (p.x < -10) p.x = w + 10
            if (p.x > w + 10) p.x = -10
            if (p.y < -10) p.y = h + 10
            if (p.y > h + 10) p.y = -10
          }
          g.lineWidth = 1
          const reach = Math.min(150, Math.max(90, w / 9))
          for (let i = 0; i < list.length; i++) {
            for (let j = i + 1; j < list.length; j++) {
              const d = Math.hypot(list[i].x - list[j].x, list[i].y - list[j].y)
              if (d < reach) {
                g.strokeStyle = alpha(color, (1 - d / reach) * 0.45)
                g.beginPath()
                g.moveTo(list[i].x, list[i].y)
                g.lineTo(list[j].x, list[j].y)
                g.stroke()
              }
            }
          }
        }

        for (const p of list) {
          g.fillStyle = alpha(color, 0.45 + 0.55 * Math.abs(Math.sin(s * 0.9 + p.ph)))
          disc(g, p.x, p.y, p.r)
          g.fill()
        }

        if (mode === 'meteor') {
          nextMeteor -= dt
          if (nextMeteor <= 0) {
            nextMeteor = rand(0.4, 1.8)
            const speed = rand(500, 900)
            const angle = rand(0.45, 0.8)
            meteors.push({ x: rand(w * 0.2, w * 1.1), y: rand(-40, h * 0.4), vx: -Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1 })
          }
          meteors = meteors.filter((m) => m.life > 0 && m.x > -300 && m.y < h + 300)
          for (const m of meteors) {
            m.x += m.vx * dt
            m.y += m.vy * dt
            m.life -= dt * 0.7
            const len = 0.16
            const grad = g.createLinearGradient(m.x, m.y, m.x - m.vx * len, m.y - m.vy * len)
            grad.addColorStop(0, alpha(color, Math.max(0, m.life)))
            grad.addColorStop(1, alpha(color, 0))
            g.strokeStyle = grad
            g.lineWidth = 2
            g.lineCap = 'round'
            g.beginPath()
            g.moveTo(m.x, m.y)
            g.lineTo(m.x - m.vx * len, m.y - m.vy * len)
            g.stroke()
          }
        }
      },
    }
  }

// ---------------------------------------------------------------- patterns

interface GeoOptions {
  mode: 'hex' | 'triangles' | 'orbits'
  base: string[]
  colors: string[]
}

export const geo =
  ({ mode, base, colors }: GeoOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let shards: { x: number; y: number; s: number; rot: number; spin: number; vy: number; color: string }[] = []

    const hexPath = (x: number, y: number, r: number) => {
      g.beginPath()
      for (let i = 0; i < 6; i++) {
        const a = (TAU / 6) * i + Math.PI / 6
        const px = x + Math.cos(a) * r
        const py = y + Math.sin(a) * r
        if (i === 0) g.moveTo(px, py)
        else g.lineTo(px, py)
      }
      g.closePath()
    }

    return {
      resize(width, height) {
        w = width
        h = height
        shards = Array.from({ length: Math.round(26 * Math.min(1.5, (w * h) / 900000 + 0.4)) }, () => ({
          x: rand(0, w),
          y: rand(0, h),
          s: rand(24, 90),
          rot: rand(0, TAU),
          spin: rand(-0.4, 0.4),
          vy: rand(-18, -4),
          color: colors[Math.floor(Math.random() * colors.length)],
        }))
      },
      draw(dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)

        if (mode === 'hex') {
          const r = 30
          const dx = r * Math.sqrt(3)
          const dy = r * 1.5
          const cx = w * (0.5 + 0.3 * Math.sin(s * 0.25))
          const cy = h * (0.5 + 0.3 * Math.cos(s * 0.2))
          for (let row = -1, y = 0; y < h + r; row++, y += dy) {
            for (let x = (row % 2 ? dx / 2 : 0) - dx; x < w + dx; x += dx) {
              const wave = Math.sin(Math.hypot(x - cx, y - cy) * 0.012 - s * 1.4)
              const lit = (wave + 1) / 2
              hexPath(x, y, r - 2)
              g.fillStyle = alpha(t.fg(colors[(Math.round(x / dx) + row + 40) % colors.length]), lit * lit * 0.35)
              g.fill()
              g.strokeStyle = alpha(t.fg(colors[0]), 0.1 + lit * 0.25)
              g.lineWidth = 1.2
              g.stroke()
            }
          }
          return
        }

        if (mode === 'triangles') {
          for (const p of shards) {
            p.y += p.vy * dt
            p.rot += p.spin * dt
            if (p.y < -p.s) {
              p.y = h + p.s
              p.x = rand(0, w)
            }
            g.save()
            g.translate(p.x, p.y)
            g.rotate(p.rot)
            g.beginPath()
            g.moveTo(0, -p.s * 0.6)
            g.lineTo(p.s * 0.55, p.s * 0.4)
            g.lineTo(-p.s * 0.55, p.s * 0.4)
            g.closePath()
            g.fillStyle = alpha(t.fg(p.color), 0.22)
            g.fill()
            g.strokeStyle = alpha(t.fg(p.color), 0.55)
            g.lineWidth = 1.5
            g.stroke()
            g.restore()
          }
          return
        }

        // Orbits: rings around a glowing centre, with a dot travelling each one.
        const cx = w / 2
        const cy = h / 2
        const unit = Math.min(w, h) / 9
        halo(g, cx, cy, unit * 3, t.fg(colors[0]), 0.4)
        g.fillStyle = t.fg(colors[0])
        disc(g, cx, cy, unit * 0.5)
        g.fill()
        for (let i = 0; i < 7; i++) {
          const rx = unit * (1.4 + i * 0.95)
          const ry = rx * 0.42
          const tilt = -0.35 + i * 0.05
          g.save()
          g.translate(cx, cy)
          g.rotate(tilt)
          g.strokeStyle = alpha(t.fg(colors[i % colors.length]), 0.3)
          g.lineWidth = 1.2
          g.beginPath()
          g.ellipse(0, 0, rx, ry, 0, 0, TAU)
          g.stroke()
          const a = s * (0.7 / (1 + i * 0.35)) + i * 1.3
          g.fillStyle = t.fg(colors[i % colors.length])
          disc(g, Math.cos(a) * rx, Math.sin(a) * ry, 4 + (i % 3) * 1.5)
          g.fill()
          g.restore()
        }
      },
    }
  }

// ---------------------------------------------------------------- eclipse

export const eclipse: SceneFactory = (g, night) => {
  const t = tone(night)
  let w = 0
  let h = 0
  let stars: { x: number; y: number; r: number; ph: number }[] = []
  return {
    resize(width, height) {
      w = width
      h = height
      stars = Array.from({ length: 150 }, () => ({ x: rand(0, w), y: rand(0, h), r: rand(0.4, 1.6), ph: rand(0, TAU) }))
    },
    draw(_dt, now) {
      const s = seconds(now)
      sky(g, w, h, ['#05030f', '#140a2a', '#2a1140'], t)
      const cx = w / 2
      const cy = h * 0.46
      const r = Math.min(w, h) * 0.15
      for (const p of stars) {
        g.fillStyle = alpha(t.fg('#ffffff'), 0.4 + 0.6 * Math.abs(Math.sin(s + p.ph)))
        disc(g, p.x, p.y, p.r)
        g.fill()
      }
      halo(g, cx, cy, r * 4.2, t.fg('#ffd9a0'), 0.45 + 0.1 * Math.sin(s * 0.8))
      // Rays of the corona turning slowly.
      g.save()
      g.translate(cx, cy)
      g.rotate(s * 0.03)
      for (let i = 0; i < 40; i++) {
        const a = (TAU / 40) * i
        const len = r * (1.6 + 1.3 * Math.abs(Math.sin(i * 12.9898 + s * 0.4 * (i % 3 ? 1 : -1))))
        g.fillStyle = alpha(t.fg('#ffe8c0'), 0.2)
        g.beginPath()
        g.moveTo(Math.cos(a - 0.04) * r, Math.sin(a - 0.04) * r)
        g.lineTo(Math.cos(a) * len, Math.sin(a) * len)
        g.lineTo(Math.cos(a + 0.04) * r, Math.sin(a + 0.04) * r)
        g.fill()
      }
      g.restore()
      g.strokeStyle = alpha(t.fg('#fff1d6'), 0.9)
      g.lineWidth = 3
      disc(g, cx, cy, r + 1.5)
      g.stroke()
      g.fillStyle = '#000'
      disc(g, cx, cy, r)
      g.fill()
      // The bright bead where the sun slips out, circling the edge.
      const a = s * 0.12
      halo(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r, r * 0.9, '#ffffff', 0.9)
    },
  }
}
