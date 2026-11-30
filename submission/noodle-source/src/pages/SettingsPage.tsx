import { ChartBar, Eye, GoogleLogo } from '@phosphor-icons/react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/Button'
import { Chip, ChipGroup } from '../components/Chip'
import { RedeemCode } from '../components/RedeemCode'
import { useWallpapers } from '../components/Wallpaper'
import { INTERESTS } from '../components/StillTangled'
import { toast } from '../components/Toaster'
import { useFeature } from '../lib/access'
import { supabase } from '../lib/supabase'
import { googleAuthError, googleAuthUrl } from '../lib/googleAuth'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'

/** New cloud profiles start with this generated name until the player picks one. */
function hasGeneratedName(name: string): boolean {
  return /^Noodler(?: [0-9A-F]{4})?$/.test(name)
}

function AccountSection() {
  const account = useApp((s) => s.account)
  const [busy, setBusy] = useState<'link' | 'signin' | 'signout' | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!supabase) {
    return <p className="text-soft">Your settings and progress are saved in this browser. Google sign-in is not set up yet.</p>
  }

  async function signOut() {
    setBusy('signout')
    setError(null)
    try {
      const { error } = await supabase!.auth.signOut()
      if (error) throw error
      window.location.assign('/app/settings')
    } catch {
      setError('Could not sign out. Please try again.')
      setBusy(null)
    }
  }

  if (account?.kind === 'supabase' && !account.isAnonymous) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          Signed in as <strong>{account.email}</strong>. Progress syncs across devices.
        </p>
        <Button variant="plain" size="sm" disabled={busy !== null} onClick={signOut}>
          {busy ? 'Signing out…' : 'Sign out'}
        </Button>
        {error && <p role="alert" className="w-full text-sm text-bad">{error}</p>}
      </div>
    )
  }

  async function runGoogle(kind: 'link' | 'signin') {
    if (busy) return
    setBusy(kind)
    setError(null)
    try {
      window.location.assign(await googleAuthUrl(kind, window.location.origin))
    } catch (err) {
      setError(googleAuthError(err))
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-soft">{account?.kind === 'supabase'
        ? 'You are playing as a guest. Connect Google to keep this progress and use it on other devices.'
        : 'Your progress is saved in this browser. You can sign in to open a cloud account; browser-only progress will not transfer.'}</p>
      <div className="flex flex-wrap gap-3">
        {account?.kind === 'supabase' && <Button className="max-w-full" style={{ whiteSpace: 'normal' }} disabled={busy !== null} icon={<GoogleLogo size={20} weight="bold" aria-hidden />} onClick={() => runGoogle('link')}>
          {busy === 'link' ? 'Connecting…' : 'Save progress with Google'}
        </Button>}
        <Button variant="plain" className="max-w-full" style={{ whiteSpace: 'normal' }} disabled={busy !== null} icon={<GoogleLogo size={20} weight="bold" aria-hidden />} onClick={() => runGoogle('signin')}>
          {busy === 'signin' ? 'Connecting…' : 'Sign in with Google'}
        </Button>
      </div>
      {error && <p role="alert" className="rounded-xl border border-bad p-3 text-sm font-bold">{error}</p>}
      {account?.kind === 'supabase' && <p className="text-sm text-soft">Signing in opens your existing account without merging guest progress. Saving with Google keeps your current progress.</p>}
    </div>
  )
}

export function SettingsPage() {
  const profile = useApp((s) => s.profile)!
  const account = useApp((s) => s.account)
  const updateProfile = useApp((s) => s.updateProfile)
  const isAdmin = useFeature('admin') === true
  const { soundOn, toggleSound, theme, setTheme, wallpaper, setWallpaper, motion, setMotion, dyslexia, setDyslexia, a11y, setAccessibility } = useSettings()
  const wallpapers = useWallpapers()
  const [name, setName] = useState(profile.displayName)
  const [username, setUsername] = useState('')
  const [usernameError, setUsernameError] = useState<string | null>(null)
  const [savingUsername, setSavingUsername] = useState(false)
  const [finishedUsernameFor, setFinishedUsernameFor] = useState<string | null>(null)
  // While peeking, the settings fade away so the whole wallpaper can be seen.
  const [peek, setPeek] = useState(false)
  const needsUsername = account?.kind === 'supabase' && !account.isAnonymous
    && account.hasGoogleIdentity && !account.usernameChosen && finishedUsernameFor !== profile.id

  // A Google sign-in may replace the guest profile while Settings is mounted.
  useEffect(() => {
    setName(profile.displayName)
    setUsername(hasGeneratedName(profile.displayName) ? '' : profile.displayName)
    setUsernameError(null)
  }, [profile.id, profile.displayName])

  useEffect(() => {
    if (!peek) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setPeek(false)
    document.addEventListener('keydown', esc)
    return () => document.removeEventListener('keydown', esc)
  }, [peek])

  async function chooseUsername(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const chosen = username.trim().replace(/\s+/g, ' ')
    if (chosen.length < 2 || chosen.length > 30) {
      setUsernameError('Choose a name between 2 and 30 characters.')
      return
    }
    setSavingUsername(true)
    setUsernameError(null)
    try {
      await updateProfile({ displayName: chosen })
      const { error } = await supabase!.auth.updateUser({ data: { noodle_username_chosen: true } })
      if (error) throw error
      setName(chosen)
      setFinishedUsernameFor(profile.id)
      toast('Username saved.', 'good')
    } catch (err) {
      setUsernameError((err as Error).message || 'Could not finish saving your username. Please try again.')
    } finally {
      setSavingUsername(false)
    }
  }

  async function saveName() {
    const trimmed = name.trim().slice(0, 30)
    if (!trimmed || trimmed === profile.displayName) return
    try {
      await updateProfile({ displayName: trimmed })
      toast('Username saved.', 'good')
    } catch (err) {
      toast((err as Error).message, 'bad')
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <section
        className={`flex flex-col gap-6 transition-opacity duration-300 [&_.panel]:bg-[color-mix(in_srgb,var(--surface)_72%,transparent)] ${peek ? 'pointer-events-none opacity-0' : ''}`}
        aria-labelledby="settings-heading"
        aria-hidden={peek || undefined}
        inert={peek}
      >
        <h1 id="settings-heading" className="font-display text-4xl md:text-5xl">
          Settings
        </h1>
        <p className="text-soft">Preferences save automatically and are remembered when you return on this browser. Your name, daily goal and interests are saved with your progress.</p>
        {isAdmin && (
          <Link to="/app/admin" className="panel inline-flex w-fit items-center gap-2 px-4 py-3 font-extrabold hover:bg-surface-2">
            <ChartBar size={22} weight="duotone" aria-hidden /> AI usage and cost
          </Link>
        )}
        {needsUsername && (
          <form className="panel flex flex-col gap-4 border-sky bg-sky/10 p-6" onSubmit={chooseUsername} aria-labelledby="username-heading">
            <div>
              <h2 id="username-heading" className="font-display text-3xl">Choose your username</h2>
              <p className="mt-1 text-sm text-soft">Welcome to Noodle! This name appears on your bowl and leaderboard. You can change it later in Settings.</p>
            </div>
            <label className="flex flex-col gap-2">
              <span className="font-extrabold">Username</span>
              <input
                className="field"
                type="text"
                autoFocus
                autoComplete="nickname"
                maxLength={30}
                value={username}
                onChange={(event) => { setUsername(event.target.value); setUsernameError(null) }}
                aria-invalid={!!usernameError}
                aria-describedby={usernameError ? 'username-error' : undefined}
                placeholder="Your name in Noodle"
                required
              />
            </label>
            {usernameError && <p id="username-error" role="alert" className="text-sm font-bold text-bad">{usernameError}</p>}
            <Button type="submit" disabled={savingUsername} className="self-start">
              {savingUsername ? 'Saving…' : 'Save username'}
            </Button>
          </form>
        )}
        <div className="panel flex flex-col gap-6 p-6">
          {!needsUsername && <label className="flex flex-col gap-2">
            <span className="font-extrabold">Username</span>
            <input className="field" maxLength={30} value={name} onChange={(e) => setName(e.target.value)} onBlur={saveName} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
          </label>}

          <ChipGroup
            label="Daily goal"
            value={profile.dailyGoal}
            options={[30, 50, 100, 150].map((v) => ({ value: v, label: `${v} XP` }))}
            onChange={(dailyGoal) => void updateProfile({ dailyGoal }).catch((e: Error) => toast(e.message, 'bad'))}
          />

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-bold text-soft">Interests for Still Tangled analogies (up to 3)</legend>
            <div className="flex flex-wrap gap-2">
              {INTERESTS.map((i) => {
                const on = profile.interests.includes(i)
                return (
                  <Chip
                    key={i}
                    selected={on}
                    onClick={() => {
                      const next = on ? profile.interests.filter((x) => x !== i) : [...profile.interests, i].slice(-3)
                      void updateProfile({ interests: next }).catch((e: Error) => toast(e.message, 'bad'))
                    }}
                  >
                    {i}
                  </Chip>
                )
              })}
            </div>
          </fieldset>

          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <ChipGroup
              label="Light or dark"
              value={theme}
              options={[
                { value: 'night', label: 'Night' },
                { value: 'day', label: 'Day' },
              ]}
              onChange={setTheme}
            />
            <ChipGroup
              label="Sound effects"
              value={soundOn ? 'on' : 'off'}
              options={[
                { value: 'on', label: 'On' },
                { value: 'off', label: 'Off' },
              ]}
              onChange={(v) => (v === 'on') !== soundOn && toggleSound()}
            />
          </div>

          <ChipGroup
            label="Animations"
            value={motion}
            options={[
              { value: 'auto', label: 'Use device setting' },
              { value: 'on', label: 'On' },
              { value: 'off', label: 'Off' },
            ]}
            onChange={setMotion}
          />

          <div className="flex flex-col gap-2">
            <ChipGroup
              label="Dyslexia-friendly reading"
              value={dyslexia ? 'on' : 'off'}
              options={[
                { value: 'on', label: 'On' },
                { value: 'off', label: 'Off' },
              ]}
              onChange={(v) => setDyslexia(v === 'on')}
            />
            <p className="text-sm text-soft">Uses the OpenDyslexic typeface with wider letter and line spacing. The font is downloaded from the jsDelivr CDN the first time you switch this on.</p>
          </div>

          <fieldset className="flex flex-col gap-5 rounded-panel border-(length:--bw) border-line p-4" aria-labelledby="a11y-heading">
            <legend id="a11y-heading" className="px-2 font-display text-2xl">
              Reading and display
            </legend>
            <ChipGroup
              label="Text size"
              value={a11y.textSize}
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'large', label: 'Large' },
                { value: 'xlarge', label: 'Extra large' },
              ]}
              onChange={(textSize) => setAccessibility({ textSize })}
            />
            <ChipGroup
              label="Text spacing"
              value={a11y.wideSpacing ? 'wide' : 'normal'}
              options={[
                { value: 'normal', label: 'Normal' },
                { value: 'wide', label: 'Wide' },
              ]}
              onChange={(v) => setAccessibility({ wideSpacing: v === 'wide' })}
            />
            <ChipGroup
              label="Keyboard focus outline"
              value={a11y.strongFocus ? 'strong' : 'standard'}
              options={[
                { value: 'standard', label: 'Standard' },
                { value: 'strong', label: 'Thick' },
              ]}
              onChange={(v) => setAccessibility({ strongFocus: v === 'strong' })}
            />
            <ChipGroup
              label="Button and field size"
              value={a11y.largeTargets ? 'large' : 'standard'}
              options={[
                { value: 'standard', label: 'Standard' },
                { value: 'large', label: 'Large' },
              ]}
              onChange={(v) => setAccessibility({ largeTargets: v === 'large' })}
            />
            <ChipGroup
              label="Solid backgrounds"
              value={a11y.solidBackgrounds ? 'on' : 'off'}
              options={[
                { value: 'off', label: 'Off' },
                { value: 'on', label: 'On' },
              ]}
              onChange={(v) => setAccessibility({ solidBackgrounds: v === 'on' })}
            />
            <p className="text-sm text-soft">
              These work with every theme and with dyslexia-friendly reading. Solid backgrounds draw cards and bars without see-through glass, so a wallpaper never shows through the words. Use Tab to move around and Escape to close pop-ups.
            </p>
          </fieldset>

          <div className="flex flex-col gap-2">
            <ChipGroup label="Wallpaper" value={wallpaper} options={wallpapers.map((w) => ({ value: w.id, label: w.label }))} onChange={setWallpaper} />
            <p className="text-sm text-soft">{wallpapers.find((w) => w.id === wallpaper)?.hint}. It follows your theme and stops moving when animations are off.</p>
            <Button type="button" variant="sky" size="sm" icon={<Eye weight="bold" />} onClick={() => setPeek(true)} className="self-start">
              See the whole wallpaper
            </Button>
            <a href="/app/wallpapers" className="self-start text-sm font-bold underline underline-offset-4 hover:text-text">
              Buy more wallpapers with XP
            </a>
            <a href="/app/themes" className="self-start text-sm font-bold underline underline-offset-4 hover:text-text">
              Change the look of the app with a theme
            </a>
          </div>
        </div>

        <h2 className="font-display text-3xl">Account</h2>
        <div className="panel p-6">
          <AccountSection />
        </div>

        <RedeemCode />
      </section>

      {peek && (
        <div
          role="region"
          aria-label="Wallpaper preview"
          className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-3xl flex-col gap-3 rounded-panel border-(length:--bw) border-line bg-[color-mix(in_srgb,var(--surface)_82%,transparent)] p-4 shadow-(--sh-offset-l) md:bottom-6"
        >
          <ChipGroup label="Wallpaper" value={wallpaper} options={wallpapers.map((w) => ({ value: w.id, label: w.label }))} onChange={setWallpaper} />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-soft">{wallpapers.find((w) => w.id === wallpaper)?.hint}.</p>
            <Button type="button" size="sm" onClick={() => setPeek(false)} autoFocus>
              Back to settings
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
