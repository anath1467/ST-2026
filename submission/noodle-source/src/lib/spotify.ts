// Turns a Spotify link someone pastes into the address of Spotify's own embedded player.

export type SpotifyKind = 'playlist' | 'album' | 'track' | 'episode' | 'show' | 'artist'

export interface SpotifyLink {
  kind: SpotifyKind
  id: string
  /** The spotify:kind:id form, which Spotify's controller wants. */
  uri: string
  /** The embedded player's address. */
  embed: string
  /** The normal page, for opening in Spotify itself. */
  open: string
  /** Height the embedded player wants: songs and episodes are short, everything else is a list. */
  height: number
}

const KINDS: SpotifyKind[] = ['playlist', 'album', 'track', 'episode', 'show', 'artist']
const ID = /^[A-Za-z0-9]{22}$/

function build(kind: SpotifyKind, id: string): SpotifyLink {
  return {
    kind,
    id,
    uri: `spotify:${kind}:${id}`,
    embed: `https://open.spotify.com/embed/${kind}/${id}?utm_source=generator&theme=0`,
    open: `https://open.spotify.com/${kind}/${id}`,
    height: kind === 'track' || kind === 'episode' ? 152 : 352,
  }
}

/**
 * Reads the links Spotify gives out: https://open.spotify.com/playlist/ID?si=..., the same with a
 * language prefix, an embed link, or a spotify:playlist:ID code. Anything else gives null, so only
 * Spotify's own player can ever be put on the page.
 */
export function parseSpotifyLink(input: string): SpotifyLink | null {
  const text = input.trim()
  if (!text) return null

  const uri = text.match(/^spotify:([a-z]+):([A-Za-z0-9]+)$/i)
  if (uri) {
    const kind = uri[1].toLowerCase() as SpotifyKind
    return KINDS.includes(kind) && ID.test(uri[2]) ? build(kind, uri[2]) : null
  }

  let url: URL
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'open.spotify.com' || url.username || url.password) return null

  // Drop a language prefix like intl-de and the word embed, then expect kind and id.
  const parts = url.pathname.split('/').filter(Boolean).filter((p, i) => !(i === 0 && /^intl-[a-z-]+$/i.test(p)))
  if (parts[0]?.toLowerCase() === 'embed') parts.shift()
  const kind = parts[0]?.toLowerCase() as SpotifyKind | undefined
  const id = parts[1]
  return kind && KINDS.includes(kind) && id && ID.test(id) ? build(kind, id) : null
}
