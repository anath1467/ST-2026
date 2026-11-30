import { ArrowsIn, ArrowsOut, CornersOut, MagnifyingGlassMinus, MagnifyingGlassPlus, X } from '@phosphor-icons/react'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { frame, limit, MAX_ZOOM, MIN_ZOOM, paperStyle, placePicture, START_ZOOM, toScreen, zoomAbout, type Camera } from '../lib/boardView'
import { clamp, WHITEBOARD_PAGE, type Stroke } from '../lib/ink'
import { InkLayer, type Drawing, type InkControl } from './InkLayer'

/** Where a picture sits on the board, in world pixels. `w` is its width; its height follows its shape. */
export interface PictureBox {
  x: number
  y: number
  w: number
}

/** A picture pinned to the board that moves and zooms with it, like a sticky note. It sits under the ink. */
export interface BoardPicture {
  src: string
  /** Width over height. */
  aspect: number
  alt: string
  /** The title bar's words. */
  label: string
  /** Null until the board has found it a place. The board then reports one through `onPictureBox`. */
  box: PictureBox | null
}

interface Props {
  /** Every stroke in the room. Only the whiteboard's own are shown. */
  strokes: Stroke[]
  /** Pass this to let the viewer draw or erase. Leave it out to only look and pan. */
  drawing?: Drawing
  /** The hand is the tool: dragging moves the view instead of drawing. */
  hand: boolean
  /** The paper the board is on. Dots if left out. */
  paper?: 'blank' | 'dots' | 'lines' | 'grid'
  /** The pen and other tools, docked down the left edge like Miro's. */
  tools?: ReactNode
  picture?: BoardPicture | null
  onPictureBox?: (box: PictureBox) => void
  onPictureRemove?: () => void
  /** Classmates' pens. Get a function turning board units into screen positions inside the board. */
  cursors?: (place: (x: number, y: number) => { left: number; top: number }) => ReactNode
  /** Extra buttons, shown beside Full screen. */
  toolbar?: ReactNode
  /** Anything to lay over the board, like a floating panel. It gets pointer events only where it asks for them. */
  overlay?: ReactNode
}

/**
 * A shared board with no edges. The view can be moved and zoomed like Miro's: the wheel zooms where the pointer
 * is, a trackpad or two fingers pan and pinch, and dragging with the middle or right button, the space bar or the
 * hand tool moves around. Points are in board units (1000 world pixels each) so everyone sees the same ink.
 */
export function Whiteboard({ strokes, drawing, hand, paper = 'dots', tools, picture, onPictureBox, onPictureRemove, cursors, toolbar, overlay }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [camera, setCamera] = useState<Camera>({ x: 0, y: 0, k: START_ZOOM })
  const cam = useRef(camera)
  cam.current = camera
  const [expanded, setExpanded] = useState(false)
  const [grabbing, setGrabbing] = useState(false)
  const control = useRef<InkControl | null>(null)
  const started = useRef(false)
  const overBoard = useRef(false)
  const space = useRef(false)
  const touches = useRef(new Map<number, { x: number; y: number }>())
  const gesture = useRef<
    | { kind: 'pan'; id: number; from: { x: number; y: number }; cam: Camera }
    | { kind: 'pinch'; dist: number; mid: { x: number; y: number }; cam: Camera }
    | null
  >(null)

  const mine = useMemo(() => strokes.filter((s) => s.page === WHITEBOARD_PAGE), [strokes])

  /** Sets the view, keeping the middle of the screen inside the board and the zoom in range. */
  const move = useCallback((next: Camera) => {
    const el = box.current
    const to = el ? limit(next, el.clientWidth, el.clientHeight) : next
    // The ref moves at once, so several wheel clicks in one frame add up instead of overwriting each other.
    cam.current = to
    setCamera(to)
  }, [])

  /** Zooms by `factor`, keeping the point under (px, py) where it is. */
  const zoomAt = useCallback((factor: number, px: number, py: number) => {
    const el = box.current
    if (!el) return
    const to = zoomAbout(cam.current, factor, px, py, el.clientWidth, el.clientHeight)
    cam.current = to
    setCamera(to)
  }, [])

  const zoomMiddle = (factor: number) => zoomAt(factor, size.w / 2, size.h / 2)

  /** Frames everything drawn, or goes back to the start when the board is empty. */
  const fit = useCallback(() => {
    const el = box.current
    if (!el) return
    const to = frame(mine.flatMap((s) => s.points), el.clientWidth, el.clientHeight)
    cam.current = to
    setCamera(to)
  }, [mine])

  useLayoutEffect(() => {
    const el = box.current!
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The first time the board has a size: open on what is drawn, or on the middle of an empty board.
  useEffect(() => {
    if (started.current || !size.w) return
    started.current = true
    fit()
  }, [size.w, fit])

  // A picture with no place yet goes across the top of the view as it is now.
  const needsPlace = !!picture && !picture.box
  useEffect(() => {
    if (!needsPlace || !picture || !size.w) return
    onPictureBox?.(placePicture(cam.current, size.w, size.h, picture.aspect))
    // Only when a picture arrives without a place; the view may move afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsPlace, size.w, picture?.src])

  // Filling the screen changes the board's size, so keep the middle of the view in the middle.
  const lastSize = useRef(size)
  useEffect(() => {
    const before = lastSize.current
    lastSize.current = size
    if (!before.w || !size.w || (before.w === size.w && before.h === size.h)) return
    const c = cam.current
    move({ ...c, x: c.x + (size.w - before.w) / 2, y: c.y + (size.h - before.h) / 2 })
  }, [size, move])

  // The wheel needs a listener that may cancel the page scrolling, which React's onWheel cannot.
  useEffect(() => {
    const el = box.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      // A list or panel laid over the board scrolls on its own instead of zooming the board under it.
      if ((e.target as Element | null)?.closest?.('[data-board-scroll]')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      const [px, py] = [e.clientX - r.left, e.clientY - r.top]
      // Pinching on a trackpad arrives as a wheel with ctrl held. A mouse wheel moves in whole notches. Both zoom.
      // Anything else is a trackpad swipe or a shift-wheel, which pans.
      const notches = e.deltaMode !== 0 || (e.deltaX === 0 && Number.isInteger(e.deltaY) && Math.abs(e.deltaY) >= 40)
      if (e.ctrlKey || (notches && !e.shiftKey)) {
        const amount = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY
        zoomAt(Math.exp(-amount * (e.ctrlKey ? 0.01 : 0.0015)), px, py)
      } else {
        const c = cam.current
        move({ ...c, x: c.x - (e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX), y: c.y - (e.shiftKey && !e.deltaX ? 0 : e.deltaY) })
      }
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt, move])

  // Space moves the view while held, and + - 0 zoom, when the pointer is over the board. Escape leaves full screen.
  useEffect(() => {
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      return !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)
    }
    const down = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setExpanded(false)
      if (typing(e) || !(overBoard.current || expanded)) return
      if (e.code === 'Space') {
        space.current = true
        e.preventDefault()
      } else if (e.key === '+' || e.key === '=') zoomMiddle(1.25)
      else if (e.key === '-' || e.key === '_') zoomMiddle(0.8)
      else if (e.key === '0') fit()
    }
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') space.current = false
    }
    window.addEventListener('keydown', down)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down)
      window.removeEventListener('keyup', up)
    }
    // zoomMiddle only reads the board's size.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expanded, fit, size])

  // Full screen: the page behind stops scrolling.
  useEffect(() => {
    if (!expanded) return
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = before
    }
  }, [expanded])

  // ---------------------------------------------------------------- pointer gestures
  const local = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }

  const pinchFrom = (): { dist: number; mid: { x: number; y: number } } => {
    const [a, b] = [...touches.current.values()]
    return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
  }

  function onDownCapture(e: React.PointerEvent) {
    // Buttons and panels laid over the board are not the board: pressing them never pans or draws.
    if ((e.target as Element | null)?.closest?.('[data-board-ui]')) return
    const p = local(e)
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, p)
      if (touches.current.size === 2) {
        // A second finger means the first was never drawing: drop its stroke and switch to pinch and pan.
        control.current?.cancel()
        gesture.current = { kind: 'pinch', ...pinchFrom(), cam: cam.current }
        e.stopPropagation()
        box.current!.setPointerCapture(e.pointerId)
        return
      }
    }
    const wantsMove = e.button === 1 || e.button === 2 || space.current || hand
    if (!wantsMove) return
    e.preventDefault()
    e.stopPropagation()
    box.current!.setPointerCapture(e.pointerId)
    gesture.current = { kind: 'pan', id: e.pointerId, from: p, cam: cam.current }
    setGrabbing(true)
  }

  function onMoveCapture(e: React.PointerEvent) {
    const g = gesture.current
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) touches.current.set(e.pointerId, local(e))
    if (!g) return
    e.stopPropagation()
    if (g.kind === 'pan') {
      if (e.pointerId !== g.id) return
      const p = local(e)
      move({ ...g.cam, x: g.cam.x + p.x - g.from.x, y: g.cam.y + p.y - g.from.y })
    } else if (touches.current.size >= 2) {
      const now = pinchFrom()
      const k = clamp(g.cam.k * (now.dist / g.dist), MIN_ZOOM, MAX_ZOOM)
      // The world point that was under the fingers' middle stays under it as they move and spread.
      const [wx, wy] = [(g.mid.x - g.cam.x) / g.cam.k, (g.mid.y - g.cam.y) / g.cam.k]
      move({ k, x: now.mid.x - wx * k, y: now.mid.y - wy * k })
    }
  }

  function onUpCapture(e: React.PointerEvent) {
    touches.current.delete(e.pointerId)
    const g = gesture.current
    if (!g) return
    e.stopPropagation()
    if (g.kind === 'pinch') {
      // One finger left after a pinch: carry on panning with it rather than starting a stroke by accident.
      if (touches.current.size === 1) {
        const [[id, p]] = [...touches.current.entries()]
        gesture.current = { kind: 'pan', id, from: p, cam: cam.current }
      } else if (touches.current.size === 0) gesture.current = null
    } else if (e.pointerId === g.id) {
      gesture.current = null
      setGrabbing(false)
    }
  }

  const place = (x: number, y: number) => toScreen(camera, x, y)

  /** Drags the picture by its title bar, or resizes it by its corner. The change is in world pixels, so it follows the zoom. */
  function dragPicture(e: React.PointerEvent, mode: 'move' | 'resize') {
    if (!picture?.box || !onPictureBox) return
    e.preventDefault()
    e.stopPropagation()
    const [from, box, k] = [{ x: e.clientX, y: e.clientY }, picture.box, cam.current.k]
    const move = (ev: PointerEvent) => {
      const [dx, dy] = [(ev.clientX - from.x) / k, (ev.clientY - from.y) / k]
      onPictureBox(mode === 'move' ? { ...box, x: box.x + dx, y: box.y + dy } : { ...box, w: Math.max(120, box.w + dx) })
    }
    const stop = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
  }
  const pic = picture?.box ? { left: camera.x + picture.box.x * camera.k, top: camera.y + picture.box.y * camera.k, width: picture.box.w * camera.k, height: (picture.box.w / picture.aspect) * camera.k } : null


  const controls = (
    <div data-board-ui className="pointer-events-auto absolute bottom-3 left-3 flex items-center gap-1 rounded-full border-(length:--bw) border-line bg-surface p-1 shadow-(--sh-offset-s)">
      <button type="button" className="grid size-9 place-items-center rounded-full hover:bg-surface-2" aria-label="Zoom out" onClick={() => zoomMiddle(0.8)}>
        <MagnifyingGlassMinus size={20} weight="bold" aria-hidden />
      </button>
      <button type="button" className="min-w-14 rounded-full px-1 text-sm font-extrabold tabular hover:bg-surface-2" aria-label="Zoom to 100%" title="Back to 100%" onClick={() => zoomMiddle(1 / camera.k)}>
        {Math.round(camera.k * 100)}%
      </button>
      <button type="button" className="grid size-9 place-items-center rounded-full hover:bg-surface-2" aria-label="Zoom in" onClick={() => zoomMiddle(1.25)}>
        <MagnifyingGlassPlus size={20} weight="bold" aria-hidden />
      </button>
      <span className="mx-0.5 h-6 w-px bg-line/40" aria-hidden />
      <button type="button" className="grid size-9 place-items-center rounded-full hover:bg-surface-2" aria-label="Fit everything on screen" title="Fit everything" onClick={fit}>
        <CornersOut size={20} weight="bold" aria-hidden />
      </button>
    </div>
  )

  return (
    <figure className={expanded ? 'fixed inset-0 z-40 m-0 flex flex-col bg-bg' : 'flex flex-col gap-3'}>
      {!expanded && <figcaption className="font-hand text-2xl text-soft">Whiteboard</figcaption>}
      <div
        ref={box}
        className={`relative touch-none select-none overflow-hidden bg-white ${expanded ? 'min-h-0 flex-1' : 'h-[78dvh] min-h-[520px] rounded-[20px] border-(length:--bw) border-line shadow-(--sh-offset-m)'} ${
          grabbing ? 'cursor-grabbing' : hand ? 'cursor-grab' : ''
        }`}
        // The paper follows the view, and thins out as you zoom away so it never turns into a smear.
        style={paperStyle(paper, camera)}
        onPointerDownCapture={onDownCapture}
        onPointerMoveCapture={onMoveCapture}
        onPointerUpCapture={onUpCapture}
        onPointerCancelCapture={onUpCapture}
        onPointerEnter={() => (overBoard.current = true)}
        onPointerLeave={() => (overBoard.current = false)}
        onContextMenu={(e) => e.preventDefault()}
      >
        {picture?.box && (
          // Under the ink, so the student can circle and write over the question.
          <img
            src={picture.src}
            alt={picture.alt}
            draggable={false}
            className="pointer-events-none absolute left-0 top-0 max-w-none select-none rounded-[6px] border-2 border-line bg-white"
            style={{ width: picture.box.w, transform: `translate(${camera.x + picture.box.x * camera.k}px, ${camera.y + picture.box.y * camera.k}px) scale(${camera.k})`, transformOrigin: '0 0' }}
          />
        )}
        <InkLayer page={WHITEBOARD_PAGE} aspect={1} strokes={mine} drawing={drawing} camera={camera} controlRef={control} />
        {size.w > 0 && cursors && <div className="pointer-events-none absolute inset-0 overflow-hidden">{cursors(place)}</div>}

        <div className="pointer-events-none absolute inset-0">
          {controls}
          {tools && (
            <div className="pointer-events-none absolute bottom-16 left-3 top-3 flex items-center">
              <div data-board-ui className="pointer-events-auto">
                {tools}
              </div>
            </div>
          )}
          {pic && picture && (
            <>
              <div data-board-ui className="pointer-events-auto absolute flex h-7 cursor-grab touch-none items-center justify-between gap-1 rounded-t-[8px] border-2 border-b-0 border-line bg-surface px-2 text-xs font-extrabold active:cursor-grabbing" style={{ left: pic.left, top: pic.top - 28, width: Math.max(pic.width, 110) }} onPointerDown={(e) => dragPicture(e, 'move')}>
                <span className="truncate">{picture.label}</span>
                {onPictureRemove && (
                  <button type="button" aria-label={`Remove the ${picture.label.toLowerCase()} from the board`} className="grid size-5 place-items-center rounded-full hover:bg-surface-2" onPointerDown={(e) => e.stopPropagation()} onClick={onPictureRemove}>
                    <X size={14} weight="bold" aria-hidden />
                  </button>
                )}
              </div>
              <div
                data-board-ui
                role="presentation"
                title="Drag to resize"
                className="pointer-events-auto absolute size-5 cursor-nwse-resize touch-none rounded-full border-2 border-line bg-surface"
                style={{ left: pic.left + pic.width - 10, top: pic.top + pic.height - 10 }}
                onPointerDown={(e) => dragPicture(e, 'resize')}
              />
            </>
          )}
          <div data-board-ui className="pointer-events-auto absolute right-3 top-3 flex gap-2">
            {toolbar}
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              aria-label={expanded ? 'Leave full screen' : 'Make the board fill the screen'}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 text-sm font-extrabold shadow-(--sh-offset-s) hover:bg-surface-2"
            >
              {expanded ? <ArrowsIn size={18} weight="bold" aria-hidden /> : <ArrowsOut size={18} weight="bold" aria-hidden />}
              {expanded ? 'Exit full screen' : 'Full screen'}
            </button>
          </div>
          {overlay}
          <p className="pointer-events-none absolute bottom-3 right-3 hidden max-w-xs rounded-full bg-surface/80 px-3 py-1 text-xs font-bold text-soft sm:block">
            Scroll to zoom. Hold space, or drag with the middle button, to move around.
          </p>
        </div>
      </div>
    </figure>
  )
}
