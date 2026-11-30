// Turns a whiteboard into a picture or a PDF: the paper, the pinned question and every mark, as they look on the board.
import { fileSafe, downloadBlob, pdfFromJpegs } from './exportSheets'
import { contentBox, questionBox, type BoardQuestion, type BoardTemplate } from './tutorBoards'
import { DOT_STEP, RULE_STEP } from './boardView'
import type { Stroke } from './ink'
import { paintStrokes } from './tutorImage'

export interface ExportableBoard {
  title: string
  template: BoardTemplate
  strokes: Stroke[]
  question: BoardQuestion | null
}

/** The longest side of an exported picture, in pixels. Big enough to print, small enough to open anywhere. */
const MAX_SIDE = 2400
/** An empty board still exports as a page, this big in world pixels. */
const MIN_W = 1200
const MIN_H = 800
const MARGIN = 60

const PAPER = 'rgba(96,140,200,0.4)'

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('The question picture could not be drawn.'))
    img.src = src
  })
}

/** Paints the paper pattern over the world box (x, y, w, h), so the same lines and dots land where they do on screen. */
function paintPaper(ctx: CanvasRenderingContext2D, template: BoardTemplate, x: number, y: number, w: number, h: number, k: number) {
  if (template === 'blank') return
  ctx.fillStyle = PAPER
  ctx.strokeStyle = PAPER
  ctx.lineWidth = Math.max(1, 1.5 / k)
  if (template === 'dots') {
    const r = Math.max(1, 1.2 / k)
    for (let gx = Math.floor(x / DOT_STEP) * DOT_STEP; gx <= x + w; gx += DOT_STEP) {
      for (let gy = Math.floor(y / DOT_STEP) * DOT_STEP; gy <= y + h; gy += DOT_STEP) {
        ctx.beginPath()
        ctx.arc(gx, gy, r, 0, Math.PI * 2)
        ctx.fill()
      }
    }
    return
  }
  ctx.beginPath()
  for (let gy = Math.floor(y / RULE_STEP) * RULE_STEP; gy <= y + h; gy += RULE_STEP) {
    ctx.moveTo(x, gy)
    ctx.lineTo(x + w, gy)
  }
  if (template === 'grid') {
    for (let gx = Math.floor(x / RULE_STEP) * RULE_STEP; gx <= x + w; gx += RULE_STEP) {
      ctx.moveTo(gx, y)
      ctx.lineTo(gx, y + h)
    }
  }
  ctx.stroke()
}

/** The whole board drawn on a canvas, cropped to what is on it with a margin. */
export async function renderBoard(board: ExportableBoard): Promise<HTMLCanvasElement> {
  const content = contentBox(board.strokes, board.question)
  // Room around the content, and never smaller than a page.
  const w = Math.max(MIN_W, (content?.w ?? 0) + MARGIN * 2)
  const h = Math.max(MIN_H, (content?.h ?? 0) + MARGIN * 2)
  const cx = content ? content.x + content.w / 2 : 0
  const cy = content ? content.y + content.h / 2 : 0
  const [x, y] = [cx - w / 2, cy - h / 2]
  const k = Math.min(1, MAX_SIDE / Math.max(w, h))

  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(w * k))
  canvas.height = Math.max(1, Math.round(h * k))
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.scale(k, k)
  ctx.translate(-x, -y)

  paintPaper(ctx, board.template, x, y, w, h, k)

  const q = board.question ? questionBox(board.question) : null
  if (board.question && q) {
    const img = await loadImage(board.question.image)
    ctx.drawImage(img, q.x, q.y, q.w, q.h)
    ctx.strokeStyle = '#111827'
    ctx.lineWidth = Math.max(2, 2 / k)
    ctx.strokeRect(q.x, q.y, q.w, q.h)
  }
  paintStrokes(ctx, board.strokes, k)
  return canvas
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not make the file.'))), type, quality))

/** Saves the board as a PNG picture or a one-page PDF. */
export async function downloadBoard(board: ExportableBoard, kind: 'png' | 'pdf'): Promise<void> {
  const canvas = await renderBoard(board)
  const name = fileSafe(board.title || 'whiteboard')
  if (kind === 'png') return downloadBlob(await toBlob(canvas, 'image/png'), `${name}.png`)
  const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer())
  // 842 points is an A4 page's width, landscape; the page's height follows the board's shape.
  downloadBlob(pdfFromJpegs([{ jpeg, width: canvas.width, height: canvas.height }], 842), `${name}.pdf`)
}
