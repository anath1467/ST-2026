// Turns the annotated printouts into files: a PDF with one page per slide (exactly what is on
// screen, ink and all), or the notes as Markdown.
import { toCanvas } from 'html-to-image'
import type { SlideNotes } from '../../shared/types'
import { ankiText, type AnkiCard } from './anki'
import type { RoomNote } from './rooms'

export * from './anki'

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function fileSafe(name: string) {
  return name.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'lecture'
}

/** Saves cards as a file Anki can import (File > Import in Anki). */
export function downloadAnki(deck: string, cards: AnkiCard[]) {
  downloadBlob(new Blob([ankiText(deck, cards)], { type: 'text/plain;charset=utf-8' }), `${fileSafe(deck)}-anki.txt`)
}

interface PdfPage {
  jpeg: Uint8Array
  width: number
  height: number
}

/** A minimal PDF: each page is one JPEG scaled to a page `pageWidth` points wide (842 is A4 landscape). */
export function pdfFromJpegs(pages: PdfPage[], pageWidth = 720): Blob {
  const enc = new TextEncoder()
  const chunks: Uint8Array[] = []
  const offsets: number[] = []
  let length = 0
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data
    chunks.push(bytes)
    length += bytes.length
  }
  const object = (id: number, body: () => void) => {
    offsets[id] = length
    push(`${id} 0 obj\n`)
    body()
    push('\nendobj\n')
  }

  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n')
  // Objects: 1 catalog, 2 page tree, then three per page (page, contents, image).
  const first = (i: number) => 3 + i * 3
  object(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'))
  object(2, () => push(`<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${first(i)} 0 R`).join(' ')}] >>`))
  pages.forEach((p, i) => {
    const W = pageWidth
    const H = Math.round((W * p.height) / p.width)
    const page = first(i)
    const stream = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`
    object(page, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${page + 2} 0 R >> >> /Contents ${page + 1} 0 R >>`))
    object(page + 1, () => push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`))
    object(page + 2, () => {
      push(`<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>\nstream\n`)
      push(p.jpeg)
      push('\nendstream')
    })
  })

  const count = 3 + pages.length * 3
  const xref = length
  push(`xref\n0 ${count}\n0000000000 65535 f \n`)
  for (let id = 1; id < count; id++) push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`)
  push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`)
  return new Blob(chunks as BlobPart[], { type: 'application/pdf' })
}

const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()))

/** Wait until the page has drawn after a re-render, and fonts are ready. */
export async function settle() {
  await document.fonts.ready
  await frame()
  await frame()
  await new Promise((r) => setTimeout(r, 150))
}

/**
 * The style properties a cheat sheet needs to look the same when it is drawn. html-to-image copies every computed property of every
 * element by default, and a dense sheet has tens of thousands of elements (each piece of maths is dozens), so drawing it that way took
 * over a minute and could fail. These are the ones that change how text and tables are laid out; the rest are the same everywhere.
 */
const edge = (prop: string) => ['top', 'right', 'bottom', 'left'].map((side) => prop.replace('*', side))
export const SHEET_STYLE_PROPERTIES = [
  'font-family', 'font-size', 'font-weight', 'font-style', 'font-variant', 'font-feature-settings', 'font-kerning', 'line-height', 'letter-spacing', 'word-spacing',
  'color', 'text-transform', 'text-align', 'text-indent', 'text-decoration-line', 'text-decoration-color', 'text-decoration-style', 'white-space', 'overflow-wrap', 'word-break',
  'vertical-align', 'display', 'position', 'top', 'left', 'right', 'bottom', 'width', 'height', 'min-width', 'max-width', 'min-height', 'box-sizing', 'float', 'clear', 'visibility', 'opacity', 'content',
  'overflow-x', 'overflow-y', 'transform', 'transform-origin', 'background-color', 'border-collapse', 'border-spacing', 'table-layout',
  'column-count', 'column-gap', 'column-fill', 'break-inside', 'break-after',
  ...edge('margin-*'), ...edge('padding-*'), ...edge('border-*-width'), ...edge('border-*-style'), ...edge('border-*-color'),
]

/** html-to-image rejects with a bare error event when the browser cannot load the drawing, which says nothing. */
async function drawSheet(sheet: HTMLElement, index: number, options: Parameters<typeof toCanvas>[1]): Promise<HTMLCanvasElement> {
  try {
    return await toCanvas(sheet, options)
  } catch (err) {
    if (err instanceof Error && err.message) throw err
    throw new Error(`The browser could not draw page ${index + 1}.`)
  }
}

export async function exportPdf(
  sheets: HTMLElement[],
  onProgress?: (done: number, total: number) => void,
  opts: { pixelRatio?: number; background?: string; pageWidth?: number; quality?: number; styleProperties?: string[] } = {},
): Promise<Blob> {
  const pages: PdfPage[] = []
  for (let i = 0; i < sheets.length; i++) {
    onProgress?.(i, sheets.length)
    const canvas = await drawSheet(sheets[i], i, { pixelRatio: opts.pixelRatio ?? 1.6, backgroundColor: opts.background ?? '#fffef8', cacheBust: false, ...(opts.styleProperties ? { includeStyleProperties: opts.styleProperties } : {}) })
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', opts.quality ?? 0.9))
    if (!blob) throw new Error('Could not draw that slide.')
    pages.push({ jpeg: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height })
    // Give the browser a beat so a long deck does not freeze the page.
    await new Promise((r) => setTimeout(r, 0))
  }
  onProgress?.(sheets.length, sheets.length)
  return pdfFromJpegs(pages, opts.pageWidth)
}

export function lectureMarkdown(input: { title: string; pages: string[]; notes: RoomNote[]; votes: Record<string, number>; contributors: string[]; savedAt?: number }): string {
  const when = new Date(input.savedAt ?? Date.now()).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
  const out = [`# ${input.title}`, '', `Annotated together in Noodle, ${when}.${input.contributors.length ? ` Contributors: ${input.contributors.join(', ')}.` : ''}`, '']
  const pageCount = Math.max(input.pages.length, ...input.notes.map((n) => n.page + 1), 0)
  for (let i = 0; i < pageCount; i++) {
    const notes = input.notes
      .filter((n) => n.page === i)
      .sort((a, b) => (input.votes[b.id] ?? 0) - (input.votes[a.id] ?? 0) || a.created_at.localeCompare(b.created_at))
    if (!notes.length) continue
    const heading = (input.pages[i] ?? '').replace(/\s+/g, ' ').trim().slice(0, 70)
    out.push(`## Slide ${i + 1}${heading ? `: ${heading}` : ''}`, '')
    for (const n of notes) {
      const votes = input.votes[n.id] ?? 0
      out.push(`- ${n.quote ? `On "${n.quote}": ` : ''}${n.body.replace(/\n+/g, ' ')} (${n.ai ? 'Noodly' : n.author_name}${votes ? `, ${votes} ${votes === 1 ? 'person' : 'people'} found this helpful` : ''})`)
    }
    out.push('')
  }
  return out.join('\n').trimEnd() + '\n'
}

/** The AI's slide notes as Markdown: one section per annotated slide. */
export function annotationsMarkdown(input: { title: string; pages: string[]; notes: SlideNotes[] }): string {
  const out = [`# ${input.title}`, '', `Annotated with Noodle, ${new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}.`, '']
  for (const n of [...input.notes].sort((a, b) => a.slide - b.slide)) {
    const heading = (input.pages[n.slide - 1] ?? '').replace(/\s+/g, ' ').trim().slice(0, 70)
    out.push(`## Slide ${n.slide}${heading ? `: ${heading}` : ''}`, '')
    if (n.gist) out.push(`**${n.gist}**`, '')
    for (const p of n.points) out.push(`- ${p.quote ? `On "${p.quote}": ` : ''}${p.text.replace(/\n+/g, ' ')}${p.source ? ` (${p.source})` : ''}`)
    out.push('')
  }
  return out.join('\n').trimEnd() + '\n'
}
