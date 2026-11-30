import { Check } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { MindNode } from '../../shared/types'

export interface FlatNode {
  id: string
  label: string
  detail?: string
  parentId: string | null
  depth: number
}

export function flattenTree(root: MindNode): FlatNode[] {
  const out: FlatNode[] = []
  const walk = (n: MindNode, id: string, parentId: string | null, depth: number) => {
    out.push({ id, label: n.label, detail: n.detail, parentId, depth })
    n.children.forEach((c, i) => walk(c, `${id}.${i}`, id, depth + 1))
  }
  walk(root, 'root', null, 0)
  return out
}

/** What a screen reader says for one topic: its name, where it sits in the map, and whether it is mastered. */
export function nodeLabel(node: FlatNode, parent: FlatNode | undefined, mastered: boolean, branches: number): string {
  const parts = [node.label]
  if (parent) parts.push(`part of ${parent.label}`)
  else parts.push(branches ? `main topic with ${branches} ${branches === 1 ? 'branch' : 'branches'}` : 'main topic')
  if (parent) parts.push(mastered ? 'mastered' : 'not mastered yet')
  return parts.join(', ')
}

function seeded(id: string, salt: number) {
  let h = 2166136261 ^ salt
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619)
  return ((h >>> 0) % 10000) / 10000
}

type Point = { x: number; y: number }

/** Tidy radial layout: branches on an inner ring, their children fanned out on an outer ring. */
function tidyLayout(nodes: FlatNode[], w: number, h: number): Record<string, Point> {
  const cx = w / 2
  const cy = h / 2
  const pos: Record<string, Point> = { root: { x: cx, y: cy } }
  const branches = nodes.filter((n) => n.depth === 1)
  const portrait = h > w
  // Portrait screens have little width, so the rings stretch vertically instead.
  const ring1 = portrait ? { rx: w * 0.2, ry: h * 0.24 } : { rx: w * 0.25, ry: h * 0.24 }
  const ring2 = portrait ? { rx: w * 0.3, ry: h * 0.42 } : { rx: w * 0.4, ry: h * 0.41 }
  branches.forEach((b, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / branches.length
    pos[b.id] = { x: cx + Math.cos(angle) * ring1.rx, y: cy + Math.sin(angle) * ring1.ry }
    const kids = nodes.filter((n) => n.parentId === b.id)
    const spread = Math.min(0.42, (2 * Math.PI) / branches.length / (kids.length + 0.6))
    kids.forEach((k, j) => {
      const a = angle + (j - (kids.length - 1) / 2) * spread
      pos[k.id] = { x: cx + Math.cos(a) * ring2.rx, y: cy + Math.sin(a) * ring2.ry }
    })
  })
  return pos
}

/** Everything piled into the middle, crossing over itself. */
function tangledPoint(id: string, w: number, h: number): Point {
  return { x: w * (0.22 + seeded(id, 1) * 0.56), y: h * (0.2 + seeded(id, 2) * 0.6) }
}

/** A noodle strand between two points. Wavy while tangled, straight once mastered. */
function strand(a: Point, b: Point, wobble: number) {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len = Math.hypot(dx, dy) || 1
  const nx = -dy / len
  const ny = dx / len
  const amp = wobble * Math.min(46, len * 0.3)
  const c1 = { x: a.x + dx / 3 + nx * amp, y: a.y + dy / 3 + ny * amp }
  const c2 = { x: a.x + (2 * dx) / 3 - nx * amp, y: a.y + (2 * dy) / 3 - ny * amp }
  return `M${a.x.toFixed(1)} ${a.y.toFixed(1)} C${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
}

interface Props {
  nodes: FlatNode[]
  mastered: Set<string>
  selected?: string | null
  onSelect?: (id: string) => void
  /** Extra pull toward tidy for unmastered nodes, 0 to 1. Usually overall progress. */
  drift?: number
  /** Lay everything (or just these nodes) out tidy, as a peek at the answer. */
  reveal?: boolean | Set<string>
}

export function UntangleBoard({ nodes, mastered, selected, onSelect, drift = 0, reveal = false }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 900, h: 560 })

  useLayoutEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setSize({ w: entry.contentRect.width, h: entry.contentRect.height }))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const { w, h } = size
  const tidy = useMemo(() => tidyLayout(nodes, w, h), [nodes, w, h])

  // The picture is not available to a screen reader, so the map is also given as text, in reading order.
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes])
  const branchCount = (id: string) => nodes.filter((n) => n.parentId === id).length
  const topics = nodes.filter((n) => n.depth > 0)
  const masteredCount = topics.filter((n) => mastered.has(n.id)).length
  const interactive = !!onSelect

  // Keep labels inside the board: their centre stays clear of the edges.
  const padX = Math.min(70, w * 0.16)
  const place = (n: FlatNode) => {
    const shown = reveal === true || (reveal instanceof Set && reveal.has(n.id))
    const t = shown || n.depth === 0 || mastered.has(n.id) ? 1 : drift * 0.35
    const from = tangledPoint(n.id, w, h)
    const to = tidy[n.id] ?? from
    const x = from.x + (to.x - from.x) * t
    const y = from.y + (to.y - from.y) * t
    return { x: Math.min(w - padX, Math.max(padX, x)), y: Math.min(h - 22, Math.max(22, y)), t }
  }
  const placed = Object.fromEntries(nodes.map((n) => [n.id, place(n)]))

  return (
    <div
      ref={wrap}
      role="group"
      aria-label={`Mind map of ${nodes[0]?.label ?? 'your notes'}. ${masteredCount} of ${topics.length} topics mastered.`}
      className="relative aspect-[3/4] w-full overflow-hidden rounded-panel border-(length:--bw) border-line bg-bg-deep sm:aspect-[16/10]"
    >
      {/* A list for screen readers when the topics on the board cannot be pressed (the buttons below are the list when they can). */}
      {!interactive && (
        <ul className="sr-only">
          {nodes.map((n) => (
            <li key={n.id}>{nodeLabel(n, n.parentId ? byId.get(n.parentId) : undefined, mastered.has(n.id), branchCount(n.id))}</li>
          ))}
        </ul>
      )}
      <p className="sr-only" role="status">
        {masteredCount} of {topics.length} topics mastered.
      </p>
      <svg className="absolute inset-0 size-full" viewBox={`0 0 ${w} ${h}`} aria-hidden>
        {nodes
          .filter((n) => n.parentId)
          .map((n) => {
            const a = placed[n.parentId!]
            const b = placed[n.id]
            const wobble = 1 - Math.min(a.t, b.t)
            const d = strand(a, b, wobble)
            const done = mastered.has(n.id)
            return (
              <g key={n.id}>
                <motion.path d={d} initial={false} animate={{ d }} transition={{ type: 'spring', stiffness: 70, damping: 14 }} stroke="var(--line)" strokeWidth={9} fill="none" strokeLinecap="round" />
                <motion.path
                  d={d}
                  initial={false}
                  animate={{ d, stroke: done ? '#FFC94A' : '#C9A55A' }}
                  transition={{ type: 'spring', stiffness: 70, damping: 14 }}
                  strokeWidth={5}
                  fill="none"
                  strokeLinecap="round"
                />
              </g>
            )
          })}
      </svg>

      {nodes.map((n) => {
        const p = placed[n.id]
        const done = n.depth === 0 || mastered.has(n.id)
        const tilt = (seeded(n.id, 3) - 0.5) * 24 * (1 - p.t)
        const isRoot = n.depth === 0
        const Tag = onSelect && !isRoot ? motion.button : motion.div
        return (
          <Tag
            key={n.id}
            {...(onSelect && !isRoot
              ? {
                  type: 'button' as const,
                  onClick: () => onSelect(n.id),
                  'aria-pressed': selected === n.id,
                  'aria-label': nodeLabel(n, n.parentId ? byId.get(n.parentId) : undefined, done, branchCount(n.id)),
                }
              : { 'aria-hidden': true })}
            initial={false}
            animate={{ x: p.x, y: p.y, rotate: tilt }}
            transition={{ type: 'spring', stiffness: 70, damping: 14 }}
            style={{ translateX: '-50%', translateY: '-50%' }}
            className={[
              'absolute left-0 top-0 rounded-full border-(length:--bw) border-line text-center font-extrabold leading-tight',
              isRoot ? 'z-10 whitespace-nowrap bg-broth px-4 py-2 font-display text-base text-on-accent shadow-(--sh-lift-m) sm:text-xl' : n.depth === 1 ? 'max-w-[34%] px-3 py-1.5 text-xs sm:max-w-[22%] sm:text-sm' : 'max-w-[30%] px-2.5 py-1 text-[11px] sm:max-w-[20%] sm:text-xs',
              !isRoot && (done ? 'bg-good-soft text-text' : 'bg-surface text-text shadow-(--sh-lift-s)'),
              selected === n.id ? 'z-20 ring-3 ring-sky' : '',
              onSelect && !isRoot ? 'cursor-pointer hover:bg-surface-2' : '',
            ].join(' ')}
          >
            {done && !isRoot && <Check weight="bold" className="mr-1 inline align-[-2px]" aria-hidden />}
            {n.label}
          </Tag>
        )
      })}
    </div>
  )
}
