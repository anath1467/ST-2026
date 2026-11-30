// The study music player: one audio element for the files, the live piano as a track of its own,
// and the state the popup shows (what is playing, shuffle, repeat, volume, time).
import { create } from 'zustand'
import { fetchEmbeddedPicture } from './id3'
import { duckMusic, setMusicVolume, startMusic } from './music'
import type { SpotifyController } from './spotifyApi'
import { afterEnd, buildOrder, LIVE_PIANO, parseManifest, stepPosition, type Repeat, type Track } from './playlist'

const PREFS_KEY = 'noodle:player'

export type Source = 'noodle' | 'spotify'

/** What Spotify's own player says it is doing. */
export interface SpotifyNow {
  playing: boolean
  title?: string
  cover?: string
}

/** The Spotify player's controls, handed over by the embed once it has loaded. */
type SpotifyControls = Pick<SpotifyController, 'pause' | 'togglePlay'>
let spotifyCtrl: SpotifyControls | null = null

export function registerSpotify(controls: SpotifyControls | null) {
  spotifyCtrl = controls
}

interface Prefs {
  volume: number
  shuffle: boolean
  repeat: Repeat
  source: Source
  /** The Spotify link the person pasted, or an empty string. */
  spotify: string
}

function loadPrefs(): Prefs {
  const fallback: Prefs = { volume: 0.7, shuffle: true, repeat: 'all', source: 'noodle', spotify: '' }
  try {
    const p = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}')
    return {
      volume: typeof p.volume === 'number' ? Math.min(1, Math.max(0, p.volume)) : fallback.volume,
      shuffle: typeof p.shuffle === 'boolean' ? p.shuffle : fallback.shuffle,
      repeat: p.repeat === 'off' || p.repeat === 'all' || p.repeat === 'one' ? p.repeat : fallback.repeat,
      source: p.source === 'spotify' ? 'spotify' : 'noodle',
      spotify: typeof p.spotify === 'string' ? p.spotify.slice(0, 300) : '',
    }
  } catch {
    return fallback
  }
}

function savePrefs(p: Prefs) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p))
  } catch {
    // Private window: the choices just are not remembered.
  }
}

interface PlayerState extends Prefs {
  tracks: Track[]
  /** Play order as indexes into `tracks`. */
  order: number[]
  /** Where we are in `order`. */
  pos: number
  playing: boolean
  time: number
  duration: number
  open: boolean
  loaded: boolean
  error: string | null
  /** Address of the current song's picture: a file beside it, or one inside its tag. Null when it has none. */
  cover: string | null
  /** What the Spotify embed is playing, reported by Spotify. */
  spotifyNow: SpotifyNow
  setSpotifyNow(patch: Partial<SpotifyNow>): void
  /** Play or pause whichever player is in use. This is what the nav bar pill controls. */
  toggleActive(): void
  init(): Promise<void>
  setOpen(open: boolean): void
  choose(trackIndex: number): void
  toggle(): void
  next(): void
  prev(): void
  seek(seconds: number): void
  setVolume(volume: number): void
  setSource(source: Source): void
  /** Saves a pasted Spotify link (an empty string clears it). */
  setSpotify(link: string): void
  toggleShuffle(): void
  cycleRepeat(): void
}

let audio: HTMLAudioElement | null = null
let stopLive: (() => void) | null = null
let ducked = false
let failures = 0
/** Which track the audio element currently holds, so pausing and resuming does not reload it. */
let loadedId: string | null = null
/** Pictures already read out of files, by file address, so a song that comes round again is not read twice. */
const covers = new Map<string, string | null>()
let coverToken = 0

const prefs = loadPrefs()

export const usePlayer = create<PlayerState>()((set, get) => {
  const persist = () => {
    const { volume, shuffle, repeat, source, spotify } = get()
    savePrefs({ volume, shuffle, repeat, source, spotify })
  }

  const current = (): Track | undefined => {
    const s = get()
    return s.tracks[s.order[s.pos]]
  }

  const applyVolume = () => {
    const v = get().volume
    if (audio) audio.volume = ducked ? v * 0.08 : v
    setMusicVolume(v)
  }

  const halt = () => {
    stopLive?.()
    stopLive = null
    audio?.pause()
  }

  const element = (): HTMLAudioElement => {
    if (audio) return audio
    const a = new Audio()
    a.preload = 'auto'
    a.addEventListener('timeupdate', () => set({ time: a.currentTime }))
    a.addEventListener('loadedmetadata', () => set({ duration: Number.isFinite(a.duration) ? a.duration : 0 }))
    a.addEventListener('playing', () => {
      failures = 0
      set({ playing: true })
    })
    a.addEventListener('ended', () => {
      const s = get()
      const n = afterEnd(s.pos, s.order.length, s.repeat)
      if (n === null) set({ playing: false, time: 0 })
      else start(n)
    })
    a.addEventListener('error', () => {
      // A file that will not play is skipped, unless every file is broken.
      failures++
      if (failures >= get().tracks.length) {
        set({ playing: false, error: 'None of the music files would play.' })
        return
      }
      const s = get()
      start(stepPosition(s.pos, s.order.length, 1))
    })
    audio = a
    return a
  }

  const announce = (track: Track) => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return
    navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist ?? 'Study music', album: 'Noodle' })
  }

  /** Finds the picture for a song: a file next to it, then one inside the mp3 itself. */
  async function loadCover(track: Track | undefined) {
    const token = ++coverToken
    if (!track?.src) return set({ cover: null })
    if (track.cover) return set({ cover: track.cover })
    if (covers.has(track.src)) return set({ cover: covers.get(track.src) ?? null })
    set({ cover: null })
    const picture = await fetchEmbeddedPicture(track.src)
    const url = picture ? URL.createObjectURL(new Blob([picture.data as BlobPart], { type: picture.mime })) : null
    covers.set(track.src, url)
    if (token === coverToken) set({ cover: url })
  }

  function start(pos: number) {
    const s = get()
    const track = s.tracks[s.order[pos]]
    if (!track) return
    halt()
    // Two things never play together: our music starting pauses Spotify.
    spotifyCtrl?.pause()
    loadedId = track.id
    set({ pos, time: 0, duration: 0, error: null, playing: true })
    announce(track)
    void loadCover(track)
    if (!track.src) {
      stopLive = startMusic()
      applyVolume()
      return
    }
    const a = element()
    a.loop = get().repeat === 'one'
    a.src = track.src
    applyVolume()
    a.play().catch((err: unknown) => {
      // Not allowed yet, or interrupted by another track starting: just show it as paused.
      if ((err as Error).name !== 'AbortError') set({ playing: false })
    })
  }

  return {
    ...prefs,
    tracks: [LIVE_PIANO],
    order: [0],
    pos: 0,
    playing: false,
    time: 0,
    duration: 0,
    open: false,
    loaded: false,
    error: null,
    cover: null,
    spotifyNow: { playing: false },

    async init() {
      if (get().loaded) return
      let files: Track[] = []
      try {
        const res = await fetch('/music/playlist.json', { cache: 'no-cache' })
        if (res.ok) files = parseManifest(await res.json())
      } catch {
        // No playlist file: only the live piano.
      }
      const tracks = [...files, LIVE_PIANO]
      const first = get().shuffle && files.length ? Math.floor(Math.random() * files.length) : 0
      const order = buildOrder(tracks.length, first, get().shuffle)
      set({ tracks, order, pos: order.indexOf(first), loaded: true })
      void loadCover(current())
      if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
        const ms = navigator.mediaSession
        ms.setActionHandler('play', () => get().toggle())
        ms.setActionHandler('pause', () => get().toggle())
        ms.setActionHandler('nexttrack', () => get().next())
        ms.setActionHandler('previoustrack', () => get().prev())
      }
    },

    setOpen: (open) => set({ open }),

    choose(trackIndex) {
      const s = get()
      const order = buildOrder(s.tracks.length, trackIndex, s.shuffle)
      set({ order })
      start(order.indexOf(trackIndex))
    },

    toggle() {
      const s = get()
      const track = current()
      if (!track) return
      if (s.playing) {
        if (!track.src) {
          stopLive?.()
          stopLive = null
        } else audio?.pause()
        set({ playing: false })
        return
      }
      spotifyCtrl?.pause()
      if (loadedId === track.id && track.src && audio) {
        void audio.play().catch(() => set({ playing: false }))
        set({ playing: true })
      } else start(s.pos)
    },

    next() {
      const s = get()
      start(stepPosition(s.pos, s.order.length, 1))
    },

    prev() {
      const s = get()
      // Like most players: a few seconds in, the back button restarts the song first.
      if (audio && current()?.src && audio.currentTime > 3) {
        audio.currentTime = 0
        return
      }
      start(stepPosition(s.pos, s.order.length, -1))
    },

    seek(seconds) {
      if (!audio || !current()?.src) return
      audio.currentTime = Math.max(0, seconds)
      set({ time: audio.currentTime })
    },

    setVolume(volume) {
      set({ volume })
      applyVolume()
      persist()
    },

    setSource(source) {
      if (source === get().source) return
      // Only one thing plays at a time: our own music stops when Spotify takes over.
      if (source === 'spotify' && get().playing) get().toggle()
      if (source === 'noodle') spotifyCtrl?.pause()
      set({ source })
      persist()
    },

    setSpotify(spotify) {
      set({ spotify })
      persist()
    },

    setSpotifyNow(patch) {
      set({ spotifyNow: { ...get().spotifyNow, ...patch } })
      // When Spotify starts, our own music pauses.
      if (patch.playing && get().playing) get().toggle()
    },

    toggleActive() {
      const s = get()
      const spotifyActive = !!spotifyCtrl && (s.spotifyNow.playing || (s.source === 'spotify' && !s.playing))
      if (spotifyActive) spotifyCtrl!.togglePlay()
      else s.toggle()
    },

    toggleShuffle() {
      const s = get()
      const now = s.order[s.pos]
      const shuffle = !s.shuffle
      const order = buildOrder(s.tracks.length, now, shuffle)
      set({ shuffle, order, pos: order.indexOf(now) })
      persist()
    },

    cycleRepeat() {
      const s = get()
      const repeat: Repeat = s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off'
      set({ repeat })
      if (audio) audio.loop = repeat === 'one'
      persist()
    },
  }
})

/** Lowers the music while a louder game soundtrack plays. */
export function duckPlayer(on: boolean) {
  ducked = on
  if (audio) audio.volume = on ? usePlayer.getState().volume * 0.08 : usePlayer.getState().volume
  duckMusic(on)
}
