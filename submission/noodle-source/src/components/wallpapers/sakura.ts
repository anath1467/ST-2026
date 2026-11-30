import { fuji, glow, hills, layer, petalPath, pick, rng, type SceneFactory } from './common'

// Cherry trees in bloom on a hillside, Fuji behind them, petals drifting down on the wind.

interface Petal {
  x: number
  y: number
  s: number
  rot: number
  vr: number
  vy: number
  ph: number
  amp: number
  color: string
}

export const sakura: SceneFactory = (ctx, night) => {
  const pinks = night ? ['#ffb7d5', '#ff8fbf', '#ffd6e8', '#ff7eb6', '#ffc9de'] : ['#ffb3d1', '#ff8fbf', '#ffd0e4', '#f27aae', '#ffc2da']
  const trunk = night ? '#3d2444' : '#6b4a3a'
  let w = 0
  let h = 0
  let bg: HTMLCanvasElement | null = null
  let petals: Petal[] = []

  const spawn = (anywhere: boolean): Petal => ({
    // Most petals start near the trees, so the wind seems to shake them loose.
    x: (Math.random() < 0.6 ? Math.random() * w * 0.5 : Math.random() * w) - 20,
    y: anywhere ? Math.random() * h : -20 - Math.random() * 60,
    s: 4 + Math.random() * 6,
    rot: Math.random() * Math.PI * 2,
    vr: (Math.random() - 0.5) * 3,
    vy: 26 + Math.random() * 44,
    ph: Math.random() * Math.PI * 2,
    amp: 20 + Math.random() * 40,
    color: pick(Math.random, pinks),
  })

  function paintTree(g: CanvasRenderingContext2D, rand: () => number, x: number, y: number, len: number, lean: number, depth: number, width: number) {
    const blossoms: [number, number][] = []
    const grow = (px: number, py: number, angle: number, l: number, wd: number, d: number) => {
      const x2 = px + Math.cos(angle) * l
      const y2 = py + Math.sin(angle) * l
      g.lineCap = 'round'
      g.strokeStyle = trunk
      g.lineWidth = Math.max(1, wd)
      g.beginPath()
      g.moveTo(px, py)
      g.lineTo(x2, y2)
      g.stroke()
      if (d <= 3) blossoms.push([x2, y2])
      if (d === 0) return
      const n = d > 3 ? 2 : 2 + (rand() < 0.45 ? 1 : 0)
      for (let i = 0; i < n; i++) {
        const spread = (i / (n - 1) - 0.5) * 1.15 + (rand() - 0.5) * 0.45
        grow(x2, y2, angle + spread, l * (0.7 + rand() * 0.14), wd * 0.68, d - 1)
      }
    }
    grow(x, y, -Math.PI / 2 + lean, len, width, depth)
    for (const [bx, by] of blossoms) {
      const count = 5 + Math.floor(rand() * 4)
      for (let i = 0; i < count; i++) {
        g.globalAlpha = 0.4 + rand() * 0.35
        g.fillStyle = pick(rand, pinks)
        g.beginPath()
        g.arc(bx + (rand() - 0.5) * 30, by + (rand() - 0.5) * 26, 3 + rand() * 5.5, 0, Math.PI * 2)
        g.fill()
      }
    }
    g.globalAlpha = 1
  }

  return {
    resize(width, height, dpr) {
      w = width
      h = height
      const small = w < 700
      bg = layer(w, h, dpr, (g) => {
        const rand = rng(21)
        if (night) {
          glow(g, w * 0.78, h * 0.2, Math.min(w, h) * 0.32, 'rgba(255,232,214,A)', 0.22)
          g.fillStyle = '#fff4de'
          g.beginPath()
          g.arc(w * 0.78, h * 0.2, Math.min(w, h) * 0.055, 0, Math.PI * 2)
          g.fill()
        } else {
          g.fillStyle = 'rgba(255,150,150,0.35)'
          g.beginPath()
          g.arc(w * 0.78, h * 0.2, Math.min(w, h) * 0.07, 0, Math.PI * 2)
          g.fill()
        }
        fuji(g, w * 0.66, h * 0.86, Math.min(w * 1.1, h * 1.7), h * 0.5, night ? 'rgba(46,52,110,0.75)' : 'rgba(140,192,235,0.5)', night ? 'rgba(255,240,235,0.65)' : 'rgba(255,255,255,0.9)')
        hills(g, w, h, h * 0.9, h * 0.08, 5, night ? '#1c1d45' : 'rgba(255,196,214,0.5)')
        hills(g, w, h, h * 0.96, h * 0.05, 9, night ? '#12132f' : 'rgba(255,170,196,0.55)')
        paintTree(g, rand, w * (small ? 0.02 : 0.07), h + 4, h * (small ? 0.18 : 0.21), 0.2, 7, h * 0.03)
        paintTree(g, rand, w * (small ? 1.0 : 0.94), h + 4, h * (small ? 0.13 : 0.17), -0.28, 6, h * 0.022)
      })
      petals = Array.from({ length: Math.min(110, Math.round((w * h) / 14000)) }, () => spawn(true))
    },
    draw(dt, t) {
      if (bg) ctx.drawImage(bg, 0, 0, w, h)
      for (const p of petals) {
        p.y += p.vy * dt
        p.x += (34 + Math.sin(t * 0.0007 + p.ph) * p.amp) * dt
        p.rot += p.vr * dt
        if (p.y > h + 20 || p.x > w + 40) Object.assign(p, spawn(false))
        ctx.save()
        ctx.translate(p.x, p.y)
        ctx.rotate(p.rot)
        // Squashing one axis with a slow sine makes the petal seem to tumble.
        ctx.scale(1, 0.35 + Math.abs(Math.cos(t * 0.0017 + p.ph)) * 0.65)
        ctx.globalAlpha = night ? 0.85 : 0.9
        ctx.fillStyle = p.color
        petalPath(ctx, p.s)
        ctx.fill()
        ctx.restore()
      }
      ctx.globalAlpha = 1
    },
  }
}
