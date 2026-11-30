// Pulls the album picture out of an mp3's ID3v2 tag, which sits at the very start of the file.

export interface EmbeddedPicture {
  mime: string
  data: Uint8Array
}

/** ID3 sizes use 7 bits per byte. */
const syncsafe = (b: Uint8Array, at: number) => ((b[at] & 0x7f) << 21) | ((b[at + 1] & 0x7f) << 14) | ((b[at + 2] & 0x7f) << 7) | (b[at + 3] & 0x7f)
const plain = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0

/** How many bytes the whole tag takes (header included), or 0 when the file has no ID3v2 tag. */
export function id3TagSize(head: Uint8Array): number {
  if (head.length < 10 || head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return 0
  return 10 + syncsafe(head, 6)
}

/** The first picture in an ID3v2.3 or v2.4 tag, preferring the front cover. Null when there is none. */
export function parseId3Picture(bytes: Uint8Array): EmbeddedPicture | null {
  const total = id3TagSize(bytes)
  const version = bytes[3]
  if (!total || (version !== 3 && version !== 4)) return null
  // Unsynchronisation rewrites the bytes, so pictures in such tags cannot be read as they are.
  if (bytes[5] & 0x80) return null

  let at = 10
  if (bytes[5] & 0x40) at += 4 + (version === 4 ? syncsafe(bytes, 10) - 4 : plain(bytes, 10))
  const end = Math.min(total, bytes.length)
  let found: EmbeddedPicture | null = null

  while (at + 10 <= end) {
    const id = String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3])
    if (!/^[A-Z0-9]{4}$/.test(id)) break
    const size = version === 4 ? syncsafe(bytes, at + 4) : plain(bytes, at + 4)
    const start = at + 10
    if (size <= 0 || start + size > end) break
    if (id === 'APIC') {
      const pic = readApic(bytes.subarray(start, start + size))
      if (pic) {
        if (pic.front) return pic.picture
        found ??= pic.picture
      }
    }
    at = start + size
  }
  return found
}

function readApic(frame: Uint8Array): { picture: EmbeddedPicture; front: boolean } | null {
  const encoding = frame[0]
  let i = 1
  let mime = ''
  while (i < frame.length && frame[i] !== 0) mime += String.fromCharCode(frame[i++])
  i++ // the zero after the mime type
  const kind = frame[i++]
  // The description ends with one zero byte, or two for UTF-16.
  const wide = encoding === 1 || encoding === 2
  while (i < frame.length) {
    if (wide ? frame[i] === 0 && frame[i + 1] === 0 : frame[i] === 0) break
    i += wide ? 2 : 1
  }
  i += wide ? 2 : 1
  const data = frame.subarray(i)
  if (data.length < 16) return null
  // Some files say "image/jpg" or leave it blank, so look at the picture's own first bytes.
  const sniffed = data[0] === 0x89 && data[1] === 0x50 ? 'image/png' : data[0] === 0xff && data[1] === 0xd8 ? 'image/jpeg' : data[0] === 0x52 && data[1] === 0x49 ? 'image/webp' : null
  if (!sniffed && !/^image\//i.test(mime)) return null
  return { picture: { mime: sniffed ?? mime, data }, front: kind === 3 }
}

/** Reads just the start of a file from its address, and the picture inside its tag if it has one. */
export async function fetchEmbeddedPicture(src: string, limit = 4_000_000): Promise<EmbeddedPicture | null> {
  const get = async (upTo: number) => {
    const res = await fetch(src, { headers: { Range: `bytes=0-${upTo - 1}` } })
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null
  }
  try {
    let bytes = await get(512 * 1024)
    if (!bytes) return null
    const size = id3TagSize(bytes)
    if (!size || size > limit) return null
    if (size > bytes.length) bytes = await get(size)
    return bytes ? parseId3Picture(bytes) : null
  } catch {
    return null
  }
}
