// The study music playlist: which tracks there are, and the order they play in.

export interface Track {
  id: string
  title: string
  artist?: string
  /** Address of the audio file. Missing for the built-in piano, which is played live from code. */
  src?: string
  /** Address of a picture kept next to the audio file with the same name. */
  cover?: string
}

export type Repeat = 'off' | 'all' | 'one'

export const LIVE_PIANO: Track = { id: 'live-piano', title: 'Noodle piano', artist: 'Plays live and never repeats' }

const AUDIO = /\.(mp3|m4a|ogg|oga|wav|flac|aac)$/i
const IMAGE = /\.(jpe?g|png|webp|avif)$/i

/** "calm-piano-study-112191.mp3" becomes "Calm Piano Study". */
export function titleFromFile(file: string): string {
  const name = file
    .replace(/\.[^.]+$/, '')
    .replace(/[-_ ]?\d{4,}$/, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return name.replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()) || file
}

/** Reads the playlist file: a list of file names, or of { file, title, artist }. Bad entries are skipped. */
export function parseManifest(data: unknown, base = '/music/'): Track[] {
  if (!Array.isArray(data)) return []
  const tracks: Track[] = []
  for (const entry of data) {
    const item: { file?: unknown; title?: unknown; artist?: unknown; cover?: unknown } = typeof entry === 'string' ? { file: entry } : entry && typeof entry === 'object' ? entry : {}
    const file = typeof item.file === 'string' ? item.file.trim() : ''
    if (!file || !AUDIO.test(file) || file.includes('/') || file.includes('\\')) continue
    const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim() : titleFromFile(file)
    const artist = typeof item.artist === 'string' && item.artist.trim() ? item.artist.trim() : undefined
    const cover = typeof item.cover === 'string' && IMAGE.test(item.cover) && !/[\\/]/.test(item.cover) ? base + encodeURIComponent(item.cover) : undefined
    tracks.push({ id: `file:${file}`, title, artist, src: base + encodeURIComponent(file), cover })
  }
  return tracks
}

/**
 * The play order as track indexes. In order it is 0, 1, 2 and so on. Shuffled, the current track
 * stays first and the rest are mixed, so turning shuffle on never jumps away from what is playing.
 */
export function buildOrder(count: number, current: number, shuffle: boolean, rng: () => number = Math.random): number[] {
  const order = Array.from({ length: count }, (_, i) => i)
  if (!shuffle || count < 3) return order
  const rest = order.filter((i) => i !== current)
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return current >= 0 && current < count ? [current, ...rest] : rest
}

/** Where to go when a track finishes by itself: null means stop. */
export function afterEnd(pos: number, length: number, repeat: Repeat): number | null {
  if (length === 0) return null
  if (repeat === 'one') return pos
  if (pos + 1 < length) return pos + 1
  return repeat === 'all' ? 0 : null
}

/** Next and previous buttons always move, wrapping around at the ends. */
export function stepPosition(pos: number, length: number, dir: 1 | -1): number {
  return length === 0 ? 0 : (pos + dir + length) % length
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * A soft abstract cover made from a name, for songs with no artwork of their own. The same name
 * always gives the same picture.
 */
export function coverGradient(seed: string): string {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619) >>> 0
  const a = h % 360
  const b = (a + 40 + ((h >>> 9) % 80)) % 360
  const c = (b + 60 + ((h >>> 17) % 90)) % 360
  return [
    `radial-gradient(circle at 18% 15%, hsl(${a} 75% 62%) 0%, transparent 55%)`,
    `radial-gradient(circle at 88% 28%, hsl(${b} 70% 58%) 0%, transparent 52%)`,
    `radial-gradient(circle at 50% 105%, hsl(${c} 65% 52%) 0%, transparent 62%)`,
    `hsl(${a} 40% 22%)`,
  ].join(', ')
}
