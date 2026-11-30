import { useEffect, useMemo, useRef } from 'react'
import { createPortal } from 'react-dom'
import { COSMETIC_BY_ID } from '../lib/cosmeticData'
import { useApp } from '../store/app'
import { useSettings, type WallpaperId } from '../store/settings'
import { CityRain } from './CityRain'
import type { Scene, SceneFactory } from './wallpapers/common'
import { fujiScene } from './wallpapers/fuji'
import { koi } from './wallpapers/koi'
import { lanterns } from './wallpapers/lanterns'
import { sakura } from './wallpapers/sakura'
import { SHOP_SCENES } from './wallpapers/shop'

export interface WallpaperInfo {
  id: WallpaperId
  label: string
  hint: string
}

/** The free wallpapers, which everyone has. The rest are bought in the wardrobe. */
export const WALLPAPERS: WallpaperInfo[] = [
  { id: 'city', label: 'Neon city', hint: 'Rainy Tokyo skyline with flickering signs' },
  { id: 'sakura', label: 'Cherry blossoms', hint: 'Sakura trees with petals drifting down' },
  { id: 'fuji', label: 'Fuji and torii', hint: 'Mount Fuji, a torii gate, mist and cranes' },
  { id: 'koi', label: 'Koi pond', hint: 'Koi swimming among lily pads' },
  { id: 'lanterns', label: 'Sky lanterns', hint: 'A festival night with rising lanterns' },
  { id: 'none', label: 'Plain', hint: 'No animated wallpaper' },
]

const SCENES: Record<WallpaperId, SceneFactory> = { sakura, fuji: fujiScene, koi, lanterns, ...SHOP_SCENES }

/** Whether an id is a shop wallpaper, so it needs to be owned. */
export const isShopWallpaper = (id: WallpaperId) => COSMETIC_BY_ID[id]?.slot === 'wallpaper'

/** Every wallpaper this player can use: the free ones, then the ones they have bought. */
export function useWallpapers(): WallpaperInfo[] {
  const owned = useApp((s) => s.profile?.ownedCosmetics)
  return useMemo(
    () => [
      ...WALLPAPERS,
      ...(owned ?? []).filter(isShopWallpaper).map((id) => ({ id, label: COSMETIC_BY_ID[id].name, hint: 'A wallpaper you bought' })),
    ],
    [owned],
  )
}

const isNight = () => document.documentElement.dataset.theme !== 'day'

/** The animated background behind the whole app, chosen in Settings. */
export function Wallpaper() {
  const chosen = useSettings((s) => s.wallpaper)
  const preview = useSettings((s) => s.preview)
  const profile = useApp((s) => s.profile)
  // A bought wallpaper is only shown to someone who owns it, unless they are trying it on. Before the profile
  // has loaded the saved choice is shown, so the page does not flash a different scene.
  const id = preview ?? (isShopWallpaper(chosen) && profile && !profile.ownedCosmetics.includes(chosen) ? 'city' : chosen)
  if (id === 'none') return null
  if (id === 'city') return <CityRain />
  return <SceneCanvas key={id} id={id} />
}

export function SceneCanvas({ id }: { id: WallpaperId }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const factory = SCENES[id]
    if (!factory) return
    const canvas = ref.current!
    const ctx = canvas.getContext('2d')!
    const reduced = () => document.documentElement.dataset.motion === 'reduce'
    let w = 0
    let h = 0
    let dpr = 1
    let scene: Scene = factory(ctx, isNight())
    let frame = 0
    let last = performance.now()

    function paint(dt: number, t: number) {
      ctx.clearRect(0, 0, w, h)
      scene.draw(dt, t)
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5)
      w = window.innerWidth
      h = window.innerHeight
      canvas.width = w * dpr
      canvas.height = h * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      scene.resize(w, h, dpr)
      if (reduced() || document.hidden) paint(0, 0)
    }

    function tick(now: number) {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      paint(dt, now)
      frame = requestAnimationFrame(tick)
    }

    function start() {
      cancelAnimationFrame(frame)
      // Reduced motion, or a hidden tab: show one still frame instead of animating.
      if (reduced() || document.hidden) return paint(0, 0)
      last = performance.now()
      frame = requestAnimationFrame(tick)
    }

    const watch = new MutationObserver((changes) => {
      if (changes.some((c) => c.attributeName === 'data-theme')) {
        scene = factory(ctx, isNight())
        scene.resize(w, h, dpr)
      }
      start()
    })
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-motion'] })

    resize()
    start()
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', start)
    return () => {
      cancelAnimationFrame(frame)
      watch.disconnect()
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', start)
    }
  }, [id])

  return createPortal(<canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 z-0 size-full" />, document.body)
}
