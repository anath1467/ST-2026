import { SpotifyLogo } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { registerSpotify, usePlayer } from '../lib/player'
import type { SpotifyLink } from '../lib/spotify'
import { fetchSpotifyInfo, loadSpotifyApi } from '../lib/spotifyApi'

const ALLOW = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture'
const LOGIN = `https://accounts.spotify.com/login?continue=${encodeURIComponent('https://open.spotify.com/')}`
const PREVIEW_MS = 31_000

/**
 * Spotify's player, driven through Spotify's own controller so the rest of the app can see what is
 * playing (for the nav bar pill) and pause it when our own music starts. If the controller cannot
 * load, a plain embed is shown instead, which plays fine but reports nothing.
 */
export function SpotifyEmbed({ link }: { link: SpotifyLink }) {
  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState(false)
  // Logged out, Spotify only plays 30 second previews. It never says who is logged in, so this is spotted from the song length.
  const [preview, setPreview] = useState(false)
  // Bumped after logging in, which loads the player again so it picks the login up.
  const [reload, setReload] = useState(0)
  const popup = useRef<Window | null>(null)
  const watch = useRef<number>(0)

  useEffect(() => () => window.clearInterval(watch.current), [])

  function logIn() {
    window.clearInterval(watch.current)
    popup.current = window.open(LOGIN, 'spotify-login', 'popup,width=480,height=720')
    // Blocked pop-up: fall back to a normal tab, which cannot be watched, so the player is reloaded when they come back.
    if (!popup.current) {
      window.open(LOGIN, '_blank', 'noopener')
      const back = () => {
        if (document.visibilityState !== 'visible') return
        document.removeEventListener('visibilitychange', back)
        setPreview(false)
        setReload((n) => n + 1)
      }
      document.addEventListener('visibilitychange', back)
      return
    }
    watch.current = window.setInterval(() => {
      if (!popup.current?.closed) return
      window.clearInterval(watch.current)
      setPreview(false)
      setReload((n) => n + 1)
    }, 500)
  }

  useEffect(() => {
    const el = host.current
    if (!el) return
    let dead = false
    let controller: { destroy(): void } | null = null
    let lastSong = ''
    const now = usePlayer.getState().setSpotifyNow

    // Until something plays, show the name and cover of the whole playlist.
    now({ playing: false, title: undefined, cover: undefined })
    void fetchSpotifyInfo(link.uri).then((info) => {
      if (!dead && info && !lastSong) now({ title: info.title, cover: info.cover })
    })

    // Spotify swaps the element it is given for its own frame, so give it one React does not manage.
    const mount = document.createElement('div')
    el.replaceChildren(mount)
    loadSpotifyApi()
      .then((api) => {
        if (dead) return
        api.createController(mount, { uri: link.uri, width: '100%', height: link.height }, (c) => {
          if (dead) return c.destroy()
          controller = c
          registerSpotify(c)
          c.addListener('playback_update', (e) => {
            // Spotify reports every second or so, so only tell the app when play or pause actually changes.
            const playing = !e.data.isPaused
            if (usePlayer.getState().spotifyNow.playing !== playing) now({ playing })
            // Duration is in milliseconds. A song cut to 30 seconds means nobody is logged in.
            const length = e.data.duration
            if (playing && length) setPreview(length <= PREVIEW_MS)
            // This is the playlist or album being played (Spotify does not say which song), or the song itself for a single track.
            const song = e.data.playingURI
            if (song && song !== lastSong) {
              lastSong = song
              void fetchSpotifyInfo(song).then((info) => {
                if (!dead && info && lastSong === song) now({ title: info.title, cover: info.cover })
              })
            }
          })
        })
      })
      .catch(() => !dead && setFailed(true))

    return () => {
      dead = true
      registerSpotify(null)
      controller?.destroy()
      el.replaceChildren()
      now({ playing: false, title: undefined, cover: undefined })
    }
  }, [link.uri, link.height, reload])

  if (failed) {
    return <iframe title="Your Spotify playlist" src={link.embed} width="100%" height={link.height} loading="lazy" allow={ALLOW} className="rounded-[14px] border-0" />
  }
  return (
    <>
      <div ref={host} className="overflow-hidden rounded-[14px] [&_iframe]:block [&_iframe]:border-0" />
      {preview && (
        <div role="status" className="flex flex-col gap-2 rounded-[18px] border-(length:--bw) border-white/40 bg-white/10 p-3">
          <p className="text-sm font-bold">You are only hearing 30 second previews. Log in to Spotify to play the full songs.</p>
          <button type="button" onClick={logIn} className="inline-flex min-h-9 items-center gap-1.5 self-start rounded-full bg-broth px-4 text-sm font-extrabold text-on-accent transition-transform active:scale-95">
            <SpotifyLogo size={16} weight="fill" aria-hidden />
            Log in to Spotify
          </button>
        </div>
      )}
    </>
  )
}
