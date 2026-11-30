import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

// Animated wallpaper: a neon city skyline in the rain. One fixed canvas behind the app.
// The skyline is drawn once per resize or theme change; only rain, signs and lights animate.

type Palette = {
  night: boolean
  far: string
  near: string
  windows: string[]
  rain: string
  haze: string
  neon: string[]
}

function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string) => css.getPropertyValue(name).trim()
  const night = document.documentElement.dataset.theme !== 'day'
  return night
    ? {
        night,
        far: '#1f2250',
        near: '#0d0f29',
        windows: ['#6ff3ff', v('--sakura'), v('--broth'), '#b18cff'],
        rain: '170, 200, 255',
        haze: 'rgba(255, 70, 170, 0.13)',
        neon: [v('--sakura'), '#6ff3ff', v('--broth'), '#b18cff'],
      }
    : {
        night,
        far: 'rgba(140, 192, 235, 0.35)',
        near: 'rgba(79, 134, 184, 0.5)',
        windows: ['#ffffff'],
        rain: '60, 110, 170',
        haze: 'rgba(255, 170, 120, 0.12)',
        neon: [v('--sakura'), v('--sky-lip'), v('--lantern')],
      }
}

function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
}

type Sign = { x: number; y: number; w: number; h: number; text: string; color: string; phase: number }
type Light = { x: number; y: number; phase: number }
type Strip = { x: number; y: number; w: number; color: string; phase: number }

function drawSkyline(w: number, h: number, dpr: number, p: Palette) {
  const canvas = document.createElement('canvas')
  canvas.width = w * dpr
  canvas.height = h * dpr
  const g = canvas.getContext('2d')!
  g.scale(dpr, dpr)
  const rand = rng(7)
  const signs: Sign[] = []
  const lights: Light[] = []
  const strips: Strip[] = []

  const haze = g.createLinearGradient(0, h * 0.45, 0, h)
  haze.addColorStop(0, 'rgba(0,0,0,0)')
  haze.addColorStop(1, p.haze)
  g.fillStyle = haze
  g.fillRect(0, h * 0.45, w, h * 0.55)

  const layer = (color: string, minH: number, maxH: number, minW: number, maxW: number, windows: boolean) => {
    let x = -20
    while (x < w + 20) {
      const bw = minW + rand() * (maxW - minW)
      const bh = h * (minH + rand() * (maxH - minH))
      const top = h - bh
      g.fillStyle = color
      g.fillRect(x, top, bw, bh)
      // Stepped roofs and antennas give the silhouette some texture.
      if (rand() < 0.4) g.fillRect(x + bw * 0.2, top - 10, bw * 0.5, 10)
      if (rand() < 0.35) {
        const ax = x + bw * (0.3 + rand() * 0.4)
        g.fillRect(ax, top - 34, 2, 34)
        lights.push({ x: ax + 1, y: top - 34, phase: rand() * Math.PI * 2 })
      }
      if (windows) {
        for (let wy = top + 10; wy < h - 6; wy += 9) {
          for (let wx = x + 6; wx < x + bw - 6; wx += 8) {
            if (rand() < (p.night ? 0.18 : 0.12)) {
              g.globalAlpha = 0.35 + rand() * 0.45
              g.fillStyle = p.windows[Math.floor(rand() * p.windows.length)]
              g.fillRect(wx, wy, 3, 4)
            }
          }
        }
        g.globalAlpha = 1
        if (rand() < 0.3) strips.push({ x, y: top, w: bw, color: p.neon[Math.floor(rand() * p.neon.length)], phase: rand() * 100 })
        if (bw > 50 && bh > h * 0.12 && rand() < 0.6 && signs.length < Math.ceil(w / 260)) {
          const text = ['ラーメン', '麺', 'ヌードル', '夜食', 'ネオン', '勉強'][Math.floor(rand() * 6)]
          const sh = Math.min(bh * 0.7, text.length * 24 + 14)
          signs.push({ x: x + (rand() < 0.5 ? 6 : bw - 34), y: top + 14, w: 28, h: sh, text, color: p.neon[Math.floor(rand() * p.neon.length)], phase: rand() * 100 })
        }
      }
      x += bw + rand() * 6
    }
  }
  layer(p.far, 0.12, 0.28, 30, 80, false)
  layer(p.near, 0.06, 0.2, 44, 120, true)
  return { canvas, signs, lights, strips }
}

type Drop = { x: number; y: number; len: number; speed: number; z: number }
type Splash = { x: number; y: number; age: number; z: number }
type Bead = { x: number; y: number; r: number; speed: number; pause: number }

export function CityRain() {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const reduce = { get matches() { return document.documentElement.dataset.motion === 'reduce' } }
    let w = 0
    let h = 0
    let dpr = 1
    let palette = readPalette()
    let city = drawSkyline(1, 1, 1, palette)
    let drops: Drop[] = []
    let splashes: Splash[] = []
    let beads: Bead[] = []
    let frame = 0
    let last = performance.now()
    const wind = 0.22

    const newDrop = (anywhere: boolean): Drop => {
      const z = Math.random()
      return { x: Math.random() * (w + h * wind) - h * wind, y: anywhere ? Math.random() * h : -40 - Math.random() * h * 0.3, len: 10 + z * 22, speed: 520 + z * 700, z }
    }
    const newBead = (): Bead => ({ x: Math.random() * w, y: Math.random() * h * 0.6, r: 1.5 + Math.random() * 3.5, speed: 0, pause: Math.random() * 4 })

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      city = drawSkyline(w, h, dpr, palette)
      drops = Array.from({ length: Math.round((w * h) / 7000) }, () => newDrop(true))
      beads = Array.from({ length: Math.round(w / 90) }, newBead)
      splashes = []
      if (reduce.matches) draw(0, 0)
    }

    function draw(dt: number, t: number) {
      ctx.clearRect(0, 0, w, h)
      ctx.drawImage(city.canvas, 0, 0, w, h)

      // Neon signs buzz, and now and then one cuts out for a beat.
      ctx.save()
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      for (const s of city.signs) {
        const flick = Math.sin(t * 0.004 + s.phase) > 0.97 || Math.sin(t * 0.0011 + s.phase * 3) > 0.995 ? 0.25 : 1
        ctx.globalAlpha = (palette.night ? 0.9 : 0.6) * flick
        ctx.shadowColor = s.color
        ctx.shadowBlur = palette.night ? 14 : 4
        ctx.strokeStyle = s.color
        ctx.lineWidth = 2
        ctx.strokeRect(s.x, s.y, s.w, s.h)
        ctx.fillStyle = s.color
        ctx.font = '700 18px "Yu Gothic", "Meiryo", "Hiragino Sans", sans-serif'
        const chars = [...s.text]
        const step = (s.h - 12) / chars.length
        chars.forEach((c, i) => ctx.fillText(c, s.x + s.w / 2, s.y + 6 + step * (i + 0.5)))
      }
      for (const s of city.strips) {
        ctx.globalAlpha = (palette.night ? 0.75 : 0.45) + Math.sin(t * 0.002 + s.phase) * 0.2
        ctx.shadowColor = s.color
        ctx.shadowBlur = palette.night ? 12 : 3
        ctx.fillStyle = s.color
        ctx.fillRect(s.x, s.y, s.w, 2.5)
      }
      ctx.restore()

      for (const l of city.lights) {
        const on = Math.sin(t * 0.003 + l.phase) > 0.2
        ctx.fillStyle = on ? '#ff5a5a' : 'rgba(255,90,90,0.25)'
        ctx.beginPath()
        ctx.arc(l.x, l.y, 2, 0, Math.PI * 2)
        ctx.fill()
      }

      // Rain: nearer drops are longer, faster and brighter.
      ctx.lineCap = 'round'
      for (const d of drops) {
        d.y += d.speed * dt
        d.x += d.speed * wind * dt
        if (d.y > h) {
          if (d.z > 0.55 && splashes.length < 60) splashes.push({ x: d.x, y: h - Math.random() * 40 * (1 - d.z), age: 0, z: d.z })
          Object.assign(d, newDrop(false))
        }
        ctx.strokeStyle = `rgba(${palette.rain}, ${0.12 + d.z * 0.4})`
        ctx.lineWidth = 0.6 + d.z * 1.1
        ctx.beginPath()
        ctx.moveTo(d.x, d.y)
        ctx.lineTo(d.x - d.len * wind, d.y - d.len)
        ctx.stroke()
      }

      splashes = splashes.filter((s) => (s.age += dt) < 0.45)
      for (const s of splashes) {
        const k = s.age / 0.45
        ctx.strokeStyle = `rgba(${palette.rain}, ${(1 - k) * 0.5})`
        ctx.lineWidth = 1
        ctx.beginPath()
        ctx.ellipse(s.x, s.y, 2 + k * 10 * s.z, 1 + k * 2.5 * s.z, 0, 0, Math.PI * 2)
        ctx.stroke()
      }

      // Beads on the glass: they cling, then slide down in a quick run.
      for (const b of beads) {
        if (b.pause > 0) b.pause -= dt
        else {
          b.speed = Math.min(160, b.speed + 240 * dt)
          b.y += b.speed * dt
          if (Math.random() < 0.01) {
            b.pause = 0.5 + Math.random() * 2
            b.speed = 0
          }
        }
        if (b.y > h + 10) Object.assign(b, newBead(), { y: -10 })
        ctx.fillStyle = `rgba(${palette.rain}, 0.16)`
        ctx.beginPath()
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
        ctx.fill()
        ctx.fillStyle = 'rgba(255,255,255,0.35)'
        ctx.beginPath()
        ctx.arc(b.x - b.r * 0.35, b.y - b.r * 0.35, b.r * 0.3, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    function tick(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      draw(dt, now)
      frame = requestAnimationFrame(tick)
    }

    function start() {
      cancelAnimationFrame(frame)
      if (reduce.matches || document.hidden) return draw(0, 0)
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }

    const themeWatch = new MutationObserver((changes) => {
      if (changes.some((c) => c.attributeName === 'data-theme')) {
        palette = readPalette()
        city = drawSkyline(w, h, dpr, palette)
      }
      start()
    })
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-motion'] })

    resize()
    start()
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', start)
    return () => {
      cancelAnimationFrame(frame)
      themeWatch.disconnect()
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', start)
    }
  }, [])

  return createPortal(<canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 size-full" />, document.body)
}
