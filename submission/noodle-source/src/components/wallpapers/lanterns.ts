import { glow, hills, layer, pagoda, rng, type SceneFactory } from './common'

// A festival night: paper sky lanterns rise over a village and a pagoda while fireflies blink.

interface Lantern {
  x: number
  y: number
  s: number
  vy: number
  ph: number
  hue: number
}
interface Firefly {
  x: number
  y: number
  ph: number
  vx: number
  vy: number
}

export const lanterns: SceneFactory = (ctx, night) => {
  let w = 0
  let h = 0
  let bg: HTMLCanvasElement | null = null
  let sky: Lantern[] = []
  let flies: Firefly[] = []
  let stars: { x: number; y: number; ph: number }[] = []

  const spawn = (anywhere: boolean): Lantern => {
    const s = 9 + Math.random() * 20
    return {
      x: Math.random() * w,
      y: anywhere ? Math.random() * h * 0.9 : h * (0.8 + Math.random() * 0.15),
      s,
      // Bigger lanterns are closer, so they rise faster.
      vy: 8 + s * 0.9 + Math.random() * 6,
      ph: Math.random() * 10,
      hue: 24 + Math.random() * 20,
    }
  }

  return {
    resize(width, height, dpr) {
      w = width
      h = height
      const rand = rng(77)
      bg = layer(w, h, dpr, (g) => {
        if (night) {
          glow(g, w * 0.2, h * 0.18, Math.min(w, h) * 0.3, 'rgba(255,232,214,A)', 0.18)
          g.fillStyle = '#fff4de'
          g.beginPath()
          g.arc(w * 0.2, h * 0.18, Math.min(w, h) * 0.045, 0, Math.PI * 2)
          g.fill()
        }
        hills(g, w, h, h * 0.78, h * 0.1, 3, night ? '#1c1d45' : 'rgba(255,196,160,0.5)')
        hills(g, w, h, h * 0.88, h * 0.06, 8, night ? '#12132f' : 'rgba(255,170,140,0.55)')
        pagoda(g, w < 700 ? w * 0.78 : w * 0.82, h * 0.9, Math.min(h * 0.55, 420), night ? '#0b0c22' : 'rgba(120,60,60,0.7)')
        // Village roofs along the front.
        const roof = night ? '#0b0c22' : 'rgba(120,60,60,0.7)'
        let x = -10
        while (x < w) {
          const bw = 40 + rand() * 60
          const bh = h * (0.04 + rand() * 0.04)
          const base = h * 0.95
          g.fillStyle = roof
          g.fillRect(x, base - bh, bw, bh + h * 0.06)
          g.beginPath()
          g.moveTo(x - 8, base - bh + 2)
          g.quadraticCurveTo(x + bw * 0.3, base - bh - 4, x + bw / 2, base - bh - bh * 0.5)
          g.quadraticCurveTo(x + bw * 0.7, base - bh - 4, x + bw + 8, base - bh + 2)
          g.closePath()
          g.fill()
          if (night && rand() < 0.55) {
            g.fillStyle = 'rgba(255,190,90,0.85)'
            g.fillRect(x + bw * 0.3, base - bh * 0.7, bw * 0.16, bh * 0.45)
            if (rand() < 0.5) g.fillRect(x + bw * 0.6, base - bh * 0.7, bw * 0.16, bh * 0.45)
          }
          x += bw + rand() * 12
        }
      })
      stars = night ? Array.from({ length: Math.round((w * h) / 12000) }, () => ({ x: rand() * w, y: rand() * h * 0.55, ph: rand() * 100 })) : []
      sky = Array.from({ length: Math.min(24, Math.round(w / 60)) }, () => spawn(true))
      flies = Array.from({ length: Math.round(w / 45) }, () => ({ x: rand() * w, y: h * (0.6 + rand() * 0.38), ph: rand() * 100, vx: (rand() - 0.5) * 12, vy: (rand() - 0.5) * 8 }))
    },
    draw(dt, t) {
      if (bg) ctx.drawImage(bg, 0, 0, w, h)

      ctx.fillStyle = '#fff4de'
      for (const s of stars) {
        ctx.globalAlpha = 0.25 + 0.5 * Math.abs(Math.sin(t * 0.001 + s.ph))
        ctx.fillRect(s.x, s.y, 1.4, 1.4)
      }
      ctx.globalAlpha = 1

      for (const l of sky) {
        l.y -= l.vy * dt
        const x = l.x + Math.sin(t * 0.0006 + l.ph) * 14
        if (l.y < -l.s * 3) Object.assign(l, spawn(false))
        const flick = 0.85 + Math.sin(t * 0.007 + l.ph * 3) * 0.08 + Math.sin(t * 0.0031 + l.ph) * 0.07
        const s = l.s
        // Halo, then the paper body with a bright core and the lit bottom opening.
        const halo = ctx.createRadialGradient(x, l.y, 0, x, l.y, s * (night ? 4 : 2.4))
        halo.addColorStop(0, `hsla(${l.hue}, 100%, 62%, ${(night ? 0.42 : 0.2) * flick})`)
        halo.addColorStop(1, `hsla(${l.hue}, 100%, 62%, 0)`)
        ctx.fillStyle = halo
        ctx.fillRect(x - s * 4, l.y - s * 4, s * 8, s * 8)
        const body = ctx.createLinearGradient(x, l.y - s, x, l.y + s)
        body.addColorStop(0, `hsl(${l.hue - 6}, 95%, ${night ? 58 : 66}%)`)
        body.addColorStop(1, `hsl(${l.hue + 8}, 100%, ${night ? 72 : 78}%)`)
        ctx.fillStyle = body
        ctx.beginPath()
        ctx.moveTo(x - s * 0.55, l.y - s * 0.8)
        ctx.quadraticCurveTo(x, l.y - s * 1.05, x + s * 0.55, l.y - s * 0.8)
        ctx.lineTo(x + s * 0.72, l.y + s * 0.75)
        ctx.lineTo(x - s * 0.72, l.y + s * 0.75)
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = `hsla(${l.hue - 12}, 80%, 35%, 0.45)`
        ctx.lineWidth = Math.max(0.8, s * 0.05)
        ctx.beginPath()
        for (const k of [-0.28, 0, 0.28]) {
          ctx.moveTo(x + k * s, l.y - s * 0.9)
          ctx.lineTo(x + k * s * 1.25, l.y + s * 0.75)
        }
        ctx.stroke()
        ctx.fillStyle = `rgba(255,240,190,${0.7 * flick})`
        ctx.beginPath()
        ctx.ellipse(x, l.y + s * 0.75, s * 0.6, s * 0.14, 0, 0, Math.PI * 2)
        ctx.fill()
      }

      if (night) {
        for (const f of flies) {
          f.x += (f.vx + Math.sin(t * 0.0009 + f.ph) * 8) * dt
          f.y += (f.vy + Math.cos(t * 0.0011 + f.ph) * 8) * dt
          if (f.x < -10) f.x = w + 10
          if (f.x > w + 10) f.x = -10
          if (f.y < h * 0.55) f.y = h * 0.98
          if (f.y > h) f.y = h * 0.6
          const a = Math.max(0, Math.sin(t * 0.002 + f.ph))
          if (a < 0.05) continue
          const r = ctx.createRadialGradient(f.x, f.y, 0, f.x, f.y, 9)
          r.addColorStop(0, `rgba(210,255,140,${a * 0.9})`)
          r.addColorStop(1, 'rgba(210,255,140,0)')
          ctx.fillStyle = r
          ctx.fillRect(f.x - 9, f.y - 9, 18, 18)
        }
      }
    },
  }
}
