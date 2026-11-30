import { Eye, EyeSlash, Fire, FlowerLotus, GearSix, House, Moon, PauseCircle, SlidersHorizontal, Sparkle, SpeakerHigh, SpeakerSlash, Sun, Trophy, UserCircle, Users } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { arrival, dismiss, tactile } from '../lib/motion'
import { pageHeading, pageTitle } from '../lib/accessibility'
import { useReduceMotion } from '../lib/motionPref'
import { levelProgress, liveStreak, studiedToday } from '../lib/progress'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'
import { LogoLink } from './Logo'
import { SkipLink } from './SkipLink'
import { MiniPill, MusicPlayer } from './MusicPlayer'
import { GiftDialog } from './WelcomePopup'
import { LiveInvites } from './LiveInvites'
import { useWallpapers } from './Wallpaper'

const NAV = [
  { to: '/app', label: 'Home', icon: House, end: true },
  { to: '/app/showdown', label: 'Showdown', icon: Trophy, end: false },
  { to: '/app/social', label: 'Social', icon: Users, end: false },
  { to: '/app/customise', label: 'Customise', icon: UserCircle, end: false, also: ['/app/bowl', '/app/wardrobe', '/app/wallpapers', '/app/sounds', '/app/themes'] },
  { to: '/app/settings', label: 'Settings', icon: GearSix, end: false },
]

export function StreakBadge() {
  const profile = useApp((s) => s.profile)
  if (!profile) return null
  const streak = liveStreak(profile)
  const lit = studiedToday(profile)
  return (
    <span
      className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 font-display text-lg"
      title={lit ? `Streak: ${streak} days. You studied today.` : `Streak: ${streak} days. Study today to keep it.`}
    >
      <Fire weight="fill" className={lit ? 'text-lantern' : 'text-soft'} size={20} aria-hidden />
      <span className="tabular">{streak}</span>
      <span className="sr-only">day streak</span>
    </span>
  )
}

export function LevelBadge() {
  const profile = useApp((s) => s.profile)
  if (!profile) return null
  const { level, ratio } = levelProgress(profile.xp)
  return (
    <span className="inline-flex min-h-10 items-center gap-2 rounded-full border-(length:--bw) border-line bg-surface py-1 pl-1 pr-3" title={`${profile.xp} XP total`}>
      <span className="grid size-7 place-items-center rounded-full bg-broth font-display text-sm text-on-accent">{level}</span>
      <span className="hidden h-2.5 w-10 overflow-hidden rounded-full bg-surface-2 sm:block" aria-hidden>
        <motion.span className="block h-full origin-left rounded-full bg-broth" initial={false} animate={{ scaleX: ratio }} transition={arrival} />
      </span>
      <span className="font-display text-sm tabular sm:hidden">{profile.xp} XP</span>
      <span className="sr-only">Level {level}</span>
    </span>
  )
}

function IconToggle({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="grid size-10 shrink-0 place-items-center rounded-full border-(length:--bw) border-line bg-surface text-text transition-colors hover:bg-surface-2 max-[339px]:size-9">
      {children}
    </button>
  )
}

/** Phones have no room for a row of round buttons, so the small ones live in this menu. */
function PhoneMenu({ onHide }: { onHide: () => void }) {
  const { theme, setTheme, wallpaper, setWallpaper, soundOn, toggleSound, setMotion } = useSettings()
  const wallpapers = useWallpapers()
  const still = useReduceMotion()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const current = wallpapers.find((w) => w.id === wallpaper) ?? wallpapers[0]
  const next = wallpapers[(wallpapers.indexOf(current) + 1) % wallpapers.length]

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const row = 'flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left font-bold transition-colors hover:bg-surface-2'
  return (
    <div ref={box} className="relative 2xl:hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label="Light or dark, wallpaper, sound and animations"
        title="Light or dark, wallpaper, sound and animations"
        aria-expanded={open}
        aria-haspopup="true"
        className={`grid size-10 place-items-center rounded-full border-(length:--bw) border-line text-text transition-colors hover:bg-surface-2 max-[339px]:size-9 ${open ? 'bg-surface-2' : 'bg-surface'}`}
      >
        <SlidersHorizontal size={18} weight="bold" />
      </button>
      <AnimatePresence initial={false}>
      {open && (
        <motion.div initial={{ opacity: 0, y: still ? 0 : -8, scale: still ? 1 : 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: still ? 0 : -4, transition: dismiss }} transition={arrival} style={{ transformOrigin: 'top right' }} className="panel absolute right-0 top-12 z-40 flex w-64 flex-col p-1.5" role="group" aria-label="Light or dark, wallpaper, sound and animations">
          <button type="button" className={row} onClick={() => setTheme(theme === 'night' ? 'day' : 'night')}>
            {theme === 'night' ? <Moon size={22} weight="bold" aria-hidden /> : <Sun size={22} weight="bold" aria-hidden />}
            <span className="flex-1">Light or dark</span>
            <span className="text-sm font-semibold text-soft">{theme === 'night' ? 'Night' : 'Day'}</span>
          </button>
          <button type="button" className={row} onClick={() => setWallpaper(next.id)}>
            <FlowerLotus size={22} weight="bold" aria-hidden />
            <span className="flex-1">Wallpaper</span>
            <span className="text-sm font-semibold text-soft">{current.label}</span>
          </button>
          <button
            type="button"
            className={row}
            onClick={() => {
              setOpen(false)
              onHide()
            }}
          >
            <EyeSlash size={22} weight="bold" aria-hidden />
            <span className="flex-1">Hide everything</span>
            <span className="text-sm font-semibold text-soft">See the wallpaper</span>
          </button>
          <button type="button" className={row} onClick={toggleSound} aria-pressed={soundOn}>
            {soundOn ? <SpeakerHigh size={22} weight="bold" aria-hidden /> : <SpeakerSlash size={22} weight="bold" aria-hidden />}
            <span className="flex-1">Sound effects</span>
            <span className="text-sm font-semibold text-soft">{soundOn ? 'On' : 'Off'}</span>
          </button>
          <button type="button" className={row} onClick={() => setMotion(still ? 'on' : 'off')} aria-pressed={!still}>
            {still ? <PauseCircle size={22} weight="bold" aria-hidden /> : <Sparkle size={22} weight="bold" aria-hidden />}
            <span className="flex-1">Animations</span>
            <span className="text-sm font-semibold text-soft">{still ? 'Off' : 'On'}</span>
          </button>
        </motion.div>
      )}
      </AnimatePresence>
    </div>
  )
}

export function AppShell() {
  const { soundOn, toggleSound, theme, setTheme, setMotion, wallpaper, setWallpaper } = useSettings()
  const wallpapers = useWallpapers()
  const currentWallpaper = wallpapers.find((w) => w.id === wallpaper) ?? wallpapers[0]
  const nextWallpaper = wallpapers[(wallpapers.indexOf(currentWallpaper) + 1) % wallpapers.length]
  const still = useReduceMotion()
  const notice = useApp((s) => s.notice)
  const { pathname } = useLocation()
  // Hides the whole interface so the wallpaper can be seen. It is only faded, never unmounted, so music keeps playing.
  const [clean, setClean] = useState(false)
  const restore = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!clean) return
    restore.current?.focus()
    // The page underneath is invisible, so its scrollbar would only be a stray stripe.
    const before = document.documentElement.style.overflow
    document.documentElement.style.overflow = 'hidden'
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setClean(false)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('keydown', esc)
      document.documentElement.style.overflow = before
    }
  }, [clean])
  // A page change is silent to a screen reader, so the tab title follows the page's heading and it is read out.
  // Pages that load their content late are looked at again a moment later.
  const [announced, setAnnounced] = useState('')
  useEffect(() => {
    const name = () => {
      const heading = pageHeading()
      document.title = pageTitle(heading)
      setAnnounced(heading)
      return heading
    }
    const first = window.setTimeout(() => name() || window.setTimeout(name, 900), 150)
    return () => window.clearTimeout(first)
  }, [pathname])
  // Pages that belong to a tab keep it lit, like the bowl and wardrobe under Customise.
  const within = (paths?: string[]) => !!paths?.some((p) => pathname === p || pathname.startsWith(`${p}/`))

  return (
    <>
    <div inert={clean} aria-hidden={clean} className={`min-h-dvh pb-24 md:pb-10 ${still ? '' : 'transition-opacity duration-300'} ${clean ? 'pointer-events-none opacity-0' : ''}`}>
      <SkipLink />
      <header className="app-header sticky top-0 z-30 border-b-(length:--bw) border-line">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-2 sm:gap-4 sm:px-4 2xl:max-w-[90rem]">
          <span className="shrink-0"><LogoLink /></span>
          <nav className="ml-2 hidden shrink-0 items-center gap-0.5 md:flex lg:ml-4 lg:gap-1" aria-label="Main">
            {NAV.map(({ to, label, end, also, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                title={label}
                className={({ isActive }) => `relative isolate inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-2 font-extrabold transition-colors xl:px-4 ${isActive || within(also) ? 'text-text' : 'text-soft hover:text-text'}`}
              >
                {({ isActive }) => (
                  <>
                    {(isActive || within(also)) && <motion.span layoutId="nav-pill" className="absolute inset-0 -z-10 rounded-full bg-surface-2" transition={still ? { duration: 0 } : tactile} />}
                    <Icon size={20} weight="bold" className="xl:hidden" aria-hidden />
                    <span className="max-xl:sr-only">{label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
            <StreakBadge />
            <span className="max-[399px]:hidden md:max-xl:hidden"><LevelBadge /></span>
            <MiniPill />
            <PhoneMenu onHide={() => setClean(true)} />
            <span className="hidden 2xl:contents">
              <IconToggle label="Hide everything to see the wallpaper" onClick={() => setClean(true)}>
                <EyeSlash size={18} weight="bold" />
              </IconToggle>
              <IconToggle label={soundOn ? 'Mute sounds' : 'Turn sounds on'} onClick={toggleSound}>
                {soundOn ? <SpeakerHigh size={18} weight="bold" /> : <SpeakerSlash size={18} weight="bold" />}
              </IconToggle>
              <IconToggle label={still ? 'Turn animations on' : 'Turn animations off'} onClick={() => setMotion(still ? 'on' : 'off')}>
                {still ? <PauseCircle size={18} weight="bold" /> : <Sparkle size={18} weight="bold" />}
              </IconToggle>
              <IconToggle label={`Wallpaper: ${currentWallpaper.label}. Switch to ${nextWallpaper.label}`} onClick={() => setWallpaper(nextWallpaper.id)}>
                <FlowerLotus size={18} weight="bold" />
              </IconToggle>
              <IconToggle label={theme === 'night' ? 'Switch to day theme' : 'Switch to night theme'} onClick={() => setTheme(theme === 'night' ? 'day' : 'night')}>
                {theme === 'night' ? <Sun size={18} weight="bold" /> : <Moon size={18} weight="bold" />}
              </IconToggle>
            </span>
          </div>
        </div>
      </header>

      {notice && (
        <p className="mx-auto mt-4 max-w-6xl px-4 text-sm text-soft" role="status">
          {notice}
        </p>
      )}

      <p className="sr-only" role="status" aria-live="polite">
        {announced}
      </p>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pt-6 outline-none md:pt-10">
        {/* Friends inviting you into a lecture room or a Showdown, on every page so a live quiz is not missed. */}
        <LiveInvites />
        <motion.div key={pathname} initial={{ opacity: 0, y: still ? 0 : 10 }} animate={{ opacity: 1, y: 0 }} transition={still ? { duration: 0.12 } : arrival}>
          <Outlet />
        </motion.div>
      </main>

      <MusicPlayer />
      <GiftDialog />

      <nav className="app-tabbar fixed inset-x-0 bottom-0 z-30 border-t-(length:--bw) border-line pb-[env(safe-area-inset-bottom)] md:hidden" aria-label="Main">
        <div className="mx-auto grid max-w-lg grid-cols-[repeat(5,minmax(0,1fr))]">
          {NAV.map(({ to, label, icon: Icon, end, also }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => `relative isolate flex flex-col items-center gap-0.5 py-2.5 text-xs font-extrabold ${isActive || within(also) ? 'text-accent-text' : 'text-soft'}`}
            >
              {({ isActive }) => (
                <>
                  {(isActive || within(also)) && <motion.span layoutId="mobile-nav-pill" className="absolute inset-x-1 inset-y-1 -z-10 rounded-control bg-surface-2" transition={still ? { duration: 0 } : tactile} />}
                  <Icon size={26} weight={isActive || within(also) ? 'fill' : 'bold'} aria-hidden />
                  {label}
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>

    {clean && (
      <button
        ref={restore}
        type="button"
        onClick={() => setClean(false)}
        aria-label="Show the app again"
        title="Show the app again (Esc)"
        className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-50 inline-flex min-h-11 items-center gap-2 rounded-full border-(length:--bw) border-line bg-surface/80 px-4 font-extrabold opacity-50 shadow-(--sh-offset-s) backdrop-blur-sm transition-opacity hover:opacity-100 focus-visible:opacity-100"
      >
        <Eye size={20} weight="bold" aria-hidden />
        Show app
      </button>
    )}
    </>
  )
}
