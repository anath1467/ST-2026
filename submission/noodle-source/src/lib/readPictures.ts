// Reads the pictures in an uploaded file: a scanned PDF, the diagrams and graphs inside a PDF, or a photo of a page. Each
// page is drawn to a picture in the browser and read by an AI that can see, and what it finds is added to the text that
// was already read from the page, so everything that uses the page's text sees the diagrams too.
//
// It costs AI allowance, so it only runs when the person has asked for it (see the checkboxes on the upload pages).
import { chargeUsd, USD_PER_GBP } from '../../server/pricing'
import { KNOWN_TEXT_CHARS, MAX_PICTURE_PAGES, PICTURE_CHARS, PICTURES_PER_REQUEST } from '../../shared/pictures'
import { ApiError, readPictures } from './api'
import { ACCEPTED_FILES, cleanText, loadPdfjs, MAX_PAGES, MAX_UPLOAD_BYTES } from './extract'
import { fitWithin } from './tutorImage'

export const IMAGE_EXTS = '.png,.jpg,.jpeg,.webp'
/** What a file picker takes when pictures are to be read: everything else, and photos. */
export const ACCEPTED_WITH_PICTURES = `${ACCEPTED_FILES},${IMAGE_EXTS}`

export const isImageFile = (file: Pick<File, 'name' | 'type'>) => /\.(png|jpe?g|webp)$/i.test(file.name) || file.type.startsWith('image/')
export const isPdfFile = (file: Pick<File, 'name'>) => /\.pdf$/i.test(file.name)
/** Can this file's pictures be read? PDFs and photos can. A PowerPoint's pictures are not drawn, so it keeps its text only. */
export const canReadPictures = (file: Pick<File, 'name' | 'type'>) => isPdfFile(file) || isImageFile(file)

// ---------------------------------------------------------------- cost

/**
 * Page reading runs on a University-hosted model on ELM (see ELM_TASK_MODELS in server/provider.ts). ELM bills nothing for
 * those, and so an allowance is charged nothing: chargeUsd says so, and this asks it, so that if the model is ever changed
 * to one that costs, the figures shown follow.
 */
const MODEL = 'Qwen/Qwen3.5-397B-A17B-FP8'
/** A page drawn at this size, with its known text, is about this many tokens in. Measured on 2026-10-27: three pictures took 2,170 tokens in all, and a dense page writes more than a graph, so this leans high. */
const TOKENS_IN_PER_PAGE = 750
const TOKENS_OUT_PER_PAGE = 250

/** About what reading `pages` pages takes from the AI allowance, in pounds. Nothing, while it runs on a free hosted model. */
export function estimateReadGbp(pages: number): number {
  return chargeUsd('elm', MODEL, Math.max(0, pages) * TOKENS_IN_PER_PAGE, Math.max(0, pages) * TOKENS_OUT_PER_PAGE) / USD_PER_GBP
}

/** "free", or "about 0.15p a page", for beside a checkbox. */
export function perPageLabel(): string {
  const pence = estimateReadGbp(1) * 100
  if (pence === 0) return 'free'
  return `about ${pence < 1 ? Number(pence.toFixed(2)) : Math.round(pence)}p a page`
}

/** The sentence about cost that goes beside the checkbox, true to what it will really cost. */
export function readingCostNote(): string {
  return perPageLabel() === 'free' ? 'It is free and does not use your AI allowance.' : `It uses your AI allowance, ${perPageLabel()}.`
}

// ---------------------------------------------------------------- joining and batching

export function batchesOf<T>(items: T[], size = PICTURES_PER_REQUEST): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

/** The text a page already had, and what its picture added, as one text. */
export function mergePageText(known: string, added: string): string {
  const extra = cleanText(added).trim()
  if (!extra) return known
  return known ? `${known}\n${extra}` : extra
}

// ---------------------------------------------------------------- drawing

/** A canvas as a JPEG data URL small enough to send, smaller and smaller until it fits. White behind it. */
export function canvasToJpeg(source: HTMLCanvasElement): string {
  let canvas = source
  for (let attempt = 0; attempt < 6; attempt++) {
    for (const quality of [0.8, 0.65, 0.5]) {
      const url = canvas.toDataURL('image/jpeg', quality)
      if (url.length <= PICTURE_CHARS) return url
    }
    const next = document.createElement('canvas')
    next.width = Math.max(1, Math.round(canvas.width * 0.75))
    next.height = Math.max(1, Math.round(canvas.height * 0.75))
    const ctx = next.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, next.width, next.height)
    ctx.drawImage(canvas, 0, 0, next.width, next.height)
    canvas = next
  }
  throw new Error('A page is too detailed to send. Try a smaller scan.')
}

/** The longest side of a page sent to be read. Enough for small print and the labels on a diagram. */
const SIDE = 1400

async function drawImage(file: Blob): Promise<string> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('That is not a picture Noodle can read. Try a PNG, JPEG or WebP.')
  }
  try {
    const { w, h } = fitWithin(bitmap.width, bitmap.height, SIDE)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(bitmap, 0, 0, w, h)
    return canvasToJpeg(canvas)
  } finally {
    bitmap.close()
  }
}

// ---------------------------------------------------------------- reading a file

export interface PictureReading {
  /** The text of each page, with what its picture added. */
  pages: string[]
  /** Pages whose pictures were read. */
  read: number
  /** Pages whose pictures could not be read. They keep their text. */
  failed: number
  /** Pages past the limit, which keep their text and are not read as pictures. */
  skipped: number
  /** Why reading stopped early, such as the allowance running out. */
  stopped?: string
}

/** A line for under the file: what was read, and what was not. */
export function describeReading(r: PictureReading): string {
  const parts = [`Read the pictures on ${r.read} ${r.read === 1 ? 'page' : 'pages'}`]
  if (r.failed) parts.push(`${r.failed} could not be read`)
  if (r.skipped) parts.push(`${r.skipped} past the first ${MAX_PICTURE_PAGES} kept their text only`)
  if (r.stopped) parts.push(r.stopped)
  return parts.join(', ')
}

/** Errors that mean no further request will work, so the rest of the file is not tried. */
const stops = (err: unknown) => err instanceof ApiError && [401, 402, 403, 429].includes(err.status)

/**
 * Reads a PDF or a photo, adding what its pictures show to each page's text. `onProgress` is told how many pages have
 * been read of how many will be. A batch that cannot be read leaves its pages with their text, and the rest carry on.
 */
export async function readFileWithPictures(file: File, opts: { onProgress?: (done: number, total: number) => void; signal?: AbortSignal } = {}): Promise<PictureReading> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('That file is over 100 MB. Split it or paste the relevant section instead.')
  const { onProgress, signal } = opts

  // What there is to read: each page's text so far, and a way to draw its picture when its turn comes.
  let texts: string[]
  let draw: (index: number) => Promise<string>
  if (isImageFile(file)) {
    texts = ['']
    draw = () => drawImage(file)
  } else {
    const head = new Uint8Array(await file.slice(0, 4).arrayBuffer())
    if (![0x25, 0x50, 0x44, 0x46].every((b, i) => head[i] === b)) throw new Error('That file is not a real PDF.')
    const pdfjs = await loadPdfjs()
    const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
    if (pdf.numPages > MAX_PAGES) throw new Error(`That PDF has more than ${MAX_PAGES} pages. Split it into parts.`)
    texts = []
    for (let i = 1; i <= pdf.numPages; i++) {
      const content = await (await pdf.getPage(i)).getTextContent()
      texts.push(cleanText(content.items.map((item) => ('str' in item ? item.str : '')).join(' ').replace(/\s+/g, ' ').trim()))
    }
    draw = async (index) => {
      const page = await pdf.getPage(index + 1)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: fitWithin(base.width, base.height, SIDE).w / base.width })
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(viewport.width))
      canvas.height = Math.max(1, Math.round(viewport.height))
      const ctx = canvas.getContext('2d')!
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      await page.render({ canvas, viewport }).promise
      return canvasToJpeg(canvas)
    }
  }

  const total = Math.min(texts.length, MAX_PICTURE_PAGES)
  const pages = [...texts]
  const result: PictureReading = { pages, read: 0, failed: 0, skipped: texts.length - total }
  onProgress?.(0, total)
  let done = 0
  for (const batch of batchesOf(Array.from({ length: total }, (_, i) => i))) {
    if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError')
    if (result.stopped) {
      result.failed += batch.length
      continue
    }
    try {
      const pictures = []
      for (const index of batch) pictures.push({ page: index + 1, image: await draw(index), known: texts[index].slice(0, KNOWN_TEXT_CHARS) })
      const reply = await readPictures({ pictures }, signal)
      for (const entry of reply.pages) {
        const index = entry.page - 1
        if (index >= 0 && index < pages.length) pages[index] = mergePageText(texts[index], entry.text)
      }
      result.read += batch.length
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err
      if (stops(err)) result.stopped = (err as Error).message
      result.failed += batch.length
    }
    done += batch.length
    onProgress?.(done, total)
  }
  if (!result.read && !pages.some((p) => p.trim())) throw new Error(result.stopped || 'Noodle could not read any text or pictures in that file.')
  return result
}
