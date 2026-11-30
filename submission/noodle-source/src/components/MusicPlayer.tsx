import { ArrowSquareOut, ListBullets, MusicNotes, Pause, Play, Repeat, RepeatOnce, Shuffle, SkipBack, SkipForward, SpeakerHigh, SpeakerLow, SpeakerSlash, SpotifyLogo } from '@phosphor-icons/react'
import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useReduceMotion } from '../lib/motionPref'
import { usePlayer } from '../lib/player'
import { coverGradient, formatTime } from '../lib/playlist'
import { parseSpotifyLink } from '../lib/spotify'
import { SpotifyEmbed } from './SpotifyEmbed'

/** Three little bars that dance while music plays. */
function Bars({ playing }: { playing: boolean }) {
  const still = useReduceMotion()
  return (
    <span className="flex h-4 w-4 items-end justify-between" aria-hidden>
      {[0, 0.25, 0.5].map((delay) => (
        <span key={delay} className="eq-bar w-[3px] rounded-full bg-sky" style={playing && !still ? { animationDelay: `${delay}s` } : { animation: 'none', transform: 'scaleY(0.45)' }} />
      ))}
    </span>
  )
}

/** The small pill in the nav bar. Tap it to open the full player. */
export function MiniPill() {
  const open = usePlayer((s) => s.open)
  const noodlePlaying = usePlayer((s) => s.playing)
  const noodleTitle = usePlayer((s) => s.tracks[s.order[s.pos]]?.title)
  const source = usePlayer((s) => s.source)
  const hasSpotify = usePlayer((s) => !!parseSpotifyLink(s.spotify))
  const spotify = usePlayer((s) => s.spotifyNow)
  // Show whichever is really playing. With nothing playing, show the one that was picked last.
  const onSpotify = hasSpotify && (spotify.playing || (source === 'spotify' && !noodlePlaying))
  const playing = onSpotify ? spotify.playing : noodlePlaying
  const title = onSpotify ? (spotify.title ?? 'Spotify') : noodleTitle

  useEffect(() => {
    void usePlayer.getState().init()
  }, [])

  return (
    <div data-music-pill className={`flex h-10 items-center rounded-full border-(length:--bw) border-line transition-colors max-[339px]:h-9 ${open ? 'bg-surface-2' : 'bg-surface'}`}>
      <button
        type="button"
        onClick={() => usePlayer.getState().setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={open ? 'Close the music player' : 'Open the music player'}
        title={title ?? 'Study music'}
        className="flex h-full items-center gap-2 rounded-full pl-3 pr-3 hover:bg-surface-2 sm:pr-2"
      >
        {playing ? <Bars playing /> : <MusicNotes size={18} weight="bold" aria-hidden />}
        <span className="hidden max-w-28 truncate text-sm font-extrabold xl:block">{title ?? 'Study music'}</span>
      </button>
      <button
        type="button"
        onClick={() => usePlayer.getState().toggleActive()}
        aria-label={playing ? 'Pause music' : 'Play music'}
        className="mr-1 hidden size-7 place-items-center rounded-full bg-broth text-on-accent sm:grid"
      >
        {playing ? <Pause size={14} weight="fill" /> : <Play size={14} weight="fill" />}
      </button>
    </div>
  )
}

const ROUND = 'grid place-items-center rounded-full transition-colors'

/** The full player: a wide pill that drops from the nav bar, like a phone's media control. */
export function MusicPlayer() {
  const still = useReduceMotion()
  const p = usePlayer()
  const [queue, setQueue] = useState(false)
  // Spotify's player only loads once the pill has been opened, so a page load never pulls it in.
  const [opened, setOpened] = useState(false)
  const [draft, setDraft] = useState('')
  const [draftError, setDraftError] = useState<string | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const track = p.tracks[p.order[p.pos]]
  const live = !track?.src
  const duration = Math.max(1, Math.floor(p.duration))
  const shown = Math.min(Math.floor(p.time), duration)
  const spotify = useMemo(() => parseSpotifyLink(p.spotify), [p.spotify])
  const onSpotify = p.source === 'spotify'

  useEffect(() => {
    if (p.open) setOpened(true)
  }, [p.open])

  useEffect(() => {
    if (!p.open) return
    const close = () => usePlayer.getState().setOpen(false)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close()
    // A tap anywhere outside closes it. The nav bar pill is left out, because it toggles the player itself.
    const away = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (box.current?.contains(target) || target?.closest('[data-music-pill]')) return
      close()
    }
    document.addEventListener('keydown', esc)
    document.addEventListener('pointerdown', away)
    return () => {
      document.removeEventListener('keydown', esc)
      document.removeEventListener('pointerdown', away)
    }
  }, [p.open])

  // Keep the current song in view as the queue moves along.
  useEffect(() => {
    if (p.open && queue) box.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [p.open, queue, p.pos])

  function saveLink(event: FormEvent) {
    event.preventDefault()
    const link = parseSpotifyLink(draft)
    if (!link) {
      setDraftError('That is not a Spotify link. In Spotify, tap Share, then Copy link, and paste it here.')
      return
    }
    setDraftError(null)
    p.setSpotify(link.open)
  }

  // The song's own cover if it has one, otherwise a soft picture made from its name.
  const art = onSpotify
    ? p.spotifyNow.cover
      ? { backgroundImage: `url("${p.spotifyNow.cover}")` }
      : { backgroundImage: coverGradient(spotify?.id ?? 'spotify') }
    : p.cover
      ? { backgroundImage: `url("${p.cover}")` }
      : { backgroundImage: coverGradient(track?.title ?? 'Study music') }
  const artKey = onSpotify ? `spotify-${p.spotifyNow.cover ?? spotify?.id ?? 'none'}` : (p.cover ?? track?.id ?? 'none')
  const Volume = p.volume === 0 ? SpeakerSlash : p.volume < 0.4 ? SpeakerLow : SpeakerHigh
  const pct = (v: number, max: number) => ({ background: `linear-gradient(to right, var(--sky) ${(v / max) * 100}%, rgba(255,255,255,0.28) ${(v / max) * 100}%)` })
  const tab = (active: boolean) => `inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 transition-colors ${active ? 'bg-white/20' : 'text-white/70 hover:text-white'}`

  // Always mounted, just faded out when closed, so Spotify keeps playing after the pill is put away.
  return (
    <motion.div
      ref={box}
      role="dialog"
      aria-label="Music player"
      aria-hidden={!p.open}
      inert={!p.open}
      style={{ transformOrigin: 'top right' }}
      initial={false}
      animate={p.open ? { opacity: 1, scale: 1, y: 0 } : { opacity: 0, scale: still ? 1 : 0.92, y: still ? 0 : -8 }}
      transition={{ duration: still ? 0 : 0.24, ease: [0.16, 1, 0.3, 1] }}
      className={`fixed inset-x-3 top-[4.75rem] z-40 flex max-h-[calc(100dvh-6rem)] flex-col overflow-hidden rounded-[30px] border-(length:--bw) border-line bg-[#15172e] text-white shadow-(--sh-offset-l) sm:left-auto sm:right-4 sm:w-[26rem] ${p.open ? '' : 'pointer-events-none'}`}
    >
      <AnimatePresence initial={false}>
        <motion.div
          key={artKey}
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: still ? 0 : 0.7 }}
          className="pointer-events-none absolute inset-0 scale-110 bg-cover bg-center blur-md"
          style={art}
        />
      </AnimatePresence>
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_bottom,rgba(10,12,30,0.3),rgba(10,12,30,0.72))]" />
      <div className="relative flex flex-col gap-3 px-5 pb-4 pt-4">
        <div className="flex items-center justify-between gap-3">
          <div role="group" aria-label="Music source" className="flex rounded-full border-(length:--bw) border-white/40 p-0.5 text-sm font-extrabold">
            <button type="button" aria-pressed={!onSpotify} onClick={() => p.setSource('noodle')} className={tab(!onSpotify)}>
              <MusicNotes size={16} weight="fill" aria-hidden />
              Noodle
            </button>
            <button type="button" aria-pressed={onSpotify} onClick={() => p.setSource('spotify')} className={tab(onSpotify)}>
              <SpotifyLogo size={16} weight="fill" aria-hidden />
              Spotify
            </button>
          </div>
          {!onSpotify && (
            <button
              type="button"
              onClick={() => setQueue((q) => !q)}
              aria-expanded={queue}
              className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border-(length:--bw) border-white/40 px-3 text-sm font-extrabold transition-colors hover:bg-white/15 ${queue ? 'bg-white/15' : ''}`}
            >
              <ListBullets size={16} weight="bold" aria-hidden />
              Queue
            </button>
          )}
        </div>

        {/* Stays on the page, only hidden, while Noodle music shows. Taking it off the page would reload it and restart the playlist. */}
        {spotify && opened && (
          <div className={onSpotify ? 'flex flex-col gap-3' : 'hidden'}>
            <SpotifyEmbed link={spotify} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <a
                href={spotify.open}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border-(length:--bw) border-white/40 px-3 text-sm font-extrabold transition-colors hover:bg-white/15"
              >
                Open in Spotify
                <ArrowSquareOut size={16} weight="bold" aria-hidden />
              </a>
              <button
                type="button"
                onClick={() => {
                  p.setSpotify('')
                  setDraft('')
                }}
                className="min-h-9 rounded-full px-3 text-sm font-bold text-white/70 transition-colors hover:bg-white/15 hover:text-white"
              >
                Change link
              </button>
            </div>
            <p className="text-xs text-white/70">Switching to Noodle pauses Spotify and keeps your place. Spotify does not let websites change its volume, so use your device volume.</p>
          </div>
        )}

        {onSpotify ? (
          spotify ? null : (
            <form onSubmit={saveLink} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1.5">
                <span className="text-xl font-extrabold leading-tight">Play your own playlist</span>
                <span className="text-sm font-semibold text-white/70">Paste a link to a Spotify playlist, album or song.</span>
                <input
                  className="field mt-1"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://open.spotify.com/playlist/..."
                  value={draft}
                  aria-invalid={draftError ? true : undefined}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    setDraftError(null)
                  }}
                />
              </label>
              {draftError && (
                <p role="alert" className="text-sm font-bold text-bad">
                  {draftError}
                </p>
              )}
              <button
                type="submit"
                disabled={!draft.trim()}
                className="inline-flex min-h-11 items-center justify-center gap-2 self-start rounded-full bg-broth px-5 font-extrabold text-on-accent transition-transform active:scale-95 disabled:opacity-50"
              >
                <Play size={18} weight="fill" aria-hidden />
                Load playlist
              </button>
            </form>
          )
        ) : (
          <>
            <div className="min-w-0">
              <p className="truncate text-xl font-extrabold leading-tight" title={track?.title}>
                {track?.title ?? 'Study music'}
              </p>
              <p className="truncate text-sm font-semibold text-white/70">{track?.artist ?? 'Study music'}</p>
            </div>

            <div className="flex flex-col gap-1">
              <input
                type="range"
                aria-label="Seek"
                min={0}
                max={duration}
                step={1}
                value={shown}
                disabled={live || !p.duration}
                onChange={(e) => p.seek(Number(e.target.value))}
                style={pct(shown, duration)}
                className="slider h-2 w-full cursor-pointer appearance-none rounded-full disabled:cursor-default disabled:opacity-50"
              />
              <div className="flex justify-between text-xs font-bold tabular text-white/70">
                <span>{live ? 'Live' : formatTime(p.time)}</span>
                <span>{live ? '' : formatTime(p.duration)}</span>
              </div>
            </div>

            <div className="flex items-center justify-between px-1">
              <button type="button" onClick={p.toggleShuffle} aria-pressed={p.shuffle} aria-label="Shuffle" title={p.shuffle ? 'Shuffle is on' : 'Shuffle is off'} className={`${ROUND} size-11 ${p.shuffle ? 'bg-sky/20 text-sky' : 'text-white/70 hover:text-white'}`}>
                <Shuffle size={22} weight="bold" />
              </button>
              <button type="button" onClick={p.prev} aria-label="Previous song" className={`${ROUND} size-12 hover:bg-white/15`}>
                <SkipBack size={26} weight="fill" />
              </button>
              <button type="button" onClick={p.toggle} aria-label={p.playing ? 'Pause' : 'Play'} className={`${ROUND} size-14 bg-broth text-on-accent transition-transform active:scale-95`}>
                {p.playing ? <Pause size={28} weight="fill" /> : <Play size={28} weight="fill" />}
              </button>
              <button type="button" onClick={p.next} aria-label="Next song" className={`${ROUND} size-12 hover:bg-white/15`}>
                <SkipForward size={26} weight="fill" />
              </button>
              <button
                type="button"
                onClick={p.cycleRepeat}
                aria-label={`Repeat: ${p.repeat === 'all' ? 'all songs' : p.repeat === 'one' ? 'this song' : 'off'}`}
                title={p.repeat === 'all' ? 'Repeating all songs' : p.repeat === 'one' ? 'Repeating this song' : 'Repeat is off'}
                className={`${ROUND} size-11 ${p.repeat === 'off' ? 'text-white/70 hover:text-white' : 'bg-sky/20 text-sky'}`}
              >
                {p.repeat === 'one' ? <RepeatOnce size={22} weight="bold" /> : <Repeat size={22} weight="bold" />}
              </button>
            </div>

            {p.error && (
              <p role="alert" className="text-sm font-bold text-bad">
                {p.error}
              </p>
            )}
          </>
        )}
      </div>

      <AnimatePresence initial={false}>
        {queue && !onSpotify && (
          <motion.div
            key="queue"
            initial={still ? false : { height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={still ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="relative flex min-h-0 flex-col overflow-hidden border-t-(length:--bw) border-white/25"
          >
            <label className="flex items-center gap-3 px-5 pt-3">
              <Volume size={20} weight="bold" className="shrink-0 text-white/70" aria-hidden />
              <input type="range" aria-label="Volume" min={0} max={1} step={0.02} value={p.volume} onChange={(e) => p.setVolume(Number(e.target.value))} style={pct(p.volume, 1)} className="slider h-2 w-full cursor-pointer appearance-none rounded-full" />
            </label>
            <ol className="flex min-h-0 max-h-64 flex-col gap-0.5 overflow-y-auto px-3 py-3">
              {p.tracks.map((t, i) => {
                const active = i === p.order[p.pos]
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => p.choose(i)}
                      aria-current={active ? 'true' : undefined}
                      className={`flex min-h-11 w-full items-center gap-3 rounded-full px-3 py-1.5 text-left transition-colors hover:bg-white/15 ${active ? 'bg-white/15' : ''}`}
                    >
                      <span className={`grid size-6 shrink-0 place-items-center text-sm font-bold tabular ${active ? 'text-sky' : 'text-white/70'}`}>
                        {active && p.playing ? <Bars playing /> : active ? <Play size={14} weight="fill" aria-hidden /> : i + 1}
                      </span>
                      <span className={`min-w-0 flex-1 truncate font-bold ${active ? 'text-sky' : ''}`}>{t.title}</span>
                    </button>
                  </li>
                )
              })}
              {import.meta.env.DEV && p.loaded && p.tracks.every((t) => !t.src) && <li className="px-3 py-2 text-sm text-white/70">Put mp3 files in public/music and they show up here.</li>}
            </ol>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
