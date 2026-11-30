import { ThumbsUp, X } from '@phosphor-icons/react'
import type { ReactNode, Ref } from 'react'
import { MAX_SLIDES, renderSlides, textPage, type RenderedSlide } from '../lib/slideRender'
import type { Stroke } from '../lib/ink'
import { chunkNotes, type RoomNote } from '../lib/rooms'
import { useEffect, useState } from 'react'
import { InkLayer, type Drawing } from './InkLayer'
import { Paper, SlideSheet, type Highlight } from './Printout'

/** Prints a lecture's pages: the slide file if there is one, otherwise the notes as handout pages. */
export function useLecture(source: { file?: { name: string; blob: Blob } | null; pages: string[]; notes: string } | null) {
  const [slides, setSlides] = useState<RenderedSlide[]>([])
  const [total, setTotal] = useState(0)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!source) return
    const ctrl = new AbortController()
    const urls: string[] = []
    setSlides([])
    setError(null)
    if (source.file && /\.(pdf|pptx)$/i.test(source.file.name)) {
      renderSlides(
        source.file,
        (slide, i, count) => {
          if (slide.image) urls.push(slide.image)
          setTotal(count)
          setSlides((prev) => {
            const next = [...prev]
            next[i] = slide
            return next
          })
        },
        ctrl.signal,
      ).catch(() => setError('Could not open the lecture file.'))
    } else {
      const pages = source.pages.length ? source.pages : chunkNotes(source.notes)
      setTotal(Math.min(pages.length, MAX_SLIDES))
      setSlides(pages.slice(0, MAX_SLIDES).map(textPage))
    }
    return () => {
      ctrl.abort()
      urls.forEach(URL.revokeObjectURL)
    }
  }, [source])

  return { slides, total, error }
}

interface Props {
  slides: RenderedSlide[]
  total: number
  error?: string | null
  notes: RoomNote[]
  voteCount: Record<string, number>
  /** Notes this person has marked helpful. Leave out for a read-only view. */
  myVotes?: Set<string>
  canDelete?: (note: RoomNote) => boolean
  onVote?: (note: RoomNote) => void
  onDelete?: (note: RoomNote) => void
  onPick?: (page: number, x: number, y: number) => void
  onMove?: (page: number, point: { x: number; y: number } | null) => void
  overlay?: (page: number, size: { w: number; h: number }) => ReactNode
  tool?: 'pin' | 'highlight'
  onHighlight?: (page: number, selection: Highlight) => void
  still?: boolean
  paperRef?: Ref<HTMLDivElement>
  /** Everyone's pen strokes. Shown on the slides, and kept in a PDF download. */
  strokes?: Stroke[]
  /** Pass this to let the viewer draw. Leave it out to only show the ink. */
  drawing?: Drawing
}

export function LecturePaper({ slides, total, error, notes, voteCount, myVotes, canDelete, onVote, onDelete, onPick, onMove, overlay, tool, onHighlight, still, paperRef, strokes, drawing }: Props) {
  const printed = slides.filter(Boolean).length
  return (
    <Paper innerRef={paperRef}>
      {slides.map((slide, i) => {
        if (!slide) return null
        const pageNotes = notes
          .filter((n) => n.page === i)
          .map((n) => {
            const mine = myVotes?.has(n.id) ?? false
            const count = voteCount[n.id] ?? 0
            return {
              key: n.id,
              color: n.color,
              point: { x: n.x, y: n.y },
              rects: n.rects ?? undefined,
              text: n.body,
              meta: (
                <div className="mt-1 flex items-center gap-2 font-sans text-xs font-bold text-[#64748b]">
                  <span>{n.ai ? 'Noodly' : n.author_name}</span>
                  {onVote ? (
                    <button
                      type="button"
                      onClick={() => onVote(n)}
                      aria-pressed={mine}
                      aria-label="Mark this note helpful"
                      className={`inline-flex items-center gap-1 rounded-full border border-[#cbd5e1] px-2 py-0.5 hover:bg-[#f1f5f9] ${mine ? 'bg-[#dcfce7] text-[#166534]' : ''}`}
                    >
                      <ThumbsUp size={12} weight="bold" />
                      {count}
                    </button>
                  ) : (
                    count > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#cbd5e1] px-2 py-0.5">
                        <ThumbsUp size={12} weight="bold" />
                        {count}
                      </span>
                    )
                  )}
                  {onDelete && canDelete?.(n) && !still && (
                    <button type="button" aria-label="Delete note" className="text-[#94a3b8] hover:text-[#dc2626]" onClick={() => onDelete(n)}>
                      <X size={14} weight="bold" />
                    </button>
                  )}
                </div>
              ),
            }
          })
        return (
          <SlideSheet
            key={i}
            index={i}
            slide={slide}
            notes={pageNotes}
            still={still}
            onPick={onPick ? (x, y) => onPick(i, x, y) : undefined}
            onMove={onMove ? (p) => onMove(i, p) : undefined}
            tool={tool}
            onHighlight={onHighlight ? (sel) => onHighlight(i, sel) : undefined}
            overlay={overlay && !still ? (size) => overlay(i, size) : undefined}
            ink={
              strokes?.length || drawing
                ? (size) => <InkLayer page={i} aspect={size.w / size.h} extent={size.extent} strokes={(strokes ?? []).filter((s) => s.page === i)} drawing={still ? undefined : drawing} />
                : undefined
            }
          />
        )
      })}
      {printed < total && <p className="font-hand text-2xl text-[#475569]">Printing slide {printed + 1} of {total}...</p>}
      {total === 0 && !error && <p className="font-hand text-2xl text-[#475569]">Printing the lecture...</p>}
    </Paper>
  )
}
