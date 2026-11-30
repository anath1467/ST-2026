import { motion } from 'motion/react'
import { useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { PptxSlide } from '../lib/pptx'
import type { Rect } from '../lib/rooms'
import { locate, type RenderedSlide, type Span } from '../lib/slideRender'

// A slide printed onto paper with inked notes in the margin, OneNote style. Used by the
// AI annotations page and by Lecture Rooms, where classmates pin their own notes.

/** Pen colours on white paper, so they stay the same in both themes. */
export const INKS = ['#2563eb', '#db2777', '#059669', '#ea580c']

export interface SheetNote {
  key: string
  text: ReactNode
  color: string
  /** A phrase on the slide to circle and point at. */
  quote?: string
  /** Or a spot on the slide, as fractions of its size. */
  point?: { x: number; y: number }
  /** Or highlighted text: boxes to colour in. The note points at the last one. */
  rects?: Rect[]
  /** Small line under the note, like who wrote it. */
  meta?: ReactNode
}

export interface Highlight {
  rects: Rect[]
  quote: string
  /** Where the note points: the end of the highlight. */
  x: number
  y: number
}

/** Boxes for the words from `a` to `b` (in reading order), merged into one box per line. */
function rectsFor(words: Span[], a: number, b: number): Rect[] {
  const lines: { x: number; y: number; r: number; b: number }[] = []
  for (const w of words.slice(Math.min(a, b), Math.max(a, b) + 1)) {
    const cur = lines[lines.length - 1]
    if (cur && Math.abs(w.y + w.h / 2 - (cur.y + cur.b) / 2) < w.h * 0.6) {
      cur.x = Math.min(cur.x, w.x)
      cur.y = Math.min(cur.y, w.y)
      cur.r = Math.max(cur.r, w.x + w.w)
      cur.b = Math.max(cur.b, w.y + w.h)
    } else lines.push({ x: w.x, y: w.y, r: w.x + w.w, b: w.y + w.h })
  }
  return lines.slice(0, 24).map((l) => ({ x: l.x, y: l.y, w: l.r - l.x, h: l.b - l.y }))
}

/** The word nearest a point, counting distance down the page twice as much as across it. */
function nearestWord(words: Span[], px: number, py: number): number {
  let best = -1
  let bestD = Infinity
  words.forEach((w, i) => {
    const dx = px < w.x ? w.x - px : px > w.x + w.w ? px - (w.x + w.w) : 0
    const dy = py < w.y ? w.y - py : py > w.y + w.h ? py - (w.y + w.h) : 0
    const d = dx * dx + 4 * dy * dy
    if (d < bestD) {
      bestD = d
      best = i
    }
  })
  return best
}

/** Draws a PowerPoint slide as HTML, then reports where each paragraph landed. */
function PptxPrint({ slide, onMeasure }: { slide: PptxSlide; onMeasure: (spans: Span[]) => void }) {
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const root = box.current!
    const measure = () => {
      const r = root.getBoundingClientRect()
      if (!r.width) return
      // One box per word, read straight from where the browser laid the text out.
      const words: Span[] = []
      const range = document.createRange()
      for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-text]'))) {
        const node = el.firstChild
        if (!node || node.nodeType !== Node.TEXT_NODE) continue
        for (const m of (node.textContent ?? '').matchAll(/\S+/g)) {
          range.setStart(node, m.index ?? 0)
          range.setEnd(node, (m.index ?? 0) + m[0].length)
          const b = range.getBoundingClientRect()
          if (b.width) words.push({ text: m[0], x: (b.left - r.left) / r.width, y: (b.top - r.top) / r.height, w: b.width / r.width, h: b.height / r.height })
        }
      }
      onMeasure(words)
    }
    measure()
    void document.fonts.ready.then(measure)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slide])
  return (
    <div ref={box} className="relative size-full overflow-hidden bg-white text-[#1f2937] [container-type:inline-size]">
      {slide.shapes.map((s, i) => {
        const box = { left: `${s.x * 100}%`, top: `${s.y * 100}%`, width: `${s.w * 100}%`, height: `${s.h * 100}%` }
        if (s.kind === 'image') return <img key={i} src={s.src} alt="" className="absolute object-contain" style={box} />
        return (
          <div key={i} className="absolute flex flex-col justify-start overflow-hidden leading-tight" style={box}>
            {s.paragraphs!.map((p, j) => (
              <p key={j} style={{ fontSize: `${p.size * 100}cqw`, fontWeight: p.bold ? 700 : 400 }} className="mb-[0.3em]">
                {p.bullet ? '• ' : ''}
                <span data-text={p.text}>{p.text}</span>
              </p>
            ))}
          </div>
        )
      })}
    </div>
  )
}

/** A hand-drawn loop around a phrase: an ellipse that overshoots its start a little. */
function inkLoop(x: number, y: number, w: number, h: number) {
  const cx = x + w / 2
  const cy = y + h / 2
  const rx = w / 2 + 6
  const ry = h / 2 + 2.5
  return `M${cx - rx * 0.9} ${cy - ry * 0.5} C${cx - rx * 0.6} ${cy - ry * 1.3}, ${cx + rx * 1.1} ${cy - ry * 1.2}, ${cx + rx} ${cy} S${cx - rx * 0.4} ${cy + ry * 1.35}, ${cx - rx} ${cy + ry * 0.2} S${cx - rx * 0.3} ${cy - ry * 1.1}, ${cx + rx * 0.2} ${cy - ry * 1.05}`
}

interface SheetProps {
  index: number
  slide: RenderedSlide
  gist?: string
  notes: SheetNote[]
  /** Click on the slide: where, as fractions. */
  onPick?: (x: number, y: number) => void
  /** Pointer over the slide, or null when it leaves. */
  onMove?: (point: { x: number; y: number } | null) => void
  /** Extra layers drawn in slide pixels, like live cursors or a note being written. */
  overlay?: (size: { w: number; h: number }) => ReactNode
  /** Pen strokes over the slide. Unlike `overlay`, these are kept when exporting. */
  ink?: (size: { w: number; h: number; extent: { x: number; y: number } }) => ReactNode
  /** Draw everything fully, with no scroll-in animation. Used when exporting. */
  still?: boolean
  /** With 'highlight', dragging across the slide's text picks words instead of dropping a dot. */
  tool?: 'pin' | 'highlight'
  onHighlight?: (selection: Highlight) => void
}

export function SlideSheet({ index, slide, gist, notes, onPick, onMove, overlay, ink, still = false, tool = 'pin', onHighlight }: SheetProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const figure = useRef<HTMLElement>(null)
  // The white space under the slide, down to the next slide (or the end of the paper), in pixels. Ink can be drawn in it.
  const [below, setBelow] = useState(0)
  const noteRefs = useRef<(HTMLDivElement | null)[]>([])
  const gistRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [heights, setHeights] = useState<number[]>([])
  const [gistH, setGistH] = useState(0)
  const [measured, setMeasured] = useState<Span[] | null>(null)
  const spans = measured ?? slide.spans
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null)
  const highlighting = tool === 'highlight' && !!onHighlight && spans.length > 0

  useLayoutEffect(() => {
    const el = wrap.current!
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useLayoutEffect(() => {
    const fig = figure.current
    const box = wrap.current
    if (!fig || !box) return
    const measure = () => {
      const next = fig.nextElementSibling
      const gap = next ? next.getBoundingClientRect().top - box.getBoundingClientRect().bottom - 6 : 24
      setBelow(Math.max(0, Math.round(gap)))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(fig)
    ro.observe(box)
    return () => ro.disconnect()
  }, [width])

  const placed = useMemo(() => notes.map((n) => ({ ...n, at: n.quote ? locate(spans, n.quote) : null })), [notes, spans])

  useLayoutEffect(() => {
    setHeights(noteRefs.current.slice(0, placed.length).map((n) => n?.offsetHeight ?? 40))
    setGistH(gistRef.current?.offsetHeight ?? 0)
  }, [placed, width])

  const wide = width >= 640
  const slideW = wide ? width * 0.6 : width
  const slideH = slideW / slide.aspect
  const marginX = slideW + 40

  const anchor = (n: (typeof placed)[number], i: number) =>
    n.rects?.length
      ? { x: (n.rects[n.rects.length - 1].x + n.rects[n.rects.length - 1].w) * slideW + 6, y: (n.rects[n.rects.length - 1].y + n.rects[n.rects.length - 1].h / 2) * slideH }
      : n.at
        ? { x: (n.at.x + n.at.w) * slideW + 8, y: (n.at.y + n.at.h / 2) * slideH }
        : n.point
        ? { x: n.point.x * slideW, y: n.point.y * slideH }
        : { x: slideW - 4, y: (slideH * (i + 1)) / (placed.length + 1) }

  // Notes sit beside the spot they explain, pushed down just enough not to overlap.
  const order = placed.map((n, i) => ({ i, y: anchor(n, i).y })).sort((a, b) => a.y - b.y)
  const tops: number[] = []
  let floor = gistH ? gistH + 12 : 0
  for (const { i, y } of order) {
    const h = heights[i] ?? 40
    tops[i] = Math.max(floor, y - h / 2)
    floor = tops[i] + h + 14
  }
  const height = wide ? Math.max(slideH, floor) : slideH

  const fade = () => (still ? { initial: false as const, animate: { opacity: 1 } } : { initial: { opacity: 0 }, whileInView: { opacity: 1 }, viewport: { once: true } })

  const fraction = (e: React.PointerEvent | React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
  }

  // Dragging picks whole words from where the pointer went down to where it comes up.
  const startDrag = (e: React.PointerEvent) => {
    const p = fraction(e)
    const at = nearestWord(spans, p.x, p.y)
    if (at < 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    setDrag({ from: at, to: at })
  }
  const moveDrag = (e: React.PointerEvent) => {
    if (!drag) return
    const p = fraction(e)
    const at = nearestWord(spans, p.x, p.y)
    if (at >= 0 && at !== drag.to) setDrag({ from: drag.from, to: at })
  }
  const endDrag = () => {
    if (!drag || !onHighlight) return setDrag(null)
    const rects = rectsFor(spans, drag.from, drag.to)
    const words = spans.slice(Math.min(drag.from, drag.to), Math.max(drag.from, drag.to) + 1)
    const last = rects[rects.length - 1]
    setDrag(null)
    if (!last) return
    onHighlight({
      rects,
      quote: words.map((w) => w.text).join(' ').slice(0, 300),
      x: Math.min(1, last.x + last.w),
      y: Math.min(1, last.y + last.h / 2),
    })
  }
  const liveRects = drag ? rectsFor(spans, drag.from, drag.to) : []

  return (
    <figure ref={figure} className="flex flex-col gap-3">
      <figcaption className="font-hand text-2xl text-[#475569]">Slide {index + 1}</figcaption>
      <div ref={wrap} className="relative" style={{ height: width ? height : undefined }}>
        <div
          className={`absolute left-0 top-0 overflow-hidden border border-[#cbd5e1] bg-white shadow-[0_6px_18px_rgba(15,23,42,0.18)] ${highlighting ? 'cursor-text select-none' : onPick ? 'cursor-crosshair' : ''}`}
          style={{ width: slideW, height: slideH, touchAction: highlighting ? 'none' : undefined }}
          onClick={onPick && !highlighting ? (e) => onPick(fraction(e).x, fraction(e).y) : undefined}
          onPointerDown={highlighting ? startDrag : undefined}
          onPointerMove={
            onMove || highlighting
              ? (e) => {
                  if (highlighting) moveDrag(e)
                  onMove?.(fraction(e))
                }
              : undefined
          }
          onPointerUp={highlighting ? endDrag : undefined}
          onPointerCancel={highlighting ? () => setDrag(null) : undefined}
          onPointerLeave={onMove ? () => onMove(null) : undefined}
        >
          {slide.image ? <img src={slide.image} alt={`Slide ${index + 1}`} className="size-full" draggable={false} /> : slide.pptx && <PptxPrint slide={slide.pptx} onMeasure={setMeasured} />}
          {liveRects.map((r, i) => (
            <span key={i} className="pointer-events-none absolute rounded-[3px] bg-[rgba(250,204,21,0.55)] mix-blend-multiply" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} />
          ))}
        </div>

        {width > 0 && (
          <svg className="pointer-events-none absolute inset-0 overflow-visible" width={width} height={height} aria-hidden>
            {placed.map((n, i) => {
              const a = anchor(n, i)
              const draw = still
                ? { initial: false as const, animate: { pathLength: 1, opacity: 1 } }
                : { initial: { pathLength: 0, opacity: 0 }, whileInView: { pathLength: 1, opacity: 1 }, viewport: { once: true, margin: '-60px' } }
              return (
                <g key={n.key} stroke={n.color} fill="none" strokeLinecap="round" strokeWidth={2.4}>
                  {n.rects?.map((r, j) => (
                    <motion.rect
                      key={j}
                      x={r.x * slideW - 2}
                      y={r.y * slideH - 1}
                      width={r.w * slideW + 4}
                      height={r.h * slideH + 2}
                      rx={3}
                      fill={n.color}
                      fillOpacity={0.3}
                      stroke="none"
                      style={{ mixBlendMode: 'multiply' }}
                      {...fade()}
                      transition={{ delay: i * 0.2 }}
                    />
                  ))}
                  {n.at && <motion.path d={inkLoop(n.at.x * slideW, n.at.y * slideH, n.at.w * slideW, n.at.h * slideH)} {...draw} transition={{ duration: 0.5, delay: i * 0.2 }} />}
                  {n.point && !n.at && !n.rects?.length && <circle cx={a.x} cy={a.y} r={5} fill={n.color} stroke="#fff" strokeWidth={2} />}
                  {wide && !n.at && !n.point ? (
                    // Nothing on the slide to point at, so a margin dot instead of a line.
                    <motion.circle cx={marginX - 14} cy={tops[i] + 18} r={4.5} fill={n.color} stroke="none" {...fade()} transition={{ delay: i * 0.2 + 0.3 }} />
                  ) : wide ? (
                    <motion.path
                      d={`M${a.x} ${a.y} C${Math.max(a.x + 50, slideW)} ${a.y}, ${marginX - 60} ${tops[i] + 18}, ${marginX - 8} ${tops[i] + 18}`}
                      {...draw}
                      transition={{ duration: 0.6, delay: i * 0.2 + 0.2 }}
                    />
                  ) : (
                    <motion.g {...fade()} transition={{ delay: i * 0.15 + 0.2 }}>
                      <circle cx={a.x + 4} cy={a.y} r={10} fill={n.color} stroke="none" />
                      <text x={a.x + 4} y={a.y + 4.5} textAnchor="middle" fill="#fff" stroke="none" fontSize={13} fontWeight={700}>
                        {i + 1}
                      </text>
                    </motion.g>
                  )}
                </g>
              )
            })}
          </svg>
        )}

        {width > 0 && overlay && (
          <div className="pointer-events-none absolute left-0 top-0" style={{ width: slideW, height: slideH }}>
            {overlay({ w: slideW, h: slideH })}
          </div>
        )}

        {wide && (
          <div className="absolute top-0" style={{ left: marginX, width: width - marginX }}>
            {gist && (
              <motion.div ref={gistRef} {...fade()} className="font-hand text-3xl font-bold leading-none text-[#0f172a]">
                <span className="bg-[linear-gradient(transparent_62%,rgba(250,204,21,0.55)_62%)]">{gist}</span>
              </motion.div>
            )}
            {placed.map((n, i) => (
              <motion.div
                key={n.key}
                ref={(el) => {
                  noteRefs.current[i] = el
                }}
                {...(still ? { initial: false as const, animate: { opacity: 1, x: 0 } } : { initial: { opacity: 0, x: -10 }, whileInView: { opacity: 1, x: 0 }, viewport: { once: true, margin: '-60px' } })}
                transition={{ delay: i * 0.2 + 0.5, duration: 0.35 }}
                className="absolute left-0 right-0"
                style={{ top: tops[i] ?? 0 }}
              >
                <div className="font-hand text-[1.45rem] leading-[1.1]" style={{ color: n.color }}>
                  {n.text}
                </div>
                {n.meta}
              </motion.div>
            ))}
          </div>
        )}

        {width > 0 && ink && (
          // Ink goes over everything, margin notes included, and reaches across the whole sheet so it can be written
          // in the white too, below the slide as well as beside it. It is drawn when exporting as well. The layer inside takes pointer events back when drawing.
          <div className="pointer-events-none absolute left-0 top-0" style={{ width: slideW, height: slideH }}>
            {ink({ w: slideW, h: slideH, extent: { x: width / slideW, y: (height + below) / slideH } })}
          </div>
        )}
      </div>

      {!wide && (gist || placed.length > 0) && (
        <div className="flex flex-col gap-2">
          {gist && <p className="font-hand text-3xl font-bold text-[#0f172a]">{gist}</p>}
          <ol className="flex flex-col gap-1.5">
            {placed.map((n, i) => (
              <li key={n.key} className="flex flex-col">
                <div className="flex gap-2 font-hand text-2xl leading-tight" style={{ color: n.color }}>
                  <span className="font-bold">{i + 1}.</span>
                  {n.text}
                </div>
                {n.meta}
              </li>
            ))}
          </ol>
        </div>
      )}
    </figure>
  )
}

/** The lined paper the printouts sit on. */
export function Paper({ children, innerRef }: { children: ReactNode; innerRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div ref={innerRef} className="rounded-panel border-(length:--bw) border-line bg-[#fffef8] bg-[repeating-linear-gradient(transparent_0_35px,rgba(96,140,200,0.16)_35px_36px)] p-5 shadow-(--sh-offset-m) md:p-10">
      <div className="flex flex-col gap-14">{children}</div>
    </div>
  )
}
