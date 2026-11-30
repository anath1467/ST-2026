import { ArrowClockwise, ArrowCounterClockwise, ArrowUpRight, Circle, Eraser, HandGrabbing, Highlighter, LineSegment, PencilSimpleLine, Square, Trash, type Icon } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { INK_COLOURS, MAX_WIDTH, STYLES, safeColour, type Brush, type InkKind } from '../lib/ink'

const SLIDER_MAX = 40
const SHAPES: { kind: InkKind; name: string; icon: Icon }[] = [
  { kind: 'line', name: 'Line', icon: LineSegment },
  { kind: 'arrow', name: 'Arrow', icon: ArrowUpRight },
  { kind: 'rect', name: 'Box', icon: Square },
  { kind: 'ellipse', name: 'Circle', icon: Circle },
]
const RAINBOW = 'linear-gradient(135deg,#ef4444,#eab308,#22c55e,#3b82f6,#ec4899)'

interface Props {
  brush: Brush
  onBrush: (brush: Brush) => void
  /** The eraser is on. */
  erasing: boolean
  onEraser: () => void
  /** The hand, for moving the view instead of drawing. */
  onHand: () => void
  panning: boolean
  canUndo: boolean
  onUndo: () => void
  /** Leave both out where there is nothing to put back. */
  canRedo?: boolean
  onRedo?: () => void
  /** How many strokes this person has drawn. */
  mine: number
  onClearMine: () => void
  /** Only for hosts. */
  onClearAll?: () => void
}

function Tool({ label, active, onClick, disabled, children }: { label: string; active?: boolean; onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={`grid size-10 shrink-0 place-items-center rounded-control transition-colors disabled:pointer-events-none disabled:opacity-40 ${active ? 'bg-broth text-on-accent' : 'hover:bg-surface-2'}`}
    >
      {children}
    </button>
  )
}

const Flyout = ({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) => (
  <div role="group" aria-label={label} className={`absolute left-full top-0 ml-2 z-10 rounded-[16px] border-(length:--bw) border-line bg-surface p-3 shadow-(--sh-offset-m) ${className}`}>
    {children}
  </div>
)

/**
 * The board's tools in a column down its left edge, like Miro's: move, pen, marker, shapes, eraser, then colour,
 * thickness and style in a flyout, and undo and clear. The pen's settings open beside the button rather than taking
 * up a panel above the board.
 */
export function BoardToolbar({ brush, onBrush, erasing, onEraser, onHand, panning, canUndo, onUndo, canRedo = false, onRedo, mine, onClearMine, onClearAll }: Props) {
  const [menu, setMenu] = useState<'shapes' | 'style' | 'clear' | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const set = (patch: Partial<Brush>) => onBrush({ ...brush, ...patch })

  // Clicking away, or Escape, closes whichever flyout is open.
  useEffect(() => {
    if (!menu) return
    const away = (e: PointerEvent) => !root.current?.contains(e.target as Node) && setMenu(null)
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null)
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', esc)
    }
  }, [menu])

  const drawing = !erasing && !panning
  const shape = SHAPES.find((s) => s.kind === brush.kind)
  const ShapeIcon = shape?.icon ?? Square

  // A marker wants to be wide and a pen thin, so switching moves the width somewhere sensible.
  const pick = (kind: InkKind) => {
    const width = kind === 'highlighter' ? (brush.width < 14 ? 24 : brush.width) : brush.kind === 'highlighter' && brush.width > 16 ? 5 : brush.width
    onBrush({ ...brush, kind, width })
    setMenu(null)
  }

  return (
    <div ref={root} role="toolbar" aria-label="Whiteboard tools" aria-orientation="vertical" className="flex flex-col items-center gap-0.5 rounded-[20px] border-(length:--bw) border-line bg-surface p-1.5 shadow-(--sh-offset-s)">
      <Tool label="Move around (or hold space)" active={panning} onClick={() => { onHand(); setMenu(null) }}>
        <HandGrabbing size={22} weight="bold" aria-hidden />
      </Tool>
      <Tool label="Pen" active={drawing && brush.kind === 'pen'} onClick={() => pick('pen')}>
        <PencilSimpleLine size={22} weight="bold" aria-hidden />
      </Tool>
      <Tool label="Marker" active={drawing && brush.kind === 'highlighter'} onClick={() => pick('highlighter')}>
        <Highlighter size={22} weight="bold" aria-hidden />
      </Tool>

      <div className="relative">
        <Tool label={shape ? `Shapes (${shape.name})` : 'Shapes'} active={drawing && !!shape} onClick={() => setMenu(menu === 'shapes' ? null : 'shapes')}>
          <ShapeIcon size={22} weight="bold" aria-hidden />
        </Tool>
        {menu === 'shapes' && (
          <Flyout label="Shapes" className="flex gap-1 p-1.5">
            {SHAPES.map((s) => (
              <Tool key={s.kind} label={s.name} active={drawing && brush.kind === s.kind} onClick={() => pick(s.kind)}>
                <s.icon size={22} weight="bold" aria-hidden />
              </Tool>
            ))}
          </Flyout>
        )}
      </div>

      <Tool label="Eraser (drag across a stroke)" active={erasing} onClick={() => { onEraser(); setMenu(null) }}>
        <Eraser size={22} weight="bold" aria-hidden />
      </Tool>

      <span className="my-1 h-px w-7 bg-line/30" aria-hidden />

      <div className="relative">
        <Tool label="Colour, thickness and style" active={menu === 'style'} onClick={() => setMenu(menu === 'style' ? null : 'style')}>
          <span className="size-6 rounded-full border-2 border-line" style={{ background: brush.style === 'rainbow' ? RAINBOW : brush.color }} aria-hidden />
        </Tool>
        {menu === 'style' && (
          <Flyout label="Pen settings" className="flex w-64 flex-col gap-3">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-bold text-soft">Colour</span>
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Colour">
                {INK_COLOURS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={brush.color === c}
                    onClick={() => set({ color: c })}
                    className={`size-7 rounded-full border-(length:--bw) border-line transition-transform hover:scale-110 ${brush.color === c ? 'ring-3 ring-sky' : ''}`}
                    style={{ background: c }}
                  />
                ))}
                <label className="relative grid size-7 cursor-pointer place-items-center overflow-hidden rounded-full border-(length:--bw) border-line bg-[conic-gradient(#ef4444,#eab308,#22c55e,#06b6d4,#8b5cf6,#ef4444)]" title="Pick any colour">
                  <span className="sr-only">Pick any colour</span>
                  <input type="color" value={safeColour(brush.color)} onChange={(e) => set({ color: safeColour(e.target.value) })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
                </label>
              </div>
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="board-pen-width" className="text-sm font-bold text-soft">
                Thickness <span className="tabular text-text">{brush.width}</span>
              </label>
              <input id="board-pen-width" type="range" min={1} max={SLIDER_MAX} step={1} value={Math.min(brush.width, MAX_WIDTH)} onChange={(e) => set({ width: Number(e.target.value) })} className="accent-[var(--broth)]" />
            </div>
            <div className="flex flex-col gap-2">
              <span className="text-sm font-bold text-soft">Style</span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pen style">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-pressed={brush.style === s.id}
                    onClick={() => set({ style: s.id })}
                    className={`min-h-8 rounded-full border-(length:--bw) border-line px-2.5 text-sm font-extrabold ${brush.style === s.id ? 'bg-broth text-on-accent' : 'bg-surface hover:bg-surface-2'}`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>
          </Flyout>
        )}
      </div>

      <span className="my-1 h-px w-7 bg-line/30" aria-hidden />

      <Tool label="Undo my last stroke (Ctrl or Cmd + Z)" onClick={onUndo} disabled={!canUndo}>
        <ArrowCounterClockwise size={22} weight="bold" aria-hidden />
      </Tool>
      {onRedo && (
        <Tool label="Redo (Ctrl or Cmd + Y)" onClick={onRedo} disabled={!canRedo}>
          <ArrowClockwise size={22} weight="bold" aria-hidden />
        </Tool>
      )}
      <div className="relative">
        <Tool label={onClearAll ? 'Erase drawing' : 'Erase all of mine'} active={menu === 'clear'} disabled={mine === 0 && !onClearAll} onClick={() => (onClearAll ? setMenu(menu === 'clear' ? null : 'clear') : onClearMine())}>
          <Trash size={22} weight="bold" aria-hidden />
        </Tool>
        {menu === 'clear' && onClearAll && (
          <Flyout label="Erase drawing" className="flex w-52 flex-col gap-1 p-1.5">
            <button type="button" disabled={mine === 0} className="rounded-control px-3 py-2 text-left text-sm font-extrabold hover:bg-surface-2 disabled:opacity-40" onClick={() => { setMenu(null); onClearMine() }}>
              Erase all of mine
            </button>
            <button type="button" className="rounded-control px-3 py-2 text-left text-sm font-extrabold hover:bg-surface-2" onClick={() => { setMenu(null); onClearAll() }}>
              Erase everyone&apos;s (host)
            </button>
          </Flyout>
        )}
      </div>
    </div>
  )
}
