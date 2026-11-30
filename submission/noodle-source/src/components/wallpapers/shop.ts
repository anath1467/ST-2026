import type { Scene, SceneFactory } from './common'
import { blobs, bubbles, clouds, fall } from './fx1'
import { eclipse, geo, stars } from './fx2'
import { glowing, mountains, waves } from './fx3'
import { aurora, code, retroGrid, storm } from './fx4'
import { ATMOSPHERE_SCENES } from './atmospheres'

// The wallpapers sold in the shop, keyed by the ids in cosmeticData.ts. Each one is an engine with its own
// palette and behaviour. They paint their own full background, so they do not depend on the page colour.

/**
 * Darkens a bright scene in the Night theme, because the page text is cream and would be hard to read on it.
 * The Day theme already washes every scene toward cream, so it is left alone.
 */
const dim =
  (factory: SceneFactory, amount: number): SceneFactory =>
  (g, night) => {
    const scene = factory(g, night)
    let w = 0
    let h = 0
    const wrapped: Scene = {
      resize(width, height, dpr) {
        w = width
        h = height
        scene.resize(width, height, dpr)
      },
      draw(dt, t) {
        scene.draw(dt, t)
        if (night) {
          g.fillStyle = `rgba(10,12,30,${amount})`
          g.fillRect(0, 0, w, h)
        }
      },
    }
    return wrapped
  }

export const SHOP_SCENES: Record<string, SceneFactory> = {
  ...ATMOSPHERE_SCENES,
  // Soft colour
  'wp-gradient-cotton': dim(blobs({ base: ['#ffd6ec', '#d9c9ff'], blobs: ['#ff9ccf', '#a9c7ff', '#ffe29a', '#c8a2ff'] }), 0.5),
  'wp-gradient-ocean': blobs({ base: ['#0a3a5c', '#1b6f8c'], blobs: ['#3ec5d9', '#2a7de1', '#7be0c3', '#1c4e9c'] }),
  'wp-gradient-smoke': blobs({ base: ['#14151f', '#262833'], blobs: ['#5b6178', '#8a90a8', '#3d4152'], strength: 0.5 }),
  'wp-gradient-haze': blobs({ base: ['#2b1245', '#6b2a5e'], blobs: ['#ff7a45', '#ffb347', '#ff4f8b', '#ffd36b'] }),
  'wp-gradient-toxic': blobs({ base: ['#07140a', '#102a12'], blobs: ['#6cff3d', '#d4ff3d', '#1fd68a', '#9dff7a'] }),
  'wp-lava': blobs({ base: ['#12001f', '#2a0a2e'], blobs: ['#ff3d6e', '#ff9a3d', '#ffd23d', '#ff5fa8', '#ff7a2e'], mode: 'rise', strength: 0.85 }),

  // Falling
  'wp-snow': fall({ kind: 'snow', base: ['#0c1a33', '#1b3358'], colors: ['#ffffff', '#dff0ff'], count: 160, speed: 40 }),
  'wp-autumn': fall({ kind: 'leaf', base: ['#2a1608', '#5c2a0e'], colors: ['#e8641c', '#f2a31b', '#c23a14', '#8a3a10'], count: 70, speed: 50 }),
  'wp-confetti': fall({ kind: 'confetti', base: ['#1b1340', '#3a1f6b'], colors: ['#ff5fa8', '#ffd23d', '#3dd9ff', '#7aff6a', '#b58cff'], count: 90, speed: 70 }),
  'wp-ash': fall({ kind: 'ember', base: ['#0d0806', '#1d0f0a'], colors: ['#ff6a1f', '#ffb347', '#ff3d1f'], count: 90, speed: 55 }),
  'wp-glitter': fall({ kind: 'glitter', base: ['#1a0d33', '#3d1a5e'], colors: ['#ffe27a', '#ffffff', '#ffb3e6', '#9ee7ff'], count: 70, speed: 24 }),

  // Rising
  'wp-bubbles-ocean': bubbles({ base: ['#031a33', '#0a4a7a', '#1677a8'], rim: '#bfe9ff', count: 60, min: 4, max: 22, speed: 40, rays: true }),
  'wp-bubbles-soda': dim(bubbles({ base: ['#c24a10', '#ff5a1f'], rim: '#fff1c0', count: 90, min: 3, max: 10, speed: 90 }), 0.3),
  'wp-bubbles-soap': bubbles({ base: ['#1d2548', '#3b3f7a'], rim: '#ffffff', count: 22, min: 24, max: 70, speed: 22, iridescent: true }),
  'wp-bubbles-champagne': bubbles({ base: ['#2a1e08', '#6b4a10'], rim: '#ffe9a8', count: 110, min: 2, max: 7, speed: 70 }),

  // Sky
  'wp-clouds-sunny': dim(clouds({ base: ['#2f7fd0', '#7fc3f2', '#bfe6ff'], cloud: '#ffffff', sun: '#fff3a0', count: 7 }), 0.36),
  'wp-clouds-pink': dim(clouds({ base: ['#6a3a8a', '#d86aa0', '#ffb88a'], cloud: '#ffe0f0', count: 8 }), 0.35),
  'wp-stars-deep': stars({ mode: 'twinkle', base: ['#02030c', '#070a24', '#101640'] }),
  'wp-stars-meteor': stars({ mode: 'meteor', base: ['#020410', '#0a1030'] }),
  'wp-stars-constellation': stars({ mode: 'constellation', base: ['#050818', '#0c1233'], star: '#9ec8ff' }),
  'wp-stars-warp': stars({ mode: 'warp', base: ['#000000', '#05061a'] }),
  'wp-nebula': stars({ mode: 'nebula', base: ['#04020c', '#10062a'], nebula: ['#ff4fd8', '#4f7bff', '#9d4fff', '#2de0c0'] }),
  'wp-eclipse': eclipse,
  'wp-aurora-north': aurora({ base: ['#020814', '#06162b', '#0b2540'], bands: ['#3dffa0', '#38d9ff', '#7a6bff'] }),
  'wp-aurora-violet': aurora({ base: ['#08031a', '#150a33', '#201048'], bands: ['#b36bff', '#ff6bd6', '#6b8bff'] }),
  'wp-aurora-solar': aurora({ base: ['#14040a', '#2a0a12', '#40101a'], bands: ['#ffb02e', '#ff4d2e', '#ffe066'] }),

  // Patterns
  'wp-hex': geo({ mode: 'hex', base: ['#0b1220', '#13213a'], colors: ['#4fd8ff', '#7aa2ff', '#4fffd0'] }),
  'wp-triangles': geo({ mode: 'triangles', base: ['#1b0b33', '#3b1a5e'], colors: ['#ff5fa8', '#ffd23d', '#4fd8ff', '#b58cff'] }),
  'wp-orbits': geo({ mode: 'orbits', base: ['#050714', '#0d1030'], colors: ['#ffd23d', '#4fd8ff', '#ff5fa8', '#7aff9a'] }),

  // Water
  'wp-wave-sunset': waves({ base: ['#2b1245', '#d9436b', '#ffb066'], layers: ['#7a2a5e', '#4f1d57', '#2a1245'], orb: { color: '#ffe29a', size: 0.07 } }),
  'wp-wave-mint': waves({ base: ['#0d3b3a', '#14625a'], layers: ['#1b8a78', '#14705f', '#0d5a4d'] }),
  'wp-wave-midnight': waves({ base: ['#02061a', '#0b1a4a'], layers: ['#10286b', '#0b1d52', '#071440'], orb: { color: '#f4f0d8', size: 0.05 } }),
  'wp-wave-lava': waves({ base: ['#1a0204', '#4a0a06'], layers: ['#a31d0a', '#7a1006', '#4a0804'], glow: '#ffb347' }),

  // Land
  'wp-mountain-alpine': mountains({ sky: ['#2b2a63', '#7a4a8a', '#ffa070'], ridges: ['#4a4a7a', '#33336a', '#1f1f4d'], orb: '#ffe0a0', mist: '#ffffff' }),
  'wp-mountain-desert': mountains({ sky: ['#3a1230', '#c2503a', '#ffb060'], ridges: ['#7a2e2e', '#5a2024', '#3a1218'], orb: '#ffd9a0', mist: '#ffc9a0' }),
  'wp-mountain-arctic': mountains({ sky: ['#020b1c', '#0b2a4a'], ridges: ['#2a5a7a', '#1a4060', '#0d2840'], stars: true, mist: '#bfe9ff', snow: '#e8f6ff' }),

  // Things that glow
  'wp-fireflies': glowing('fireflies'),
  'wp-jellyfish': glowing('jellyfish'),
  'wp-plankton': glowing('plankton'),

  // Falling code
  'wp-matrix': code({ chars: '0123456789ABCDEF<>/\\|=+*', base: ['#000a04', '#001a0a'], head: '#d6ffd6', trail: '#00ff55' }),
  'wp-cipher': code({ chars: '01', base: ['#00040f', '#020a24'], head: '#d6ecff', trail: '#2f7bff', size: 18 }),
  'wp-redalert': code({ chars: '!?#%&@01', base: ['#0f0000', '#240404'], head: '#ffd6d6', trail: '#ff2a2a', speed: 1.5 }),
  'wp-goldcode': code({ chars: '$¥€£¢0123456789', base: ['#0e0a00', '#1f1600'], head: '#fff3b0', trail: '#ffc21a' }),
  'wp-glitchpink': code({ chars: '01#<>%$', base: ['#0e0214', '#1f0430'], head: '#ffd6f4', trail: '#ff4fd8', glitch: { a: '#4fffe0', b: '#ff4fd8' } }),

  // Retro grids
  'wp-synth': retroGrid({ sky: ['#1a0536', '#5a1a7a', '#ff4f9a'], floor: ['#12002a', '#2a0050'], grid: '#ff4fd8', sun: { top: '#ffe27a', bottom: '#ff4f9a' }, ridge: '#2a0a4a', stars: true }),
  'wp-vapor': retroGrid({ sky: ['#2a1a6b', '#b04fb8', '#ff9ad0'], floor: ['#2a1060', '#4a1a8a'], grid: '#6ffff0', sun: { top: '#ff9ad0', bottom: '#ffe29a' }, ridge: '#3b1a7a' }),
  'wp-tron': retroGrid({ sky: ['#000308', '#00122a'], floor: ['#000a14', '#001a2e'], grid: '#2fd8ff' }),
  'wp-grid-orange': retroGrid({ sky: ['#0e0210', '#3a0a1a', '#ff7a1a'], floor: ['#100208', '#2a0a10'], grid: '#ff9a1a', sun: { top: '#ffd23d', bottom: '#ff5a1a' }, ridge: '#1a0510' }),

  // Weather
  'wp-storm': storm({ base: ['#0b1220', '#1b2a40'], cloud: '#445670', rain: '#b4d2ff', drops: 220, lightning: true }),
  'wp-monsoon': storm({ base: ['#062018', '#0d3a33'], cloud: '#2f7a6e', rain: '#b4f5e0', drops: 420, ripples: true }),
}
