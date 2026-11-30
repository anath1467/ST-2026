import type { SceneFactory } from './common'
import { alpha, disc, halo, rand, seconds, sky, tone, TAU } from './kit'

// Aurora, falling code, the retro grid, and storms.

// ---------------------------------------------------------------- aurora

interface AuroraOptions {
  base: string[]
  bands: string[]
}

export const aurora =
  ({ base, bands }: AuroraOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let dots: { x: number; y: number; r: number; ph: number }[] = []
    return {
      resize(width, height) {
        w = width
        h = height
        dots = Array.from({ length: 130 }, () => ({ x: rand(0, w), y: rand(0, h * 0.7), r: rand(0.4, 1.5), ph: rand(0, TAU) }))
      },
      draw(_dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)
        for (const p of dots) {
          g.fillStyle = alpha(t.fg('#ffffff'), 0.3 + 0.7 * Math.abs(Math.sin(s * 0.7 + p.ph)))
          disc(g, p.x, p.y, p.r)
          g.fill()
        }
        g.save()
        if (night) g.globalCompositeOperation = 'lighter'
        bands.forEach((color, i) => {
          const baseY = h * (0.22 + i * 0.09)
          const span = h * 0.34
          const c = t.fg(color)
          const speed = 0.22 + i * 0.07
          const top = (x: number) => baseY + Math.sin(x * 0.0042 + s * speed + i * 2) * h * 0.07 + Math.sin(x * 0.011 - s * speed * 1.7 + i) * h * 0.025
          const bottom = (x: number) => top(x) + span * (0.7 + 0.3 * Math.sin(x * 0.006 + s * 0.3 + i))
          // Each strip fades in from the top and glows at its lower edge, and the strips take turns to brighten, which reads as rays.
          for (let x = 0; x <= w; x += 6) {
            const y0 = top(x)
            const y1 = bottom(x)
            const ray = Math.min(1, Math.max(0.15, 0.55 + 0.45 * Math.sin(x * 0.045 + s * 0.6 + i * 1.9) * Math.sin(x * 0.013 - s * 0.3 + i)))
            const grad = g.createLinearGradient(0, y0, 0, y1)
            grad.addColorStop(0, alpha(c, 0))
            grad.addColorStop(0.55, alpha(c, (night ? 0.28 : 0.2) * ray))
            grad.addColorStop(0.9, alpha(c, (night ? 0.75 : 0.5) * ray))
            grad.addColorStop(1, alpha(c, 0))
            g.fillStyle = grad
            g.fillRect(x, y0, 6.5, y1 - y0)
          }
        })
        g.restore()
      },
    }
  }

// ---------------------------------------------------------------- falling code

interface CodeOptions {
  chars: string
  base: string[]
  head: string
  trail: string
  size?: number
  speed?: number
  /** Adds torn horizontal bars and colour-split heads. */
  glitch?: { a: string; b: string }
}

export const code =
  ({ chars, base, head, trail, size = 16, speed = 1, glitch }: CodeOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let cols: { y: number; v: number; len: number }[] = []
    let bars: { y: number; h: number; life: number }[] = []
    let nextBar = 0
    // Mixes the column, row and time into a number that looks random, so no two columns match.
    const pick = (col: number, row: number, tick: number) => {
      let n = Math.imul(col + 1, 374761393) ^ Math.imul(row + 1, 668265263) ^ Math.imul(tick + 1, 2147483647)
      n = Math.imul(n ^ (n >>> 13), 1274126177)
      return chars[((n ^ (n >>> 16)) >>> 0) % chars.length]
    }

    return {
      resize(width, height) {
        w = width
        h = height
        cols = Array.from({ length: Math.ceil(w / size) }, () => ({ y: rand(-10, h / size), v: rand(5, 14) * speed, len: Math.round(rand(8, 22)) }))
      },
      draw(dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)
        g.font = `${size}px ui-monospace, Menlo, Consolas, monospace`
        g.textBaseline = 'top'
        const tick = Math.floor(s * 3)
        cols.forEach((c, i) => {
          const headRow = Math.floor(c.y)
          for (let k = 0; k < c.len; k++) {
            const row = headRow - k
            if (row < 0 || row * size > h) continue
            const fade = Math.pow(1 - k / c.len, 1.6)
            if (k === 0) {
              if (glitch) {
                g.fillStyle = alpha(t.fg(glitch.a), 0.9)
                g.fillText(pick(i, row, tick), i * size - 2, row * size)
                g.fillStyle = alpha(t.fg(glitch.b), 0.9)
                g.fillText(pick(i, row, tick), i * size + 2, row * size)
              }
              g.fillStyle = t.fg(head)
            } else {
              g.fillStyle = alpha(t.fg(trail), fade * 0.9)
            }
            g.fillText(pick(i, row, tick), i * size, row * size)
          }
          c.y += c.v * dt
          if ((headRow - c.len) * size > h) {
            c.y = rand(-14, -1)
            c.v = rand(5, 14) * speed
            c.len = Math.round(rand(8, 22))
          }
        })
        if (glitch) {
          nextBar -= dt
          if (nextBar <= 0) {
            nextBar = rand(0.15, 0.8)
            bars.push({ y: rand(0, h), h: rand(4, 28), life: 0.14 })
          }
          bars = bars.filter((b) => (b.life -= dt) > 0)
          for (const b of bars) {
            g.fillStyle = alpha(t.fg(Math.random() < 0.5 ? glitch.a : glitch.b), 0.16)
            g.fillRect(0, b.y, w, b.h)
          }
        }
      },
    }
  }

// ---------------------------------------------------------------- retro grid

interface GridOptions {
  sky: string[]
  floor: string[]
  grid: string
  sun?: { top: string; bottom: string }
  ridge?: string
  stars?: boolean
}

export const retroGrid =
  ({ sky: stops, floor, grid, sun, ridge, stars: hasStars }: GridOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let dots: { x: number; y: number; r: number; ph: number }[] = []
    return {
      resize(width, height) {
        w = width
        h = height
        dots = Array.from({ length: 90 }, () => ({ x: rand(0, w), y: rand(0, h * 0.5), r: rand(0.4, 1.4), ph: rand(0, TAU) }))
      },
      draw(_dt, now) {
        const s = seconds(now)
        const horizon = h * 0.56
        sky(g, w, h, stops, t)
        if (hasStars) {
          for (const p of dots) {
            g.fillStyle = alpha(t.fg('#ffffff'), 0.3 + 0.7 * Math.abs(Math.sin(s + p.ph)))
            disc(g, p.x, p.y, p.r)
            g.fill()
          }
        }
        const cx = w / 2
        if (sun) {
          const r = Math.min(w, h) * 0.22
          const grad = g.createLinearGradient(0, horizon - r * 2, 0, horizon)
          grad.addColorStop(0, t.fg(sun.top))
          grad.addColorStop(1, t.fg(sun.bottom))
          halo(g, cx, horizon - r, r * 2.2, t.fg(sun.bottom), 0.5)
          g.fillStyle = grad
          disc(g, cx, horizon - r, r)
          g.fill()
          // Slats cut across the lower half of the sun.
          const cut = g.createLinearGradient(0, 0, 0, h)
          stops.forEach((c, i) => cut.addColorStop(stops.length === 1 ? 0 : i / (stops.length - 1), t.bg(c)))
          g.fillStyle = cut
          for (let i = 0; i < 6; i++) g.fillRect(cx - r, horizon - r * 0.9 + i * r * 0.17 + ((s * 4) % 1) * 0, r * 2, 1.5 + i * 1.6)
        }
        if (ridge) {
          g.fillStyle = t.fg(ridge)
          g.beginPath()
          g.moveTo(0, horizon)
          for (let x = 0; x <= w; x += w / 14) g.lineTo(x, horizon - 14 - Math.abs(Math.sin(x * 0.011 + 1.3)) * Math.min(90, h * 0.1))
          g.lineTo(w, horizon)
          g.closePath()
          g.fill()
        }
        const fg = g.createLinearGradient(0, horizon, 0, h)
        floor.forEach((c, i) => fg.addColorStop(floor.length === 1 ? 0 : i / (floor.length - 1), t.bg(c)))
        g.fillStyle = fg
        g.fillRect(0, horizon, w, h - horizon)

        const line = t.fg(grid)
        // Lines rushing toward the viewer, closer together near the horizon.
        const lines = 16
        const scroll = (s * 0.3) % 1
        for (let i = 0; i < lines; i++) {
          const f = Math.pow((i + scroll) / lines, 2.3)
          const y = horizon + (h - horizon) * f
          g.strokeStyle = alpha(line, 0.2 + f * 0.7)
          g.lineWidth = 1 + f * 2
          g.beginPath()
          g.moveTo(0, y)
          g.lineTo(w, y)
          g.stroke()
        }
        for (let k = -16; k <= 16; k++) {
          g.strokeStyle = alpha(line, 0.55)
          g.lineWidth = 1.4
          g.beginPath()
          g.moveTo(cx + k * 12, horizon)
          g.lineTo(cx + k * w * 0.12, h)
          g.stroke()
        }
      },
    }
  }

// ---------------------------------------------------------------- storms

interface StormOptions {
  base: string[]
  cloud: string
  rain: string
  drops: number
  lightning?: boolean
  /** Rings on the ground where the rain lands. */
  ripples?: boolean
}

export const storm =
  ({ base, cloud, rain, drops, lightning, ripples }: StormOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let streaks: { x: number; y: number; len: number; v: number }[] = []
    let rings: { x: number; y: number; life: number }[] = []
    let bolt: { x: number; y: number }[][] = []
    let flash = 0
    let nextBolt = 2

    const makeBolt = () => {
      const path: { x: number; y: number }[] = []
      let x = rand(w * 0.15, w * 0.85)
      let y = 0
      while (y < h * rand(0.55, 0.8)) {
        path.push({ x, y })
        x += rand(-34, 34)
        y += rand(18, 44)
      }
      bolt = [path]
      const from = path[Math.floor(path.length / 2)]
      if (from) {
        const branch = [from]
        let bx = from.x
        let by = from.y
        for (let i = 0; i < 5; i++) {
          bx += rand(10, 44) * (Math.random() < 0.5 ? -1 : 1)
          by += rand(14, 34)
          branch.push({ x: bx, y: by })
        }
        bolt.push(branch)
      }
    }

    return {
      resize(width, height) {
        w = width
        h = height
        streaks = Array.from({ length: Math.round(drops * Math.min(1.5, (w * h) / 900000 + 0.4)) }, () => ({ x: rand(-100, w), y: rand(0, h), len: rand(12, 30), v: rand(700, 1100) }))
      },
      draw(dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)
        // Heavy cloud drifting overhead.
        for (let i = 0; i < 5; i++) {
          const x = ((s * (8 + i * 3) + i * w * 0.3) % (w * 1.4)) - w * 0.2
          halo(g, x, h * (0.04 + (i % 2) * 0.1), Math.max(w, h) * 0.42, t.fg(cloud), 0.95)
        }
        if (lightning) {
          nextBolt -= dt
          if (nextBolt <= 0) {
            nextBolt = rand(2.5, 7)
            flash = 1
            makeBolt()
          }
        }
        g.strokeStyle = alpha(t.fg(rain), 0.55)
        g.lineWidth = 1.2
        g.lineCap = 'round'
        for (const d of streaks) {
          d.y += d.v * dt
          d.x -= d.v * dt * 0.18
          if (d.y > h) {
            d.y = -d.len
            d.x = rand(0, w + 100)
            if (ripples && Math.random() < 0.12) rings.push({ x: rand(0, w), y: rand(h * 0.82, h * 0.98), life: 1 })
          }
          g.beginPath()
          g.moveTo(d.x, d.y)
          g.lineTo(d.x + d.len * 0.18, d.y - d.len)
          g.stroke()
        }
        if (ripples) {
          rings = rings.filter((r) => (r.life -= dt * 1.2) > 0)
          for (const r of rings) {
            g.strokeStyle = alpha(t.fg(rain), r.life * 0.6)
            g.lineWidth = 1.2
            g.beginPath()
            g.ellipse(r.x, r.y, (1 - r.life) * 30 + 2, (1 - r.life) * 9 + 1, 0, 0, TAU)
            g.stroke()
          }
        }
        if (flash > 0) {
          g.fillStyle = `rgba(210,225,255,${flash * 0.32})`
          g.fillRect(0, 0, w, h)
          g.strokeStyle = `rgba(245,250,255,${Math.min(1, flash * 1.4)})`
          g.lineWidth = 3
          g.lineJoin = 'round'
          for (const path of bolt) {
            g.beginPath()
            path.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
            g.stroke()
          }
          flash = Math.max(0, flash - dt * 2.4)
        }
      },
    }
  }
