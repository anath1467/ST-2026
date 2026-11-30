// Turns an uploaded PDF or PowerPoint into printable slides, keeping where each bit of text sits
// so annotations can point at the exact phrase they are about.
import { loadPdfjs } from './extract'
import { isPdf, type SetFile } from './files'
import type { PptxSlide } from './pptx'

/** A run of text on the slide. Position and size are fractions of the slide. */
export interface Span {
  text: string
  x: number
  y: number
  w: number
  h: number
}

export interface RenderedSlide {
  aspect: number
  /** Printout image for PDFs. */
  image?: string
  /** Layout for PowerPoint slides, drawn as HTML. */
  pptx?: PptxSlide
  spans: Span[]
}

export const MAX_SLIDES = 60

export async function renderSlides(file: Pick<SetFile, 'name' | 'blob'>, onSlide: (slide: RenderedSlide, index: number, total: number) => void, signal: AbortSignal) {
  if (isPdf(file)) return renderPdf(file.blob, onSlide, signal)
  const { readPptx } = await import('./pptx')
  const slides = (await readPptx(file.blob)).slice(0, MAX_SLIDES)
  slides.forEach((s, i) => {
    // Rough positions until the slide is drawn and measured on screen.
    const spans: Span[] = s.shapes.flatMap((shape) => (shape.paragraphs ?? []).map((p, j) => ({ text: p.text, x: shape.x, y: shape.y + j * p.size * 1.6 * s.aspect, w: shape.w, h: p.size * 1.3 * s.aspect })))
    onSlide({ aspect: s.aspect, pptx: s, spans }, i, slides.length)
  })
}

async function renderPdf(blob: Blob, onSlide: (slide: RenderedSlide, index: number, total: number) => void, signal: AbortSignal) {
  const pdfjs = await loadPdfjs()
  const pdf = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise
  const total = Math.min(pdf.numPages, MAX_SLIDES)
  for (let i = 1; i <= total; i++) {
    if (signal.aborted) return
    const page = await pdf.getPage(i)
    const base = page.getViewport({ scale: 1 })
    const viewport = page.getViewport({ scale: Math.min(2.5, 1400 / base.width) })
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(viewport.width)
    canvas.height = Math.round(viewport.height)
    await page.render({ canvas, viewport }).promise
    const image = await new Promise<string>((resolve) => canvas.toBlob((b) => resolve(URL.createObjectURL(b!)), 'image/jpeg', 0.88))

    const content = await page.getTextContent()
    const spans: Span[] = []
    for (const item of content.items) {
      if (!('str' in item) || !item.str.trim()) continue
      const [, , c, d, e, f] = item.transform
      const size = Math.hypot(c, d)
      const [x1, y1] = viewport.convertToViewportPoint(e, f) as number[]
      const [x2, y2] = viewport.convertToViewportPoint(e + item.width, f + size) as number[]
      const box = { x: Math.min(x1, x2) / viewport.width, y: Math.min(y1, y2) / viewport.height, w: Math.abs(x2 - x1) / viewport.width, h: Math.abs(y2 - y1) / viewport.height }
      // One box per word, sharing the item's width by letter count. Close enough to drag across.
      for (const m of item.str.matchAll(/\S+/g)) {
        const at = (m.index ?? 0) / item.str.length
        spans.push({ text: m[0], x: box.x + box.w * at, y: box.y, w: box.w * (m[0].length / item.str.length), h: box.h })
      }
    }
    onSlide({ aspect: viewport.width / viewport.height, image, spans }, i - 1, total)
  }
}

/** A page of plain notes, laid out like a printed handout. */
export function textPage(text: string): RenderedSlide {
  const aspect = 1 / 1.25
  const paragraphs = text
    .split(/\n+/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => ({ text: t, size: 0.03, bold: false, bullet: false }))
  return { aspect, pptx: { aspect, text, shapes: [{ kind: 'text', x: 0.08, y: 0.06, w: 0.84, h: 0.88, paragraphs }] }, spans: [] }
}

const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ')

/** Find where a quoted phrase sits on the slide, as a box around it. */
export function locate(spans: Span[], quote: string): Span | null {
  const tries = [quote, quote.split(/\s+/).slice(0, 2).join(' '), [...quote.split(/\s+/)].sort((a, b) => b.length - a.length)[0] ?? '']
  // One long string with a map back to the span each character came from.
  let full = ''
  const owner: number[] = []
  spans.forEach((s, i) => {
    const t = norm(s.text) + ' '
    full += t
    for (let k = 0; k < t.length; k++) owner.push(i)
  })
  for (const attempt of tries) {
    const q = norm(attempt).trim()
    if (q.length < 3) continue
    const at = full.indexOf(q)
    if (at === -1) continue
    const hit = [...new Set(owner.slice(at, at + q.length))].map((i) => spans[i])
    // Stay on the first line of the match so the ink circle hugs one phrase.
    const first = hit[0]
    const line = hit.filter((s) => Math.abs(s.y - first.y) < first.h * 0.6)
    const x = Math.min(...line.map((s) => s.x))
    const y = Math.min(...line.map((s) => s.y))
    return {
      text: attempt,
      x,
      y,
      w: Math.max(...line.map((s) => s.x + s.w)) - x,
      h: Math.max(...line.map((s) => s.y + s.h)) - y,
    }
  }
  return null
}
