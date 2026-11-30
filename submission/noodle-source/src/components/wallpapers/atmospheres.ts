import { ATMOSPHERES } from '../../lib/atmospheres'
import { layer, rng, type SceneFactory } from './common'

const TAU = Math.PI * 2

function atmosphere(index: number): SceneFactory {
  return (g, night) => {
    const spec = ATMOSPHERES[index]
    let w = 1, h = 1, time = 0
    let still: HTMLCanvasElement
    const rand = rng(730 + index)
    const motes = Array.from({ length: 44 }, () => ({ x: rand(), y: rand(), r: 0.7 + rand() * 1.8, phase: rand() * TAU }))
    const line = (x: number, y: number, xx: number, yy: number, colour: string, width = 1) => {
      g.strokeStyle = colour; g.lineWidth = width; g.beginPath(); g.moveTo(x, y); g.lineTo(xx, yy); g.stroke()
    }
    const disc = (x: number, y: number, r: number, colour: string) => {
      g.fillStyle = colour; g.beginPath(); g.arc(x, y, Math.max(0.1, r), 0, TAU); g.fill()
    }
    const shape = (points: number[][], fill: string) => {
      g.fillStyle = fill; g.beginPath(); points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); g.fill()
    }
    const wave = (base: number, amplitude: number, phase: number, colour: string) => {
      g.beginPath(); g.moveTo(0, h)
      for (let x = 0; x <= w + 16; x += 16) g.lineTo(x, base + Math.sin(x / 110 + phase) * amplitude)
      g.lineTo(w, h); g.closePath(); g.fillStyle = colour; g.fill()
    }
    const book = (x: number, y: number, size: number, angle: number) => {
      g.save(); g.translate(x, y); g.rotate(angle)
      shape([[-size, -size * .5], [0, -size * .3], [size, -size * .5], [size, size * .6], [0, size * .8], [-size, size * .6]], '#f8dfb6')
      line(0, -size * .3, 0, size * .8, '#846045', 2)
      for (let i = 0; i < 3; i++) {
        line(-size * .8, size * i * .2, -size * .2, size * i * .2 + 3, '#b79870')
        line(size * .2, size * i * .2 + 3, size * .8, size * i * .2, '#b79870')
      }
      g.restore()
    }
    return {
      resize(width, height, dpr) {
        w = width; h = height
        still = layer(w, h, dpr, (c) => {
          const sky = c.createLinearGradient(0, 0, w * .6, h)
          sky.addColorStop(0, `hsl(${spec.hue} 40% ${night ? 5 : 88}%)`)
          sky.addColorStop(1, `hsl(${spec.hue} 44% ${night ? 16 : 75}%)`)
          c.fillStyle = sky; c.fillRect(0, 0, w, h)
          const glow = c.createRadialGradient(w * .8, h * .3, 0, w * .8, h * .3, Math.max(w, h) * .65)
          glow.addColorStop(0, `${spec.accent}30`); glow.addColorStop(1, `${spec.accent}00`)
          c.fillStyle = glow; c.fillRect(0, 0, w, h)
          for (const m of motes) { c.fillStyle = night ? '#ffffff55' : '#203c5240'; c.beginPath(); c.arc(m.x * w, m.y * h, m.r * .6, 0, TAU); c.fill() }
        })
      },
      draw(dt) {
        time += dt
        g.drawImage(still, 0, 0, w, h)
        const t = time, unit = Math.min(w, h), accent = spec.accent
        g.save()
        if (index === 0) {
          const cx = w * .76, cy = h * .6
          disc(cx, cy, unit * .05, '#ffe6a5')
          for (let i = 0; i < 5; i++) {
            const r = unit * (.12 + i * .075), a = t * (.07 + i * .012) + i * 1.7
            g.strokeStyle = `${accent}40`; g.lineWidth = 1; g.beginPath(); g.ellipse(cx, cy, r, r * .43, -.35, 0, TAU); g.stroke()
            const ox = Math.cos(a) * r, oy = Math.sin(a) * r * .43
            const x = cx + ox * Math.cos(-.35) - oy * Math.sin(-.35), y = cy + ox * Math.sin(-.35) + oy * Math.cos(-.35)
            disc(x, y, 10 + i * 3, '#294d43'); disc(x - 3, y - 4, 7 + i, accent)
            line(x, y, x, y - 22, '#6ca777', 2)
            g.fillStyle = '#92d399'; g.beginPath(); g.ellipse(x + 6, y - 20, 9, 4, -.6, 0, TAU); g.fill()
          }
        } else if (index === 1) {
          for (let i = 0; i < 4; i++) {
            const r = unit * (.12 + (i % 2) * .08), x = w * (.12 + i * .27), y = h * (.76 - (i % 2) * .25)
            g.save(); g.translate(x, y); g.rotate(t * .05 * (i % 2 ? -1 : 1))
            g.strokeStyle = `${accent}90`; g.lineWidth = 2
            g.beginPath(); g.arc(0, 0, r, 0, TAU); g.stroke(); g.beginPath(); g.arc(0, 0, r * .76, 0, TAU); g.stroke()
            for (let j = 0; j < 36; j++) { const a = j * TAU / 36; line(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a) * (r + 8), Math.sin(a) * (r + 8), accent, 3) }
            for (let j = 0; j < 6; j++) { const a = j * TAU / 6; line(0, 0, Math.cos(a) * r * .75, Math.sin(a) * r * .75, `${accent}60`, 2) }
            disc(0, 0, 7, accent); g.restore()
          }
        } else if (index === 2) {
          for (let i = 0; i < 18; i++) {
            const x = i * w / 17, tall = h * (.12 + .19 * (1 + Math.sin(i * 3.1)) / 2), width = Math.max(16, w / 35), y = h * .98
            shape([[x - width, y], [x - width * .6, y - tall], [x, y - tall - 24], [x + width, y - tall * .8], [x + width, y]], '#593a80')
            shape([[x, y], [x, y - tall - 24], [x + width, y - tall * .8], [x + width, y]], '#8c67b0')
            line(x, y, x, y - tall - 24, `${accent}b0`, 1.5)
            disc(x, y - tall - 24, 2 + Math.sin(t + i), '#f2dcff')
          }
        } else if (index === 3) {
          for (let i = 0; i < 4; i++) {
            const base = h * (.64 + i * .09)
            wave(base, 12 + i * 3, t * .16 + i, ['#476b8a', '#345570', '#234159', '#172f43'][i])
            const x = ((i * .3 + t * .012) % 1.2 - .1) * w, y = base + Math.sin(x / 110 + t * .16 + i) * (12 + i * 3)
            shape([[x - 30, y - 4], [x + 30, y - 4], [x + 16, y + 10], [x - 16, y + 10]], '#e9d8b5')
            shape([[x - 22, y - 5], [x, y - 34], [x + 22, y - 5]], '#fff1d3'); line(x, y - 30, x, y - 5, '#bca67f')
          }
        } else if (index === 4) {
          disc(w * .8, h * .25, unit * .075, '#f9dbdc')
          const y = h * .78
          g.fillStyle = '#241c38'; g.fillRect(0, y, w, 12)
          for (let x = 20; x < w; x += 90) { g.fillRect(x, y, 12, h - y); g.strokeStyle = '#463353'; g.lineWidth = 9; g.beginPath(); g.arc(x + 45, y + 55, 40, Math.PI, 0); g.stroke() }
          const train = ((t * 28 + w * .45) % (w + 240)) - 170
          for (let i = 0; i < 4; i++) {
            const x = train + i * 45
            g.fillStyle = '#78516e'; g.fillRect(x, y - 26, 41, 23)
            g.fillStyle = '#f8d892'; for (let j = 0; j < 3; j++) g.fillRect(x + 5 + j * 11, y - 21, 7, 10)
            disc(x + 9, y - 3, 4, '#151221'); disc(x + 32, y - 3, 4, '#151221')
          }
        } else if (index === 5) {
          disc(w * .78, h * .24, unit * .08, '#e3e5b6')
          const stalks = Math.max(6, Math.min(15, Math.floor(w / 80)))
          for (let i = 0; i < stalks; i++) {
            const x = i / (stalks - 1) * w, sway = Math.sin(t * .25 + i) * 8, top = h * (.25 + .3 * (1 + Math.sin(i * 4)) / 2)
            line(x, h, x + sway, top, i % 2 ? '#224d3e' : '#37634a', 8)
            for (let y = top + 20; y < h; y += 60) {
              line(x - 5, y, x + 5, y, '#86a970', 2)
              for (const side of [-1, 1]) { g.save(); g.translate(x + sway * .5, y); g.rotate(side * .6 + Math.sin(t * .3 + i) * .08); g.fillStyle = '#487c54'; g.beginPath(); g.ellipse(side * 24, -8, 30, 5, -.3 * side, 0, TAU); g.fill(); g.restore() }
            }
          }
        } else if (index === 6) {
          for (let i = 0; i < 5; i++) {
            const x = w * (.1 + i * .22), y = h * (.48 + (i % 3) * .15) + Math.sin(t * .3 + i) * 8, r = unit * (.06 + (i % 2) * .025)
            shape([[x - r, y], [x + r, y], [x + r * .3, y + r], [x - r * .5, y + r * .6]], '#3c5367')
            g.fillStyle = '#72b9a6'; g.beginPath(); g.ellipse(x, y, r, r * .22, 0, 0, TAU); g.fill()
            const water = g.createLinearGradient(0, y, 0, y + r * 2.8); water.addColorStop(0, '#a3e9e5b0'); water.addColorStop(1, '#a3e9e500')
            g.fillStyle = water; g.fillRect(x + r * .2, y, 8, r * 2.8)
            line(x - r * .2, y, x - r * .2, y - r * .6, '#36554b', 3); disc(x - r * .2, y - r * .65, r * .3, '#82c8ae')
          }
        } else if (index === 7) {
          const x = w * .74, y = h * .58, r = unit * .15
          for (let i = 0; i < 7; i++) {
            const colours = ['#ff8f9c', '#ffbc8f', '#ffe597', '#a6ebae', '#9fe0f4', '#acbdff', '#d5b2ef']
            g.globalAlpha = .16 + .04 * Math.sin(t * .4 + i)
            shape([[x, y], [w, y + i * h * .05], [w, y + (i + 1) * h * .05]], colours[i])
          }
          g.globalAlpha = 1
          shape([[x, y - r], [x + r * .8, y + r * .6], [x - r * .8, y + r * .6]], '#a5baff24')
          line(x, y - r, x + r * .8, y + r * .6, '#d4e4ff', 2); line(x, y - r, x - r * .8, y + r * .6, '#d4e4ff', 2); line(x - r * .8, y + r * .6, x + r * .8, y + r * .6, '#d4e4ff', 2)
          line(0, y - r * .25, x, y, '#e7efff80', 3)
        } else if (index === 8) {
          for (let i = 0; i < 12; i++) {
            const x = i * w / 11, y = h, r = unit * (.1 + (i % 3) * .04)
            for (let j = 0; j < 7; j++) { const a = -Math.PI + .25 + j * (Math.PI - .5) / 6 + Math.sin(t * .4 + i) * .04; line(x, y, x + Math.cos(a) * r, y + Math.sin(a) * r, i % 2 ? '#d782aa80' : '#6be4d480', 2); disc(x + Math.cos(a) * r, y + Math.sin(a) * r, 3, accent) }
          }
          for (let i = 0; i < 20; i++) { const x = ((i * .137 + t * .018) % 1.2 - .1) * w, y = h * (.38 + (i % 5) * .08) + Math.sin(t + i) * 8; g.fillStyle = i % 2 ? '#82dbc9' : '#c1b5ff'; g.beginPath(); g.ellipse(x, y, 7, 3, 0, 0, TAU); g.fill(); shape([[x - 6, y], [x - 12, y - 5], [x - 12, y + 5]], accent) }
        } else {
          disc(w * .78, h * .35, unit * .075, '#f6d6aa')
          for (let i = 0; i < 7; i++) {
            const a = i * .9 + t * .025
            book(w * .55 + Math.cos(a) * w * .38, h * .63 + Math.sin(a) * h * .23, Math.max(8, unit * (.027 + (i % 3) * .008)), Math.sin(a) * .25)
          }
          g.font = '14px Georgia'; g.fillStyle = `${accent}60`
          for (let i = 0; i < 16; i++) g.fillText(['α', 'π', '∑', '∞'][i % 4], motes[i].x * w, ((motes[i].y - t * .007 + 2) % 1) * h)
        }
        for (let i = 0; i < motes.length; i++) {
          const m = motes[i], x = m.x * w + Math.sin(t * .13 + m.phase) * 10, y = ((m.y - t * .008 + 100) % 1) * h
          g.globalAlpha = .2 + .3 * (1 + Math.sin(t * .6 + m.phase)) / 2
          if (index === 7) {
            const rainY = ((m.y + t * .08) % 1) * h
            line(x, rainY, x - 4, rainY + 14, accent)
          } else disc(x, y, m.r, night ? accent : '#355665')
        }
        g.restore()
      },
    }
  }
}

export const ATMOSPHERE_SCENES: Record<string, SceneFactory> = Object.fromEntries(ATMOSPHERES.map((a, i) => [`wp-${a.id}`, atmosphere(i)]))
