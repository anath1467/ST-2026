// A small PowerPoint reader: slide text in order, plus where each text box and picture sits,
// so a slide can be redrawn as a simple printout. Themes, charts and effects are left out.
import JSZip from 'jszip'

export interface PptxParagraph {
  text: string
  /** Font size as a fraction of the slide width. */
  size: number
  bold: boolean
  bullet: boolean
}

export interface PptxShape {
  kind: 'text' | 'image'
  /** Position and size as fractions of the slide. */
  x: number
  y: number
  w: number
  h: number
  paragraphs?: PptxParagraph[]
  src?: string
  title?: boolean
}

export interface PptxSlide {
  aspect: number
  shapes: PptxShape[]
  text: string
}

type Box = { x: number; y: number; w: number; h: number }
type Transform = (b: Box) => Box

const kids = (el: Element | null | undefined, name: string) => (el ? Array.from(el.children).filter((c) => c.localName === name) : [])
const kid = (el: Element | null | undefined, name: string) => kids(el, name)[0]
const num = (el: Element | undefined, attr: string) => Number(el?.getAttribute(attr) ?? 0)

function parse(xml: string) {
  // Office files never need a DOCTYPE or custom entities. Refusing them rules out entity expansion bombs.
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('That PowerPoint file has unsupported content.')
  return new DOMParser().parseFromString(xml, 'application/xml')
}

/** Largest a deck may grow to once unzipped, and the most files it may hold. Stops a small zip that expands enormously. */
const MAX_UNZIPPED_BYTES = 600_000_000
const MAX_ENTRIES = 10_000

function checkZip(zip: JSZip) {
  const entries = Object.values(zip.files)
  if (entries.length > MAX_ENTRIES) throw new Error('That PowerPoint file has too many parts to open safely.')
  // JSZip records each entry's declared size without unpacking it.
  const total = entries.reduce((n, f) => n + ((f as unknown as { _data?: { uncompressedSize?: number } })._data?.uncompressedSize ?? 0), 0)
  if (total > MAX_UNZIPPED_BYTES) throw new Error('That PowerPoint file is too large once unpacked.')
}

function resolvePath(base: string, target: string) {
  const parts = base.split('/').slice(0, -1)
  for (const seg of target.split('/')) {
    if (seg === '..') parts.pop()
    else if (seg !== '.') parts.push(seg)
  }
  return parts.join('/')
}

async function rels(zip: JSZip, path: string): Promise<Record<string, string>> {
  const relPath = path.replace(/([^/]+)$/, '_rels/$1.rels')
  const xml = await zip.file(relPath)?.async('string')
  if (!xml) return {}
  const out: Record<string, string> = {}
  for (const r of Array.from(parse(xml).getElementsByTagName('Relationship'))) {
    out[r.getAttribute('Id')!] = resolvePath(path, r.getAttribute('Target')!)
  }
  return out
}

function xfrmBox(el: Element | undefined): Box | null {
  const off = kid(el, 'off')
  const ext = kid(el, 'ext')
  if (!off || !ext) return null
  return { x: num(off, 'x'), y: num(off, 'y'), w: num(ext, 'cx'), h: num(ext, 'cy') }
}

type Placeholder = { type: string; idx: string; box: Box }

function placeholderInfo(sp: Element) {
  const nv = kid(sp, 'nvSpPr') ?? kid(sp, 'nvPicPr')
  const ph = kid(kid(nv, 'nvPr'), 'ph')
  if (!ph) return null
  return { type: ph.getAttribute('type') ?? 'body', idx: ph.getAttribute('idx') ?? '' }
}

function collectPlaceholders(doc: Document): Placeholder[] {
  const out: Placeholder[] = []
  for (const sp of Array.from(doc.getElementsByTagName('p:sp'))) {
    const info = placeholderInfo(sp)
    const box = xfrmBox(kid(kid(sp, 'spPr'), 'xfrm'))
    if (info && box) out.push({ ...info, box })
  }
  return out
}

const isTitle = (type: string) => type === 'title' || type === 'ctrTitle'

export async function readPptx(file: Blob): Promise<PptxSlide[]> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  checkZip(zip)
  const presPath = 'ppt/presentation.xml'
  const pres = parse((await zip.file(presPath)?.async('string')) ?? '')
  const size = pres.getElementsByTagName('p:sldSz')[0]
  const W = num(size, 'cx') || 12192000
  const H = num(size, 'cy') || 6858000
  const presRels = await rels(zip, presPath)
  const order = Array.from(pres.getElementsByTagName('p:sldId')).map((s) => presRels[s.getAttribute('r:id') ?? ''])
  const slidePaths = order.filter((p) => p && zip.file(p))

  const layoutCache = new Map<string, Placeholder[]>()
  async function inherited(path: string): Promise<Placeholder[]> {
    if (!layoutCache.has(path)) {
      const xml = await zip.file(path)?.async('string')
      layoutCache.set(path, xml ? collectPlaceholders(parse(xml)) : [])
    }
    return layoutCache.get(path)!
  }

  const slides: PptxSlide[] = []
  for (const path of slidePaths) {
    const doc = parse(await zip.file(path)!.async('string'))
    const slideRels = await rels(zip, path)
    const layoutPath = Object.values(slideRels).find((t) => t.includes('slideLayouts/'))
    const layout = layoutPath ? await inherited(layoutPath) : []
    const masterPath = layoutPath ? Object.values(await rels(zip, layoutPath)).find((t) => t.includes('slideMasters/')) : undefined
    const master = masterPath ? await inherited(masterPath) : []

    const findPh = (info: { type: string; idx: string }) => {
      for (const list of [layout, master]) {
        const hit = (info.idx && list.find((p) => p.idx === info.idx)) || list.find((p) => p.type === info.type || (isTitle(p.type) && isTitle(info.type)))
        if (hit) return hit.box
      }
      return null
    }

    const shapes: PptxShape[] = []
    const texts: string[] = []
    const frac = (b: Box) => ({ x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H })

    async function walk(tree: Element, map: Transform) {
      for (const el of Array.from(tree.children)) {
        if (el.localName === 'grpSp') {
          const x = kid(kid(el, 'grpSpPr'), 'xfrm')
          const off = xfrmBox(x)
          const chOff = kid(x, 'chOff')
          const chExt = kid(x, 'chExt')
          if (off && chOff && chExt) {
            const sx = off.w / (num(chExt, 'cx') || 1)
            const sy = off.h / (num(chExt, 'cy') || 1)
            const inner: Transform = (b) => map({ x: off.x + (b.x - num(chOff, 'x')) * sx, y: off.y + (b.y - num(chOff, 'y')) * sy, w: b.w * sx, h: b.h * sy })
            await walk(el, inner)
          } else await walk(el, map)
        } else if (el.localName === 'sp' || el.localName === 'graphicFrame') {
          const info = placeholderInfo(el)
          const own = xfrmBox(kid(kid(el, 'spPr'), 'xfrm')) ?? xfrmBox(kid(el, 'xfrm'))
          const title = !!info && isTitle(info.type)
          const box =
            own ?? (info ? findPh(info) : null) ?? (title ? { x: W * 0.05, y: H * 0.04, w: W * 0.9, h: H * 0.16 } : { x: W * 0.06, y: H * 0.24, w: W * 0.88, h: H * 0.68 })
          const paragraphs: PptxParagraph[] = []
          for (const p of Array.from(el.getElementsByTagName('a:p'))) {
            const runs = Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent ?? '')
            const text = runs.join('').trim()
            if (!text) continue
            const rPr = p.getElementsByTagName('a:rPr')[0] ?? p.getElementsByTagName('a:endParaRPr')[0]
            const pt = Number(rPr?.getAttribute('sz') ?? 0) / 100 || (title ? 32 : 18)
            const lvl = kid(p, 'pPr')?.getAttribute('lvl')
            paragraphs.push({
              text,
              size: pt / (W / 12700),
              bold: rPr?.getAttribute('b') === '1' || title,
              bullet: !title && info?.type !== 'ctrTitle' && (!!info || lvl != null) && !kid(kid(p, 'pPr'), 'buNone'),
            })
          }
          if (paragraphs.length) {
            shapes.push({ kind: 'text', ...frac(map(box)), paragraphs, title })
            texts.push(paragraphs.map((p) => p.text).join('. '))
          }
        } else if (el.localName === 'pic') {
          const box = xfrmBox(kid(kid(el, 'spPr'), 'xfrm'))
          const embed = el.getElementsByTagName('a:blip')[0]?.getAttribute('r:embed')
          const target = embed ? slideRels[embed] : undefined
          if (box && target && /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(target)) {
            const data = await zip.file(target)?.async('blob')
            if (data) {
              const type = target.toLowerCase().endsWith('.svg') ? 'image/svg+xml' : ''
              shapes.push({ kind: 'image', ...frac(map(box)), src: URL.createObjectURL(type ? new Blob([data], { type }) : data) })
            }
          }
        }
      }
    }

    const tree = doc.getElementsByTagName('p:spTree')[0]
    if (tree) await walk(tree, (b) => b)
    slides.push({ aspect: W / H, shapes, text: texts.join('. ').replace(/\s+/g, ' ').trim() })
  }
  return slides
}
