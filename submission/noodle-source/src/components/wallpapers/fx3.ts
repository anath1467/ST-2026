import { layer, rng, type SceneFactory } from './common'
import { alpha, disc, halo, rand, seconds, sky, tone, TAU } from './kit'

// Water, mountains, and things that glow in the dark.

// ---------------------------------------------------------------- waves

interface WaveOptions {
  base: string[]
  /** Back to front. */
  layers: string[]
  /** A sun or moon sitting on the horizon. */
  orb?: { color: string; size: number }
  /** Lights the crest of each wave, for lava. */
  glow?: string
}

export const waves =
  ({ base, layers, orb, glow }: WaveOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    return {
      resize(width, height) {
        w = width
        h = height
      },
      draw(_dt, now) {
        const s = seconds(now)
        sky(g, w, h, base, t)
        const horizon = h * 0.5
        if (orb) {
          halo(g, w * 0.5, horizon, h * orb.size * 5, t.fg(orb.color), 0.45)
          g.fillStyle = t.fg(orb.color)
          disc(g, w * 0.5, horizon - h * orb.size * 0.4, h * orb.size)
          g.fill()
        }
        layers.forEach((color, i) => {
          const y0 = horizon + (i + 0.4) * ((h - horizon) / (layers.length + 0.4)) * 0.85
          const amp = 8 + i * 7
          const len = 260 - i * 28
          const speed = (0.35 + i * 0.12) * (i % 2 ? -1 : 1)
          g.beginPath()
          g.moveTo(0, h)
          for (let x = 0; x <= w + 8; x += 8) {
            g.lineTo(x, y0 + Math.sin((x / len) * TAU + s * speed + i) * amp + Math.sin((x / (len * 0.43)) * TAU - s * speed * 1.7) * amp * 0.35)
          }
          g.lineTo(w + 8, h)
          g.closePath()
          g.fillStyle = t.fg(color)
          g.fill()
          if (glow) {
            g.strokeStyle = alpha(t.fg(glow), 0.85)
            g.lineWidth = 2.5
            g.stroke()
          }
        })
      },
    }
  }

// ---------------------------------------------------------------- mountains

interface MountainOptions {
  sky: string[]
  /** Back to front. */
  ridges: string[]
  orb?: string
  stars?: boolean
  mist: string
  /** Outlines the far peaks in this colour, for snow. */
  snow?: string
}

export const mountains =
  ({ sky: stops, ridges, orb, stars: hasStars, mist, snow }: MountainOptions): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let still: HTMLCanvasElement | null = null
    let dots: { x: number; y: number; r: number; ph: number }[] = []
    let bands: { y: number; x: number; len: number; v: number }[] = []

    /** A jagged skyline made from three layers of smooth random noise. */
    const ridgePath = (c: CanvasRenderingContext2D, baseY: number, amp: number, seed: number) => {
      const r = rng(seed)
      const knots = (step: number) => Array.from({ length: Math.ceil(w / step) + 3 }, () => r())
      const ks = [knots(220), knots(90), knots(36)]
      const steps = [220, 90, 36]
      const wts = [0.55, 0.3, 0.15]
      const at = (x: number) => {
        let v = 0
        ks.forEach((k, n) => {
          const f = x / steps[n]
          const i = Math.floor(f)
          const u = f - i
          const smooth = u * u * (3 - 2 * u)
          v += (k[i] * (1 - smooth) + k[i + 1] * smooth) * wts[n]
        })
        return baseY - amp * v
      }
      c.beginPath()
      c.moveTo(0, h)
      for (let x = 0; x <= w + 6; x += 6) c.lineTo(x, at(x))
      c.lineTo(w + 6, h)
      c.closePath()
      return at
    }

    return {
      resize(width, height, dpr) {
        w = width
        h = height
        dots = Array.from({ length: 120 }, () => ({ x: rand(0, w), y: rand(0, h * 0.55), r: rand(0.4, 1.5), ph: rand(0, TAU) }))
        bands = Array.from({ length: 4 }, (_, i) => ({ y: h * (0.5 + i * 0.1), x: rand(0, w), len: rand(w * 0.5, w * 0.9), v: rand(6, 16) }))
        still = layer(w, h, dpr, (c) => {
          ridges.forEach((color, i) => {
            ridgePath(c, h * (0.52 + i * 0.12), h * (0.34 - i * 0.05), 11 + i * 7)
            c.fillStyle = t.fg(color)
            c.fill()
            if (snow && i === 0) {
              c.strokeStyle = alpha(t.fg(snow), 0.8)
              c.lineWidth = 3
              c.stroke()
            }
          })
        })
      },
      draw(dt, now) {
        const s = seconds(now)
        sky(g, w, h, stops, t)
        if (hasStars) {
          for (const p of dots) {
            g.fillStyle = alpha(t.fg('#ffffff'), 0.35 + 0.65 * Math.abs(Math.sin(s * 0.8 + p.ph)))
            disc(g, p.x, p.y, p.r)
            g.fill()
          }
        }
        if (orb) {
          halo(g, w * 0.7, h * 0.34, h * 0.4, t.fg(orb), 0.55)
          g.fillStyle = t.fg(orb)
          disc(g, w * 0.7, h * 0.34, h * 0.06)
          g.fill()
        }
        if (still) g.drawImage(still, 0, 0, w, h)
        // Mist rolling across the valleys.
        for (const b of bands) {
          b.x += b.v * dt
          if (b.x > w) b.x = -b.len
          // A long soft ellipse: a round glow stretched sideways, so there is no hard edge.
          g.save()
          g.translate(b.x + b.len / 2, b.y)
          g.scale(b.len / 120, 0.3)
          halo(g, 0, 0, 60, t.fg(mist), 0.4)
          g.restore()
        }
      },
    }
  }

// ---------------------------------------------------------------- things that glow

type GlowMode = 'fireflies' | 'jellyfish' | 'plankton'

const GLOW_SKY: Record<GlowMode, string[]> = {
  fireflies: ['#08150f', '#0f2a1d', '#17402a'],
  jellyfish: ['#02122b', '#06285a', '#0a3d78'],
  plankton: ['#010a14', '#021a2b', '#032a3c'],
}

export const glowing =
  (mode: GlowMode): SceneFactory =>
  (g, night) => {
    const t = tone(night)
    let w = 0
    let h = 0
    let trees: HTMLCanvasElement | null = null
    let flies: { x: number; y: number; ph: number; a: number; b: number; r: number }[] = []
    let jellies: { x: number; y: number; r: number; ph: number; vy: number; color: string }[] = []

    return {
      resize(width, height, dpr) {
        w = width
        h = height
        const area = Math.min(1.5, (w * h) / 900000 + 0.35)
        if (mode === 'fireflies') {
          flies = Array.from({ length: Math.round(46 * area) }, () => ({ x: rand(0, w), y: rand(h * 0.3, h), ph: rand(0, TAU), a: rand(0.1, 0.4), b: rand(0.1, 0.35), r: rand(1.6, 3) }))
          trees = layer(w, h, dpr, (c) => {
            const r = rng(5)
            for (let depth = 0; depth < 2; depth++) {
              c.fillStyle = depth ? '#04100a' : '#0a2217'
              for (let x = -20; x < w + 40; x += depth ? 46 : 70) {
                const th = (depth ? 0.28 : 0.4) * h * (0.7 + r() * 0.6)
                const base = h + 6
                for (let tier = 0; tier < 4; tier++) {
                  const ty = base - th * (tier / 4)
                  const tw = 34 * (1 - tier / 5) * (depth ? 1 : 1.3)
                  c.beginPath()
                  c.moveTo(x - tw, ty)
                  c.lineTo(x, ty - th * 0.34)
                  c.lineTo(x + tw, ty)
                  c.closePath()
                  c.fill()
                }
              }
            }
          })
        } else if (mode === 'jellyfish') {
          const colors = ['#ff7ac8', '#6fe3ff', '#b58cff', '#7affc9']
          jellies = Array.from({ length: Math.round(8 * area) }, (_, i) => ({ x: rand(0, w), y: rand(0, h), r: rand(26, 60), ph: rand(0, TAU), vy: rand(6, 16), color: colors[i % colors.length] }))
          flies = Array.from({ length: 70 }, () => ({ x: rand(0, w), y: rand(0, h), ph: rand(0, TAU), a: 0, b: rand(3, 9), r: rand(0.6, 1.6) }))
        } else {
          flies = Array.from({ length: Math.round(170 * area) }, () => ({ x: rand(0, w), y: rand(0, h), ph: rand(0, TAU), a: rand(0.2, 1), b: rand(6, 22), r: rand(1, 2.6) }))
        }
      },
      draw(dt, now) {
        const s = seconds(now)
        sky(g, w, h, GLOW_SKY[mode], t)

        if (mode === 'fireflies') {
          if (trees) g.drawImage(trees, 0, 0, w, h)
          for (const f of flies) {
            const x = f.x + Math.sin(s * f.a + f.ph) * 60
            const y = f.y + Math.cos(s * f.b + f.ph * 2) * 34
            const blink = Math.pow(Math.max(0, Math.sin(s * 1.3 + f.ph * 3)), 4)
            halo(g, x, y, 22 * f.r, t.fg('#d6ff6a'), 0.75 * blink)
            g.fillStyle = alpha(t.fg('#f4ffb0'), 0.3 + 0.7 * blink)
            disc(g, x, y, f.r)
            g.fill()
          }
          return
        }

        if (mode === 'jellyfish') {
          for (const f of flies) {
            f.y -= f.b * dt
            if (f.y < -4) f.y = h + 4
            g.fillStyle = alpha(t.fg('#bfe9ff'), 0.4)
            disc(g, f.x + Math.sin(s * 0.4 + f.ph) * 6, f.y, f.r)
            g.fill()
          }
          for (const j of jellies) {
            j.y -= j.vy * dt
            if (j.y < -j.r * 4) {
              j.y = h + j.r * 3
              j.x = rand(0, w)
            }
            const pulse = Math.sin(s * 1.6 + j.ph)
            const rx = j.r * (1 + 0.1 * pulse)
            const ry = j.r * (0.8 - 0.14 * pulse)
            const x = j.x + Math.sin(s * 0.35 + j.ph) * 24
            halo(g, x, j.y, j.r * 2.6, t.fg(j.color), 0.35)
            g.strokeStyle = alpha(t.fg(j.color), 0.7)
            g.lineWidth = 2
            g.lineCap = 'round'
            for (let k = -3; k <= 3; k++) {
              g.beginPath()
              const sx = x + (k / 3.4) * rx
              g.moveTo(sx, j.y)
              for (let n = 1; n <= 8; n++) {
                g.lineTo(sx + Math.sin(s * 1.5 + n * 0.9 + k + j.ph) * (4 + n * 1.6), j.y + n * j.r * 0.36)
              }
              g.stroke()
            }
            g.beginPath()
            g.ellipse(x, j.y, rx, ry, 0, Math.PI, TAU)
            g.closePath()
            g.fillStyle = alpha(t.fg(j.color), 0.45)
            g.fill()
            g.strokeStyle = alpha(t.fg(j.color), 0.9)
            g.stroke()
          }
          return
        }

        // Plankton: specks drifting on a slow current, flashing when disturbed.
        for (const p of flies) {
          const ang = Math.sin(p.x * 0.004 + s * 0.2) + Math.cos(p.y * 0.005 - s * 0.15)
          p.x += Math.cos(ang) * p.b * dt
          p.y += Math.sin(ang) * p.b * dt
          if (p.x < -10) p.x = w + 10
          if (p.x > w + 10) p.x = -10
          if (p.y < -10) p.y = h + 10
          if (p.y > h + 10) p.y = -10
          const flash = Math.pow(Math.max(0, Math.sin(s * (0.5 + p.a) + p.ph * 4)), 8)
          halo(g, p.x, p.y, 16 * p.r, t.fg('#3dffd0'), 0.7 * flash)
          g.fillStyle = alpha(t.fg('#7dffe6'), 0.25 + 0.75 * flash)
          disc(g, p.x, p.y, p.r)
          g.fill()
        }
      },
    }
  }
