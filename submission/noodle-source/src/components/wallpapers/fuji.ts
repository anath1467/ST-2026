import { fuji as drawFuji, glow, hills, layer, rng, type SceneFactory } from './common'

// Mount Fuji under a big moon (or the rising sun by day), a red torii gate, drifting mist,
// twinkling stars, an occasional shooting star and cranes crossing the sky.

function torii(g: CanvasRenderingContext2D, x: number, baseY: number, s: number, color: string, dark: string) {
  const pw = s * 0.09
  const half = s * 0.34
  const top = baseY - s
  g.fillStyle = color
  g.fillRect(x - half - pw / 2, top + s * 0.06, pw, s * 0.94)
  g.fillRect(x + half - pw / 2, top + s * 0.06, pw, s * 0.94)
  g.fillRect(x - half - pw * 1.4, top + s * 0.3, (half + pw * 1.4) * 2, pw * 0.7)
  g.beginPath()
  g.moveTo(x - s * 0.6, top + s * 0.03)
  g.quadraticCurveTo(x, top - s * 0.1, x + s * 0.6, top + s * 0.03)
  g.lineTo(x + s * 0.5, top + s * 0.11)
  g.quadraticCurveTo(x, top + s * 0.01, x - s * 0.5, top + s * 0.11)
  g.closePath()
  g.fill()
  g.fillStyle = dark
  g.fillRect(x - pw * 0.6, top + s * 0.14, pw * 1.2, s * 0.16)
  g.fillRect(x - half - pw * 0.7, top + s * 0.02, half * 2 + pw * 1.4, s * 0.03)
}

interface Star {
  x: number
  y: number
  r: number
  ph: number
}
interface Mist {
  x: number
  y: number
  w: number
  h: number
  v: number
  a: number
}
interface Crane {
  x: number
  y: number
  v: number
  ph: number
  s: number
}

export const fujiScene: SceneFactory = (ctx, night) => {
  let w = 0
  let h = 0
  let bg: HTMLCanvasElement | null = null
  let stars: Star[] = []
  let mists: Mist[] = []
  let cranes: Crane[] = []
  let shooting: { x: number; y: number; age: number } | null = null
  let nextShot = 4

  return {
    resize(width, height, dpr) {
      w = width
      h = height
      const rand = rng(33)
      const sun = { x: w * 0.3, y: h * 0.27, r: Math.min(w, h) * 0.075 }
      bg = layer(w, h, dpr, (g) => {
        if (night) {
          glow(g, w * 0.3, h * 0.27, Math.min(w, h) * 0.4, 'rgba(255,230,210,A)', 0.2)
          g.fillStyle = '#fff4de'
          g.beginPath()
          g.arc(sun.x, sun.y, sun.r * 0.8, 0, Math.PI * 2)
          g.fill()
          g.fillStyle = 'rgba(200,190,220,0.4)'
          for (const [dx, dy, r] of [[-0.2, -0.15, 0.16], [0.25, 0.1, 0.12], [-0.05, 0.3, 0.09]]) {
            g.beginPath()
            g.arc(sun.x + dx * sun.r * 2, sun.y + dy * sun.r * 2, sun.r * r * 2.2, 0, Math.PI * 2)
            g.fill()
          }
        } else {
          g.fillStyle = 'rgba(226,69,43,0.85)'
          g.beginPath()
          g.arc(sun.x, sun.y, sun.r * 1.2, 0, Math.PI * 2)
          g.fill()
        }
        drawFuji(g, w * 0.62, h * 0.8, Math.min(w * 1.15, h * 1.9), h * 0.55, night ? 'rgba(40,46,108,0.9)' : 'rgba(120,170,215,0.7)', night ? 'rgba(255,240,240,0.8)' : 'rgba(255,255,255,0.95)')
        hills(g, w, h, h * 0.84, h * 0.07, 41, night ? '#191b42' : 'rgba(143,201,176,0.6)')
        // A few pines on the far ridge.
        g.fillStyle = night ? '#101230' : 'rgba(70,140,110,0.65)'
        for (let i = 0; i < Math.round(w / 90); i++) {
          const px = rand() * w
          const ph = h * (0.05 + rand() * 0.05)
          g.beginPath()
          g.moveTo(px, h * 0.9 - ph)
          g.lineTo(px + ph * 0.28, h * 0.9)
          g.lineTo(px - ph * 0.28, h * 0.9)
          g.fill()
        }
        hills(g, w, h, h * 0.94, h * 0.05, 47, night ? '#0e1029' : 'rgba(90,168,132,0.7)')
        torii(g, w < 700 ? w * 0.3 : w * 0.18, h * 0.97, Math.min(h * 0.36, 300), night ? '#c2301f' : '#e2452b', night ? '#1b0d1e' : '#7c2418')
      })
      stars = night ? Array.from({ length: Math.round((w * h) / 9000) }, () => ({ x: rand() * w, y: rand() * h * 0.6, r: 0.5 + rand() * 1.3, ph: rand() * 100 })) : []
      mists = Array.from({ length: 4 }, (_, i) => ({ x: rand() * w, y: h * (0.5 + i * 0.1), w: w * (0.5 + rand() * 0.4), h: h * 0.05, v: 6 + rand() * 10, a: 0.07 + rand() * 0.07 }))
      cranes = Array.from({ length: 4 }, () => ({ x: rand() * w, y: h * (0.08 + rand() * 0.2), v: 16 + rand() * 12, ph: rand() * 6, s: 8 + rand() * 6 }))
    },
    draw(dt, t) {
      if (bg) ctx.drawImage(bg, 0, 0, w, h)

      for (const s of stars) {
        ctx.globalAlpha = 0.35 + 0.55 * Math.abs(Math.sin(t * 0.0012 + s.ph))
        ctx.fillStyle = '#fff4de'
        ctx.fillRect(s.x, s.y, s.r, s.r)
      }
      ctx.globalAlpha = 1

      if (night) {
        nextShot -= dt
        if (nextShot <= 0 && !shooting) {
          shooting = { x: w * (0.4 + Math.random() * 0.5), y: h * Math.random() * 0.25, age: 0 }
          nextShot = 6 + Math.random() * 8
        }
        if (shooting) {
          shooting.age += dt
          const k = shooting.age / 0.9
          const x = shooting.x - k * w * 0.25
          const y = shooting.y + k * h * 0.18
          const grad = ctx.createLinearGradient(x, y, x + 90, y - 65)
          grad.addColorStop(0, `rgba(255,244,222,${1 - k})`)
          grad.addColorStop(1, 'rgba(255,244,222,0)')
          ctx.strokeStyle = grad
          ctx.lineWidth = 2
          ctx.lineCap = 'round'
          ctx.beginPath()
          ctx.moveTo(x, y)
          ctx.lineTo(x + 90, y - 65)
          ctx.stroke()
          if (k >= 1) shooting = null
        }
      }

      for (const c of cranes) {
        c.x += c.v * dt
        if (c.x > w + 30) c.x = -30
        const flap = Math.sin(t * 0.006 + c.ph)
        const y = c.y + Math.sin(t * 0.0006 + c.ph) * 6
        ctx.strokeStyle = night ? 'rgba(255,244,222,0.75)' : 'rgba(26,58,92,0.6)'
        ctx.lineWidth = 2
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(c.x - c.s, y - flap * c.s * 0.6)
        ctx.quadraticCurveTo(c.x - c.s * 0.4, y - c.s * 0.1 - flap * c.s * 0.2, c.x, y)
        ctx.quadraticCurveTo(c.x + c.s * 0.4, y - c.s * 0.1 - flap * c.s * 0.2, c.x + c.s, y - flap * c.s * 0.6)
        ctx.stroke()
      }

      for (const m of mists) {
        m.x += m.v * dt
        if (m.x - m.w > w) m.x = -m.w
        const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.w)
        grad.addColorStop(0, `rgba(${night ? '190,180,235' : '255,255,255'},${m.a})`)
        grad.addColorStop(1, 'rgba(255,255,255,0)')
        ctx.save()
        ctx.translate(0, m.y)
        ctx.scale(1, m.h / m.w)
        ctx.translate(0, -m.y)
        ctx.fillStyle = grad
        ctx.fillRect(m.x - m.w, m.y - m.w, m.w * 2, m.w * 2)
        ctx.restore()
      }
    },
  }
}
