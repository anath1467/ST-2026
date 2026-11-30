import { MotionConfig } from 'motion/react'
import { Suspense, useEffect } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { AppShell } from './components/AppShell'
import { RequireReady } from './components/RequireReady'
import { DialogHost } from './components/Dialog'
import { Toaster } from './components/Toaster'
import { Wallpaper } from './components/Wallpaper'
import { Admin } from './pages/Admin'
import { BowlPage } from './pages/BowlPage'
import { CustomisePage } from './pages/CustomisePage'
import { SettingsPage } from './pages/SettingsPage'
import { Sounds } from './pages/Sounds'
import { Themes } from './pages/Themes'
import { Wallpapers } from './pages/Wallpapers'
import { Wardrobe } from './pages/Wardrobe'
import { SocialPage } from './pages/SocialPage'
import { FusePage } from './pages/FusePage'
import { Home } from './pages/Home'
import { JoinRoom } from './pages/JoinRoom'
import { Landing } from './pages/Landing'
import { NewSet } from './pages/NewSet'
import { NotFound } from './pages/NotFound'
import { Play } from './pages/Play'
import { Room } from './pages/Room'
import { SavedRoomPage } from './pages/SavedRoom'
import { SetPage } from './pages/SetPage'
import { Slides } from './pages/Slides'
import { Teach } from './pages/Teach'
import { Showdown } from './pages/Showdown'
import { lazyWithReload } from './lib/lazyPage'
import { COSMETIC_BY_ID, DEFAULT_SKIN } from './lib/cosmeticData'
import { resolveSkin } from './lib/cosmetics'
import { applyAccessibility } from './lib/accessibility'
import { applyDyslexia } from './lib/dyslexia'
import { useReduceMotion } from './lib/motionPref'
import { syncAccount } from './lib/accountSync'
import { watchTemporarySets } from './lib/temporary'
import { useApp } from './store/app'
import { useSettings } from './store/settings'

// The cheat sheet maker brings KaTeX, which is large, so it loads only when opened.
const Tutor = lazyWithReload(() => import('./pages/Tutor').then((m) => ({ default: m.Tutor })))
const TutorStart = lazyWithReload(() => import('./pages/TutorStart').then((m) => ({ default: m.TutorStart })))
const ExamPaper = lazyWithReload(() => import('./pages/ExamPaper').then((m) => ({ default: m.ExamPaper })))
const Cheatsheet = lazyWithReload(() => import('./pages/Cheatsheet').then((m) => ({ default: m.Cheatsheet })))

const router = createBrowserRouter([
  { path: '/', element: <Landing /> },
  {
    path: '/app',
    element: (
      <RequireReady>
        <AppShell />
      </RequireReady>
    ),
    children: [
      { index: true, element: <Home /> },
      { path: 'new', element: <NewSet /> },
      { path: 'fuse', element: <FusePage /> },
      { path: 'set/:setId', element: <SetPage /> },
      { path: 'set/:setId/play/:mode', element: <Play /> },
      { path: 'set/:setId/slides', element: <Slides /> },
      { path: 'set/:setId/teach', element: <Teach /> },
      {
        path: 'set/:setId/cheatsheet',
        element: (
          <Suspense fallback={<div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />}>
            <Cheatsheet />
          </Suspense>
        ),
      },
      {
        path: 'set/:setId/paper',
        element: (
          <Suspense fallback={<div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />}>
            <ExamPaper />
          </Suspense>
        ),
      },
      {
        path: 'set/:setId/tutor',
        element: (
          <Suspense fallback={<div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />}>
            <TutorStart />
          </Suspense>
        ),
      },
      {
        path: 'set/:setId/tutor/:boardId',
        element: (
          <Suspense fallback={<div className="h-64 animate-pulse rounded-panel bg-surface" aria-label="Loading" />}>
            <Tutor />
          </Suspense>
        ),
      },
      { path: 'room/:roomId', element: <Room /> },
      { path: 'saved/:roomId', element: <SavedRoomPage /> },
      { path: 'join', element: <JoinRoom /> },
      { path: 'join/:code', element: <JoinRoom /> },
      { path: 'showdown', element: <Showdown /> },
      { path: 'social', element: <SocialPage /> },
      // The old addresses of the two pages that Social replaced.
      { path: 'friends', element: <Navigate to="/app/social" replace /> },
      { path: 'groups', element: <Navigate to="/app/social?tab=groups" replace /> },
      { path: 'bowl', element: <BowlPage /> },
      { path: 'customise', element: <CustomisePage /> },
      { path: 'wardrobe', element: <Wardrobe /> },
      { path: 'wallpapers', element: <Wallpapers /> },
      { path: 'sounds', element: <Sounds /> },
      { path: 'themes', element: <Themes /> },
      { path: 'settings', element: <SettingsPage /> },
      // Only the account on the 'admin' list sees anything here; everyone else is sent back to the app.
      { path: 'admin', element: <Admin /> },
    ],
  },
  { path: '*', element: <NotFound /> },
])

export function App() {
  const theme = useSettings((s) => s.theme)
  const skin = useSettings((s) => s.skin)
  const skinPreview = useSettings((s) => s.skinPreview)
  const owned = useApp((s) => s.profile?.ownedCosmetics)
  const ready = useApp((s) => s.status === 'ready')
  const dyslexia = useSettings((s) => s.dyslexia)
  const a11y = useSettings((s) => s.a11y)
  const boot = useApp((s) => s.boot)
  const reduce = useReduceMotion()

  // CSS animations and the rain read this; Motion reads MotionConfig below.
  useEffect(() => {
    document.documentElement.dataset.motion = reduce ? 'reduce' : 'full'
  }, [reduce])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'night' ? '#171A38' : '#FFF9D2')
  }, [theme])

  // The store theme. A theme being tried on shows as it is. A saved one needs to be owned, but what is owned is
  // not known until the account has loaded, so until then it is shown as saved to avoid a flash of Classic.
  useEffect(() => {
    const tryingOn = skinPreview && (skinPreview === DEFAULT_SKIN || COSMETIC_BY_ID[skinPreview]?.slot === 'skin') ? skinPreview : null
    document.documentElement.dataset.skin = tryingOn ?? (ready ? resolveSkin(skin, owned ?? []) : skin)
  }, [skin, skinPreview, owned, ready])

  useEffect(() => {
    applyDyslexia(dyslexia)
  }, [dyslexia])

  useEffect(() => {
    applyAccessibility(a11y)
  }, [a11y])

  useEffect(() => {
    void boot()
  }, [boot])

  // Sets made with "delete when I leave" are cleaned up once the tab that made them is gone.
  const status = useApp((s) => s.status)
  const repo = useApp((s) => s.repo)
  useEffect(() => (status === 'ready' ? watchTemporarySets(repo) : undefined), [status, repo])
  // Whatever was uploaded or made on another device is on the account, and what this device has is sent up. Opening a record brings it over.
  useEffect(() => {
    if (status === 'ready' && repo.kind === 'supabase') void syncAccount()
  }, [status, repo])

  return (
    <MotionConfig reducedMotion={reduce ? 'always' : 'never'}>
      <Wallpaper />
      <RouterProvider router={router} />
      <Toaster />
      <DialogHost />
    </MotionConfig>
  )
}
