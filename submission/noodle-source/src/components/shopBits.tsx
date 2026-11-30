import { useEffect, useRef } from 'react'
import type { Rarity } from '../lib/cosmeticData'
import { SHOP_SCENES } from './wallpapers/shop'

/** How each rarity is labelled and coloured. The label is always shown, so colour is never the only cue. */
export const RARITY: Record<Rarity, { label: string; text: string }> = {
  common: { label: 'Common', text: 'text-soft' },
  uncommon: { label: 'Uncommon', text: 'text-good' },
  rare: { label: 'Rare', text: 'text-sky' },
  epic: { label: 'Epic', text: 'text-sakura' },
  legendary: { label: 'Legendary', text: 'text-lantern' },
}

/** One still frame of a shop wallpaper, drawn small. Skipped quietly if the browser cannot make a canvas. */
export function WallpaperThumb({ id, className = 'h-24 w-full' }: { id: string; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext('2d')
    const factory = SHOP_SCENES[id]
    if (!canvas || !ctx || !factory) return
    try {
      const w = 220
      const h = 130
      canvas.width = w
      canvas.height = h
      const scene = factory(ctx, true)
      scene.resize(w, h, 1)
      scene.draw(0, 0)
      // A few steps on, so scenes that start empty (rain, meteors) show something.
      for (let i = 1; i <= 30; i++) scene.draw(0.05, i * 50)
    } catch {
      // The card still works without its picture.
    }
  }, [id])
  return <canvas ref={ref} aria-hidden className={`${className} rounded-small border-2 border-line bg-surface-2`} />
}

/**
 * A live sample of a theme: a bar, a card, two buttons and a chip, drawn by the same rules as the app. The
 * sample carries its own data-skin, so the theme's colours and shapes apply to it alone.
 */
export function ThemeSample({ id, mode, className = '' }: { id: string; mode: 'night' | 'day'; className?: string }) {
  return (
    <div className={`skin-preview overflow-hidden rounded-control border-(length:--bw) border-line ${className}`} data-skin={id} data-theme={mode} aria-hidden>
      <div className="app-header flex items-center gap-2 border-b-(length:--bw) border-line px-3 py-2">
        <span className="size-4 shrink-0 rounded-full border-(length:--bw) border-line bg-broth" />
        <span className="font-display text-sm leading-none">Noodle</span>
        <span className="ml-auto flex items-center gap-1.5">
          <span className="h-1.5 w-5 rounded-full bg-text" />
          <span className="h-1.5 w-5 rounded-full bg-soft" />
          <span className="h-1.5 w-5 rounded-full bg-soft" />
        </span>
      </div>
      <div className="flex flex-col gap-2.5 p-3">
        <div className="panel p-2.5">
          <p className="font-display text-base leading-tight">Study set</p>
          <p className="text-xs text-soft">12 cards, 50 XP today</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <span className="inline-flex items-center rounded-control border-(length:--bw) border-line bg-broth px-3 py-1 text-xs font-extrabold text-on-accent shadow-(--sh-lift-m)">Study</span>
            <span className="inline-flex items-center rounded-control border-(length:--bw) border-line bg-sky px-3 py-1 text-xs font-extrabold text-on-accent shadow-(--sh-lift-m)">Quiz</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-full border-(length:--bw) border-line bg-surface-2 px-2.5 py-0.5 text-xs font-extrabold">Chip</span>
          <span className="rounded-full border-(length:--bw) border-line bg-good-soft px-2.5 py-0.5 text-xs font-extrabold">Done</span>
          <span className="text-xs font-extrabold text-accent-text">Link</span>
        </div>
      </div>
    </div>
  )
}
