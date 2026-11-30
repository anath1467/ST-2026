import { layer, petalPath, pick, rng, type SceneFactory } from './common'

// A koi pond seen from above: koi wander in slow curves, lily pads bob, ripples spread and
// cherry petals float on the water.

interface Koi {
  pts: { x: number; y: number }[]
  ang: number
  speed: number
  freq: number
  ph: number
  size: number
  base: string
  patches: string[]
}

interface Pad {
  x: number
  y: number
  r: number
  notch: number
  ph: number
  flower: boolean
}

interface Floater {
  x: number
  y: number
  s: number
  rot: number
  vr: number
  vx: number
  vy: number
}

const SEGMENTS = 14

export const koi: SceneFactory = (ctx, night) => {
  const patterns = [
    { base: '#fff8ec', patches: ['#ff7a45', '#e2452b'] },
    { base: '#ffc94a', patches: ['#ff9a3c'] },
    { base: '#fff8ec', patches: ['#e2452b', '#2b2b3a'] },
    { base: '#ff7a45', patches: ['#fff8ec', '#ffc94a'] },
    { base: '#fff8ec', patches: ['#ffc94a', '#ff7a45'] },
  ]
  let w = 0
  let h = 0
  let bg: HTMLCanvasElement | null = null
  let fish: Koi[] = []
  let pads: Pad[] = []
  let ripples: { x: number; y: number; age: number }[] = []
  let floaters: Floater[] = []
  let nextRipple = 1

  function makeKoi(i: number): Koi {
    const pat = patterns[i % patterns.length]
    const size = Math.min(w, h) * (0.03 + Math.random() * 0.012)
    const x = Math.random() * w
    const y = Math.random() * h
    const ang = Math.random() * Math.PI * 2
    const spacing = size * 0.62
    return {
      pts: Array.from({ length: SEGMENTS }, (_, k) => ({ x: x - Math.cos(ang) * spacing * k, y: y - Math.sin(ang) * spacing * k })),
      ang,
      speed: 26 + Math.random() * 20,
      freq: 0.5 + Math.random() * 0.6,
      ph: Math.random() * 10,
      size,
      base: pat.base,
      patches: pat.patches,
    }
  }

  function body(k: Koi, t: number) {
    const left: [number, number][] = []
    const right: [number, number][] = []
    const spacing = k.size * 0.62
    k.pts.forEach((p, i) => {
      const prev = k.pts[Math.max(0, i - 1)]
      const next = k.pts[Math.min(k.pts.length - 1, i + 1)]
      const a = Math.atan2(prev.y - next.y, prev.x - next.x)
      // The whole body swims in an S: each segment sways a little later than the one before.
      const sway = Math.sin(t * 0.004 * (0.6 + k.freq * 0.4) - i * 0.55 + k.ph) * k.size * 0.09 * (i / SEGMENTS + 0.3)
      const wd = k.size * Math.max(0.1, 0.62 * Math.pow(Math.sin(Math.PI * Math.min(1, (i + 1.3) / (SEGMENTS * 0.95))), 0.75))
      const nx = -Math.sin(a)
      const ny = Math.cos(a)
      left.push([p.x + nx * (wd + sway), p.y + ny * (wd + sway)])
      right.push([p.x - nx * (wd - sway), p.y - ny * (wd - sway)])
    })
    void spacing
    return { left, right }
  }

  function path(l: [number, number][], r: [number, number][]) {
    ctx.beginPath()
    ctx.moveTo(l[0][0], l[0][1])
    for (const [x, y] of l) ctx.lineTo(x, y)
    for (let i = r.length - 1; i >= 0; i--) ctx.lineTo(r[i][0], r[i][1])
    ctx.closePath()
  }

  function drawKoi(k: Koi, t: number) {
    const { left, right } = body(k, t)
    const tail = k.pts[k.pts.length - 1]
    const before = k.pts[k.pts.length - 3]
    const tailAng = Math.atan2(tail.y - before.y, tail.x - before.x) + Math.sin(t * 0.007 * (0.6 + k.freq * 0.4) + k.ph) * 0.45
    const tl = k.size * 1.5

    // Shadow on the pond floor.
    ctx.save()
    ctx.translate(k.size * 0.35, k.size * 0.6)
    ctx.fillStyle = 'rgba(0,0,0,0.16)'
    path(left, right)
    ctx.fill()
    ctx.restore()

    // Tail fin, drawn first so the body overlaps its root.
    ctx.save()
    ctx.translate(tail.x, tail.y)
    ctx.rotate(tailAng)
    ctx.fillStyle = k.patches[0]
    ctx.globalAlpha = 0.92
    const root = k.size * 0.12
    ctx.beginPath()
    ctx.moveTo(-k.size * 0.5, -root)
    ctx.quadraticCurveTo(tl * 0.5, -tl * 0.75, tl, -tl * 0.55)
    ctx.quadraticCurveTo(tl * 0.62, 0, tl, tl * 0.55)
    ctx.quadraticCurveTo(tl * 0.5, tl * 0.75, -k.size * 0.5, root)
    ctx.closePath()
    ctx.fill()
    ctx.restore()

    // Pectoral fins.
    const fin = k.pts[3]
    const fa = Math.atan2(k.pts[2].y - k.pts[4].y, k.pts[2].x - k.pts[4].x)
    ctx.globalAlpha = 0.75
    ctx.fillStyle = k.base
    for (const side of [-1, 1]) {
      ctx.save()
      ctx.translate(fin.x + Math.cos(fa + (Math.PI / 2) * side) * k.size * 0.55, fin.y + Math.sin(fa + (Math.PI / 2) * side) * k.size * 0.55)
      ctx.rotate(fa + side * (0.9 + Math.sin(t * 0.005 + k.ph) * 0.2) + Math.PI)
      ctx.beginPath()
      ctx.ellipse(k.size * 0.35, 0, k.size * 0.5, k.size * 0.17, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    ctx.globalAlpha = 1

    // Body, then the coloured patches clipped to it.
    path(left, right)
    ctx.fillStyle = k.base
    ctx.fill()
    ctx.save()
    path(left, right)
    ctx.clip()
    k.patches.forEach((color, n) => {
      ctx.fillStyle = color
      for (const seg of [2 + n * 4, 5 + n * 4]) {
        const p = k.pts[Math.min(seg, SEGMENTS - 2)]
        ctx.beginPath()
        ctx.ellipse(p.x, p.y, k.size * (0.45 + 0.1 * ((seg + n) % 3)), k.size * 0.5, 0, 0, Math.PI * 2)
        ctx.fill()
      }
    })
    ctx.restore()
    path(left, right)
    ctx.strokeStyle = 'rgba(0,0,0,0.18)'
    ctx.lineWidth = 1
    ctx.stroke()
    // Eyes.
    const head = k.pts[0]
    ctx.fillStyle = '#1b1d3a'
    for (const side of [-1, 1]) {
      ctx.beginPath()
      ctx.arc(head.x + Math.cos(k.ang + (Math.PI / 2) * side) * k.size * 0.32 + Math.cos(k.ang) * k.size * 0.15, head.y + Math.sin(k.ang + (Math.PI / 2) * side) * k.size * 0.32 + Math.sin(k.ang) * k.size * 0.15, k.size * 0.09, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  function step(k: Koi, dt: number, t: number) {
    const head = k.pts[0]
    const margin = Math.min(w, h) * 0.12
    k.ang += Math.sin(t * 0.0005 * k.freq + k.ph) * 0.7 * dt
    if (head.x < margin || head.x > w - margin || head.y < margin || head.y > h - margin) {
      const toCenter = Math.atan2(h / 2 - head.y, w / 2 - head.x)
      let diff = toCenter - k.ang
      diff = Math.atan2(Math.sin(diff), Math.cos(diff))
      k.ang += diff * 1.8 * dt
    }
    head.x += Math.cos(k.ang) * k.speed * dt
    head.y += Math.sin(k.ang) * k.speed * dt
    const spacing = k.size * 0.62
    for (let i = 1; i < k.pts.length; i++) {
      const a = Math.atan2(k.pts[i - 1].y - k.pts[i].y, k.pts[i - 1].x - k.pts[i].x)
      k.pts[i].x = k.pts[i - 1].x - Math.cos(a) * spacing
      k.pts[i].y = k.pts[i - 1].y - Math.sin(a) * spacing
    }
  }

  return {
    resize(width, height, dpr) {
      w = width
      h = height
      const rand = rng(57)
      bg = layer(w, h, dpr, (g) => {
        const water = g.createLinearGradient(0, 0, w, h)
        if (night) {
          water.addColorStop(0, 'rgba(8,52,72,0.66)')
          water.addColorStop(1, 'rgba(6,30,56,0.78)')
        } else {
          water.addColorStop(0, 'rgba(120,205,215,0.42)')
          water.addColorStop(1, 'rgba(90,170,200,0.5)')
        }
        g.fillStyle = water
        g.fillRect(0, 0, w, h)
        // Soft patches of light on the water.
        for (let i = 0; i < 26; i++) {
          const x = rand() * w
          const y = rand() * h
          const r = 30 + rand() * 90
          const grad = g.createRadialGradient(x, y, 0, x, y, r)
          grad.addColorStop(0, night ? 'rgba(110,220,235,0.07)' : 'rgba(255,255,255,0.12)')
          grad.addColorStop(1, 'rgba(255,255,255,0)')
          g.fillStyle = grad
          g.fillRect(x - r, y - r, r * 2, r * 2)
        }
      })
      const n = w < 700 ? 3 : 5
      fish = Array.from({ length: n }, (_, i) => makeKoi(i))
      pads = Array.from({ length: Math.round(Math.min(11, (w * h) / 90000)) + 4 }, () => ({
        x: rand() * w,
        y: rand() * h,
        r: Math.min(w, h) * (0.03 + rand() * 0.035),
        notch: rand() * Math.PI * 2,
        ph: rand() * 10,
        flower: rand() < 0.4,
      }))
      floaters = Array.from({ length: 14 }, () => ({ x: rand() * w, y: rand() * h, s: 4 + rand() * 4, rot: rand() * 6, vr: (rand() - 0.5) * 0.6, vx: 3 + rand() * 6, vy: (rand() - 0.5) * 3 }))
      ripples = []
    },
    draw(dt, t) {
      if (bg) ctx.drawImage(bg, 0, 0, w, h)

      nextRipple -= dt
      if (nextRipple <= 0) {
        ripples.push({ x: Math.random() * w, y: Math.random() * h, age: 0 })
        nextRipple = 0.8 + Math.random() * 2.2
      }
      ripples = ripples.filter((r) => (r.age += dt) < 3)
      for (const r of ripples) {
        const k = r.age / 3
        ctx.strokeStyle = `rgba(${night ? '170,235,245' : '255,255,255'},${(1 - k) * 0.35})`
        ctx.lineWidth = 1.5
        for (let i = 0; i < 2; i++) {
          ctx.beginPath()
          ctx.ellipse(r.x, r.y, Math.max(0.1, (k - i * 0.15) * 70), Math.max(0.1, (k - i * 0.15) * 70), 0, 0, Math.PI * 2)
          ctx.stroke()
        }
      }

      for (const k of fish) {
        step(k, dt, t)
        drawKoi(k, t)
      }

      for (const p of pads) {
        const bob = Math.sin(t * 0.0009 + p.ph)
        ctx.save()
        ctx.translate(p.x + bob * 2, p.y + Math.cos(t * 0.0007 + p.ph) * 2)
        ctx.rotate(bob * 0.04)
        ctx.fillStyle = 'rgba(0,0,0,0.14)'
        ctx.beginPath()
        ctx.arc(4, 6, p.r, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = night ? '#2f8f5b' : '#43b676'
        ctx.beginPath()
        ctx.moveTo(0, 0)
        ctx.arc(0, 0, p.r, p.notch + 0.22, p.notch + Math.PI * 2 - 0.22)
        ctx.closePath()
        ctx.fill()
        ctx.strokeStyle = night ? '#1f6a42' : '#2f8f5b'
        ctx.lineWidth = 1
        for (let i = 0; i < 5; i++) {
          const a = p.notch + 0.5 + (i / 4) * (Math.PI * 2 - 1)
          ctx.beginPath()
          ctx.moveTo(0, 0)
          ctx.lineTo(Math.cos(a) * p.r * 0.9, Math.sin(a) * p.r * 0.9)
          ctx.stroke()
        }
        if (p.flower) {
          for (let i = 0; i < 8; i++) {
            ctx.save()
            ctx.rotate((i / 8) * Math.PI * 2)
            ctx.translate(0, -p.r * 0.28)
            ctx.fillStyle = i % 2 ? '#ffb7d5' : '#ff8fbf'
            petalPath(ctx, p.r * 0.32)
            ctx.fill()
            ctx.restore()
          }
          ctx.fillStyle = '#ffc94a'
          ctx.beginPath()
          ctx.arc(0, 0, p.r * 0.1, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      for (const f of floaters) {
        f.x += f.vx * dt
        f.y += f.vy * dt
        f.rot += f.vr * dt
        if (f.x > w + 10) f.x = -10
        if (f.y < -10) f.y = h + 10
        if (f.y > h + 10) f.y = -10
        ctx.save()
        ctx.translate(f.x, f.y)
        ctx.rotate(f.rot)
        ctx.globalAlpha = 0.85
        ctx.fillStyle = pick(() => (f.s * 7) % 1, ['#ffb7d5', '#ff8fbf'])
        petalPath(ctx, f.s)
        ctx.fill()
        ctx.restore()
      }
      ctx.globalAlpha = 1
    },
  }
}
