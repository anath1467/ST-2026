import { ArrowCounterClockwise, Eraser, HandGrabbing, Trash } from '@phosphor-icons/react'
import { Button } from './Button'
import { Chip } from './Chip'
import { InkLayer } from './InkLayer'
import { INK_COLOURS, KINDS, MAX_WIDTH, STYLES, safeColour, type Brush, type InkKind, type Stroke } from '../lib/ink'

/** The widest the slider goes. Past this a pen is a paint roller. */
const SLIDER_MAX = 40

/** Ready-made pens, for people who do not want to set four things. */
const PRESETS: { name: string; brush: Brush }[] = [
  { name: 'Blue pen', brush: { kind: 'pen', style: 'solid', color: '#2563eb', width: 5 } },
  { name: 'Red pen', brush: { kind: 'pen', style: 'solid', color: '#dc2626', width: 4 } },
  { name: 'Yellow marker', brush: { kind: 'highlighter', style: 'solid', color: '#eab308', width: 24 } },
  { name: 'Neon green', brush: { kind: 'pen', style: 'neon', color: '#16a34a', width: 6 } },
  { name: 'Rainbow', brush: { kind: 'pen', style: 'rainbow', color: '#ec4899', width: 8 } },
  { name: 'Dashed arrow', brush: { kind: 'arrow', style: 'dashed', color: '#ea580c', width: 5 } },
]

const WAVE: Stroke['points'] = [[0.08, 0.6], [0.2, 0.3], [0.34, 0.7], [0.48, 0.3], [0.62, 0.7], [0.76, 0.3], [0.92, 0.55]]
const SAMPLE: Record<InkKind, Stroke['points']> = {
  pen: WAVE,
  highlighter: [[0.08, 0.5], [0.92, 0.5]],
  line: [[0.1, 0.75], [0.9, 0.25]],
  arrow: [[0.1, 0.5], [0.9, 0.5]],
  rect: [[0.2, 0.2], [0.8, 0.8]],
  ellipse: [[0.2, 0.2], [0.8, 0.8]],
}

const same = (a: Brush, b: Brush) => a.kind === b.kind && a.style === b.style && a.color === b.color && a.width === b.width

/** A small sample of the pen as it will draw. */
function Sample({ brush }: { brush: Brush }) {
  const stroke: Stroke = { id: 'sample', room_id: '', author_id: '', author_name: '', page: 0, ...brush, points: SAMPLE[brush.kind] }
  return (
    <div className="relative h-14 w-36 shrink-0 overflow-hidden rounded-small border-2 border-line bg-white" aria-hidden>
      <InkLayer page={0} aspect={2.6} strokes={[stroke]} />
    </div>
  )
}

interface Props {
  brush: Brush
  onBrush: (brush: Brush) => void
  /** The eraser is on, so the pen settings are not needed. */
  erasing: boolean
  /** Switch to the eraser. Choosing any pen again goes through `onBrush`. */
  onEraser: () => void
  /** The whiteboard's hand, for moving the view instead of drawing. Left out where there is nothing to move. */
  onHand?: () => void
  panning?: boolean
  canUndo: boolean
  onUndo: () => void
  /** How many strokes this person has drawn. */
  mine: number
  onClearMine: () => void
  /** Only for hosts. */
  onClearAll?: () => void
}

/** Pen settings: what to draw with, in what colour, how thick and in what style. */
export function PenPanel({ brush, onBrush, erasing: eraserOn, onEraser, onHand, panning = false, canUndo, onUndo, mine, onClearMine, onClearAll }: Props) {
  const set = (patch: Partial<Brush>) => onBrush({ ...brush, ...patch })
  // With the eraser or the hand in use, the pen settings are tucked away.
  const erasing = eraserOn || panning

  // A marker wants to be wide and a pen thin, so switching moves the width somewhere sensible.
  const pickKind = (kind: InkKind) => {
    const width = kind === 'highlighter' ? (brush.width < 14 ? 24 : brush.width) : brush.kind === 'highlighter' && brush.width > 16 ? 5 : brush.width
    set({ kind, width })
  }

  return (
    <section className="panel flex flex-col gap-4 p-4" aria-label={eraserOn ? 'Eraser' : panning ? 'Hand' : 'Pen settings'}>
      {!erasing && (
        <div className="flex flex-wrap items-center gap-4">
          <Sample brush={brush} />
          <div className="flex min-w-60 flex-1 flex-col gap-2">
            <span className="text-sm font-bold text-soft">Quick pens</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Quick pens">
              {PRESETS.map((p) => (
                <Chip key={p.name} selected={same(brush, p.brush)} onClick={() => onBrush(p.brush)}>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-3 rounded-full border border-line" style={{ background: p.brush.style === 'rainbow' ? 'linear-gradient(90deg,#ef4444,#eab308,#22c55e,#3b82f6,#ec4899)' : p.brush.color }} aria-hidden />
                    {p.name}
                  </span>
                </Chip>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-sm font-bold text-soft">Draw with</span>
        <div className="flex flex-wrap gap-2" role="group" aria-label="What to draw with">
          {KINDS.map((k) => (
            <Chip key={k.id} selected={!erasing && brush.kind === k.id} onClick={() => pickKind(k.id)}>
              <span title={k.hint}>{k.name}</span>
            </Chip>
          ))}
          <Chip selected={eraserOn} onClick={onEraser}>
            <span className="inline-flex items-center gap-1.5" title="Drag across a stroke to rub it out">
              <Eraser size={16} weight="bold" aria-hidden /> Eraser
            </span>
          </Chip>
        </div>
        {onHand && (
          <p className="flex flex-wrap items-center gap-2">
            <Chip selected={panning} onClick={onHand}>
              <span className="inline-flex items-center gap-1.5" title="Drag to move the board. You can also hold space, or drag with the middle button">
                <HandGrabbing size={16} weight="bold" aria-hidden /> Hand
              </span>
            </Chip>
          </p>
        )}
        {eraserOn && <p className="text-xs text-soft">Drag across a stroke to rub it out. Pick a pen to draw again.</p>}
        {panning && <p className="text-xs text-soft">Drag to move the board, scroll to zoom. Pick a pen to draw again.</p>}
      </div>

      {!erasing && (
        <>
          <div className="flex flex-wrap gap-x-8 gap-y-4">
            <div className="flex flex-col gap-2">
              <span className="text-sm font-bold text-soft">Colour</span>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Colour">
                {INK_COLOURS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Colour ${c}`}
                    aria-pressed={brush.color === c}
                    onClick={() => set({ color: c })}
                    className={`size-8 rounded-full border-(length:--bw) border-line transition-transform hover:scale-110 ${brush.color === c ? 'ring-3 ring-sky' : ''}`}
                    style={{ background: c }}
                  />
                ))}
                <label className="relative grid size-8 cursor-pointer place-items-center overflow-hidden rounded-full border-(length:--bw) border-line bg-[conic-gradient(#ef4444,#eab308,#22c55e,#06b6d4,#8b5cf6,#ef4444)]" title="Pick any colour">
                  <span className="sr-only">Pick any colour</span>
                  <input type="color" value={safeColour(brush.color)} onChange={(e) => set({ color: safeColour(e.target.value) })} className="absolute inset-0 size-full cursor-pointer opacity-0" />
                </label>
              </div>
              {brush.style === 'rainbow' && <p className="text-xs text-soft">Rainbow ignores the colour and fades across the slide.</p>}
            </div>

            <div className="flex min-w-44 flex-1 flex-col gap-2">
              <label htmlFor="pen-width" className="text-sm font-bold text-soft">
                Thickness <span className="tabular text-text">{brush.width}</span>
              </label>
              <input id="pen-width" type="range" min={1} max={SLIDER_MAX} step={1} value={Math.min(brush.width, MAX_WIDTH)} onChange={(e) => set({ width: Number(e.target.value) })} className="accent-[var(--broth)]" />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-sm font-bold text-soft">Style</span>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Pen style">
              {STYLES.map((s) => (
                <Chip key={s.id} selected={brush.style === s.id} onClick={() => set({ style: s.id })}>
                  {s.name}
                </Chip>
              ))}
            </div>
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="plain" size="sm" icon={<ArrowCounterClockwise weight="bold" />} onClick={onUndo} disabled={!canUndo} title="Ctrl or Cmd + Z">
          Undo my last stroke
        </Button>
        <Button variant="plain" size="sm" icon={<Trash weight="bold" />} onClick={onClearMine} disabled={mine === 0}>
          Erase all of mine
        </Button>
        {onClearAll && (
          <Button variant="plain" size="sm" onClick={onClearAll}>
            Erase everyone&apos;s (host)
          </Button>
        )}
      </div>
    </section>
  )
}
