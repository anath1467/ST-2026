// Pictures for the maths tutor: shrinking a pasted question to a size the server accepts, and drawing the student's
// pen marks as a picture of their working. The geometry is pure so it can be tested; the canvas work is not.
import { TUTOR_IMAGE_CHARS } from '../../shared/tutor'
import { INK_REF, paint, strokePath, type Stroke } from './ink'

/** The longest side of a picture sent to the tutor. Enough to read small print and handwriting. */
export const MAX_SIDE = 1400
/** Bigger than this is not a screenshot, and decoding it could stall the tab. */
const MAX_BYTES = 25 * 1024 * 1024

/** `w` by `h` scaled down, never up, so the longer side is at most `max`. */
export function fitWithin(w: number, h: number, max = MAX_SIDE): { w: number; h: number } {
  const k = Math.min(1, max / Math.max(w, h, 1))
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) }
}

/** The first picture on the clipboard or in a drop, if there is one. */
export function imageFile(data: DataTransfer | null | undefined): File | null {
  for (const item of Array.from(data?.items ?? [])) {
    if (item.kind === 'file' && item.type.startsWith('image/')) return item.getAsFile()
  }
  return Array.from(data?.files ?? []).find((f) => f.type.startsWith('image/')) ?? null
}

/** A picture as a JPEG data URL small enough to send. White behind it, so a transparent screenshot is not black. */
export async function shrinkImage(blob: Blob): Promise<{ dataUrl: string; w: number; h: number }> {
  if (blob.size > MAX_BYTES) throw new Error('That picture is too large. Try a smaller screenshot.')
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(blob)
  } catch {
    throw new Error('That is not a picture Noodle can read. Try a screenshot or a photo.')
  }
  try {
    let { w, h } = fitWithin(bitmap.width, bitmap.height)
    const canvas = document.createElement('canvas')
    // Smaller and smaller until it fits, so a very detailed picture still gets through.
    for (let attempt = 0; attempt < 6; attempt++) {
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(bitmap, 0, 0, w, h)
      for (const quality of [0.85, 0.7, 0.55]) {
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        if (dataUrl.length <= TUTOR_IMAGE_CHARS) return { dataUrl, w, h }
      }
      w = Math.max(1, Math.round(w * 0.75))
      h = Math.max(1, Math.round(h * 0.75))
    }
    throw new Error('That picture is too detailed to send. Try a smaller screenshot.')
  } finally {
    bitmap.close()
  }
}

/** A box in world pixels (1000 per board unit). */
export interface Box {
  x: number
  y: number
  w: number
  h: number
}

/** The box that holds every stroke, with room for the pen's width and an arrowhead and a margin. Null when empty. */
export function workBox(strokes: Pick<Stroke, 'points' | 'width'>[]): Box | null {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity]
  let reach = 0
  for (const s of strokes) {
    reach = Math.max(reach, s.width * 4, 14)
    for (const [x, y] of s.points) {
      x0 = Math.min(x0, x * INK_REF)
      x1 = Math.max(x1, x * INK_REF)
      y0 = Math.min(y0, y * INK_REF)
      y1 = Math.max(y1, y * INK_REF)
    }
  }
  if (!Number.isFinite(x0)) return null
  const pad = reach + 40
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 }
}

/**
 * Paints strokes onto a canvas already set up in world pixels (scaled by `k`, moved so the board's origin is where
 * it should be). A rainbow pen is a gradient on the board; here its own colour stands in for it.
 */
export function paintStrokes(ctx: CanvasRenderingContext2D, strokes: Pick<Stroke, 'kind' | 'style' | 'color' | 'width' | 'points'>[], k: number): void {
  ctx.lineJoin = 'round'
  for (const s of strokes) {
    const p = paint(s)
    ctx.globalAlpha = p.opacity
    ctx.lineCap = p.cap
    ctx.strokeStyle = p.stroke === 'rainbow' ? s.color : p.stroke
    // Thin lines stay visible when a big board is shrunk to fit.
    ctx.lineWidth = Math.max(s.width, 2.5 / k)
    ctx.setLineDash(p.dash ? p.dash.split(' ').map(Number) : [])
    ctx.stroke(new Path2D(strokePath(s, 1)))
  }
  ctx.globalAlpha = 1
  ctx.setLineDash([])
}

/** What the student has drawn, as a JPEG data URL on white paper, or null when there is nothing to show. */
export function renderWork(strokes: Stroke[]): string | null {
  const box = workBox(strokes)
  if (!box) return null
  const canvas = document.createElement('canvas')
  const draw = (k: number) => {
    canvas.width = Math.max(1, Math.round(box.w * k))
    canvas.height = Math.max(1, Math.round(box.h * k))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.scale(k, k)
    ctx.translate(-box.x, -box.y)
    paintStrokes(ctx, strokes, k)
  }
  let k = Math.min(1, MAX_SIDE / Math.max(box.w, box.h))
  for (let attempt = 0; attempt < 5; attempt++) {
    draw(k)
    for (const quality of [0.85, 0.7]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality)
      if (dataUrl.length <= TUTOR_IMAGE_CHARS) return dataUrl
    }
    k *= 0.75
  }
  return null
}
