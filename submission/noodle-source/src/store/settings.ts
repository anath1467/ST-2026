import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export type Theme = 'night' | 'day'
export type MotionPref = 'auto' | 'on' | 'off'
export type TextSize = 'normal' | 'large' | 'xlarge'
/** The reading and display aids in Settings. They are applied to the page by lib/accessibility.ts. */
export interface Accessibility {
  textSize: TextSize
  /** More space between letters, words and lines. */
  wideSpacing: boolean
  /** A thick outline on whatever has the keyboard focus. */
  strongFocus: boolean
  /** Buttons and form fields at least 44px tall. */
  largeTargets: boolean
  /** Cards and bars drawn solid, with no see-through glass. */
  solidBackgrounds: boolean
}
export const DEFAULT_ACCESSIBILITY: Accessibility = { textSize: 'normal', wideSpacing: false, strongFocus: false, largeTargets: false, solidBackgrounds: false }
/** The free Japanese scenes, 'none', or the id of a wallpaper bought in the shop (see cosmeticData.ts). */
export type WallpaperId = string

interface Settings {
  soundOn: boolean
  theme: Theme
  /** On by default. Auto follows the device's reduced motion setting. */
  motion: MotionPref
  /** Dyslexia-friendly reading: the OpenDyslexic font and looser spacing. */
  dyslexia: boolean
  a11y: Accessibility
  /** The personal tutor speaks up on its own when the student's working is heading the wrong way. */
  tutorWatch: boolean
  /** Showdown avatar id. */
  avatar: string
  wallpaper: WallpaperId
  /** The sound pack in use: 'classic' or the id of one bought in the shop. Unowned packs are ignored when playing. */
  soundPack: string
  /** The store theme in use: 'classic' or the id of one bought in the shop. Unowned themes are ignored when drawing. */
  skin: string
  /** A wallpaper being tried on before buying. Never saved, so a reload goes back to the real one. */
  preview: WallpaperId | null
  /** A theme being tried on before buying. Never saved either. */
  skinPreview: string | null
  setWallpaper(wallpaper: WallpaperId): void
  setPreview(preview: WallpaperId | null): void
  setSkin(skin: string): void
  setSkinPreview(skinPreview: string | null): void
  setSoundPack(soundPack: string): void
  toggleSound(): void
  setAvatar(avatar: string): void
  setTheme(theme: Theme): void
  setMotion(motion: MotionPref): void
  setDyslexia(dyslexia: boolean): void
  setAccessibility(patch: Partial<Accessibility>): void
  setTutorWatch(on: boolean): void
}

export const useSettings = create<Settings>()(
  persist(
    (set) => ({
      soundOn: true,
      theme: 'night',
      motion: 'on',
      dyslexia: false,
      a11y: DEFAULT_ACCESSIBILITY,
      tutorWatch: true,
      avatar: 'neko',
      wallpaper: 'city',
      soundPack: 'classic',
      skin: 'classic',
      preview: null,
      skinPreview: null,
      setSoundPack: (soundPack) => set({ soundPack }),
      setSkin: (skin) => set({ skin, skinPreview: null }),
      setSkinPreview: (skinPreview) => set({ skinPreview }),
      setWallpaper: (wallpaper) => set({ wallpaper, preview: null }),
      setPreview: (preview) => set({ preview }),
      setAvatar: (avatar) => set({ avatar }),
      toggleSound: () => set((s) => ({ soundOn: !s.soundOn })),
      setTheme: (theme) => set({ theme }),
      setMotion: (motion) => set({ motion }),
      setDyslexia: (dyslexia) => set({ dyslexia }),
      setTutorWatch: (tutorWatch) => set({ tutorWatch }),
      setAccessibility: (patch) => set((s) => ({ a11y: { ...s.a11y, ...patch } })),
    }),
    {
      name: 'noodle:settings',
      // Version 1: animations became on by default. 'auto' used to be the default, so a saved 'auto' is moved to
      // 'on' once; anyone who wants the device setting can pick it again in Settings.
      version: 1,
      migrate: (saved) => {
        const settings = (saved ?? {}) as Partial<Settings>
        return { ...settings, motion: settings.motion === 'auto' || !settings.motion ? 'on' : settings.motion } as Settings
      },
      partialize: ({ preview: _preview, skinPreview: _skinPreview, ...saved }) => saved,
    },
  ),
)
