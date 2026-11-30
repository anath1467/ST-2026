// Reads study material out of uploaded files, entirely in the browser.
import { stripUnsafe } from '../../shared/sanitize'
import { adminPages } from './adminSlides'
import { rtfText } from './rtf'

export const ACCEPTED_FILES = '.txt,.md,.markdown,.csv,.rtf,.pdf,.pptx'

/** Uploads are read in the browser, so they are bounded before anything parses them. */
export const MAX_UPLOAD_BYTES = 100_000_000
export const MAX_TEXT_BYTES = 5_000_000
export const MAX_PAGES = 1_000
/** More than any real slide or page holds. A page this long is a broken or hostile file. */
export const MAX_PAGE_CHARS = 30_000

/** Text from an uploaded file with unsafe characters removed (see shared/sanitize.ts), and capped at one page's worth. */
export function cleanText(text: string, max = MAX_PAGE_CHARS): string {
  return stripUnsafe(text).slice(0, max)
}

async function startsWith(file: Blob, bytes: number[]): Promise<boolean> {
  const head = new Uint8Array(await file.slice(0, bytes.length).arrayBuffer())
  return bytes.every((b, i) => head[i] === b)
}

/** Text of each page (PDF) or slide (PPTX). Plain text files come back as one page. */
export async function extractPages(file: File): Promise<string[]> {
  const ext = file.name.split('.').pop()?.toLowerCase()
  if (!['txt', 'md', 'markdown', 'csv', 'rtf', 'pdf', 'pptx'].includes(ext ?? '')) throw new Error('Choose a TXT, Markdown, CSV, RTF, PDF or PowerPoint file.')
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('That file is over 100 MB. Split it or paste the relevant section instead.')
  let pages: string[]
  if (ext === 'pdf') {
    // A file renamed to .pdf is not one, and pdf.js should not be handed it.
    if (!(await startsWith(file, [0x25, 0x50, 0x44, 0x46]))) throw new Error('That file is not a real PDF.')
    pages = await extractPdf(file)
  } else if (ext === 'pptx') {
    if (!(await startsWith(file, [0x50, 0x4b]))) throw new Error('That file is not a real PowerPoint file.')
    const { readPptx } = await import('./pptx')
    const slides = await readPptx(file)
    if (slides.length > MAX_PAGES) throw new Error(`That deck has more than ${MAX_PAGES} slides. Split it into parts.`)
    pages = slides.map((s) => s.text)
    if (!pages.some(Boolean)) throw new Error('No text found in those slides.')
  } else {
    if (file.size > MAX_TEXT_BYTES) throw new Error('That file is over 5 MB. Paste the relevant section instead.')
    const text = await file.text()
    // Plain text has no NUL characters. A program or archive renamed to .txt does.
    if (text.slice(0, 4_096).includes('\u0000')) throw new Error('That file does not look like plain text.')
    const plain = ext === 'rtf' ? rtfText(text) : text
    pages = plain.match(/[\s\S]{1,30000}/g) ?? ['']
  }
  return pages.map((p) => cleanText(p))
}

/** Join pages into notes, labelling each so the AI knows where slides begin. Admin slides are left out. */
export function pagesToNotes(pages: string[]): string {
  if (pages.length === 1) return pages[0].trim()
  const skip = adminPages(pages)
  return pages
    .map((p, i) => (p.trim() && !skip.has(i) ? `[Slide ${i + 1}] ${p.trim()}` : ''))
    .filter(Boolean)
    .join('\n\n')
}

async function extractPdf(file: File): Promise<string[]> {
  const pdfjs = await loadPdfjs()
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise
  if (pdf.numPages > MAX_PAGES) throw new Error(`That PDF has more than ${MAX_PAGES} pages. Split it into parts.`)
  const pages: string[] = []
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i)
    const content = await page.getTextContent()
    pages.push(
      content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
  }
  if (!pages.some(Boolean)) throw new Error('No selectable text found in that PDF. It may be a scan.')
  return pages
}

export async function loadPdfjs() {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')])
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  return pdfjs
}
