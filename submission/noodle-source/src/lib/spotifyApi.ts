// Spotify's own embed controller (their iFrame API): tells us what is playing and lets us pause it.
import { parseSpotifyLink } from './spotify'

/** The part of Spotify's controller that we use. */
export interface SpotifyController {
  pause(): void
  resume(): void
  togglePlay(): void
  seek(seconds: number): void
  destroy(): void
  addListener(event: 'ready' | 'playback_update', callback: (e: { data: SpotifyPlayback }) => void): void
}

export interface SpotifyPlayback {
  isPaused: boolean
  isBuffering?: boolean
  duration?: number
  position?: number
  /** What is playing: the playlist or album for a list (not the song inside it), or the song for a single track. */
  playingURI?: string
}

interface IFrameApi {
  createController(element: HTMLElement, options: { uri: string; width: string | number; height: string | number }, callback: (controller: SpotifyController) => void): void
}

let loading: Promise<IFrameApi> | null = null

/** Loads Spotify's script once. Rejects if it cannot be reached. */
export function loadSpotifyApi(): Promise<IFrameApi> {
  loading ??= new Promise<IFrameApi>((resolve, reject) => {
    const w = window as unknown as { onSpotifyIframeApiReady?: (api: IFrameApi) => void }
    w.onSpotifyIframeApiReady = resolve
    const script = document.createElement('script')
    script.src = 'https://open.spotify.com/embed/iframe-api/v1'
    script.async = true
    script.onerror = () => {
      loading = null
      reject(new Error('Could not load the Spotify player.'))
    }
    document.head.appendChild(script)
  })
  return loading
}

export interface SpotifyInfo {
  title: string
  cover?: string
}

const infoCache = new Map<string, SpotifyInfo | null>()

/** The name and cover of a playlist, album or song, from Spotify's public oEmbed. Null when unavailable. */
export async function fetchSpotifyInfo(uriOrUrl: string): Promise<SpotifyInfo | null> {
  const url = parseSpotifyLink(uriOrUrl)?.open
  if (!url) return null
  if (infoCache.has(url)) return infoCache.get(url) ?? null
  let info: SpotifyInfo | null = null
  try {
    const res = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(url)}`)
    if (res.ok) {
      const json = (await res.json()) as { title?: unknown; thumbnail_url?: unknown }
      const title = typeof json.title === 'string' ? json.title.trim() : ''
      const cover = typeof json.thumbnail_url === 'string' && /^https:\/\//.test(json.thumbnail_url) ? json.thumbnail_url : undefined
      if (title) info = { title, cover }
    }
  } catch {
    // Offline or blocked: the pill just keeps a generic name.
  }
  infoCache.set(url, info)
  return info
}
