import { AnimatePresence, motion } from 'motion/react'
import { Eye, EyeSlash, MagicWand } from '@phosphor-icons/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../components/Button'
import { Meter } from '../components/Meter'
import { StillTangled } from '../components/StillTangled'
import { flattenTree, UntangleBoard } from '../components/UntangleBoard'
import { sfx } from '../lib/sound'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

export default function Untangle({ content, generation, earn, finish, saveProgress }: ModeProps<'mindmap'>) {
  const nodes = useMemo(() => flattenTree(content.root), [content])
  const concepts = nodes.filter((n) => n.depth > 0)
  const [mastered, setMastered] = useState<Set<string>>(() => new Set((generation.progress.mastered as string[] | undefined) ?? []))
  const [selected, setSelected] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(false)
  const [showAll, setShowAll] = useState(false)
  // Strands straightened by "Build the whole map", one at a time. No XP: nothing was recalled.
  const [built, setBuilt] = useState<Set<string> | null>(null)
  const buildTimer = useRef<number | undefined>(undefined)
  useEffect(() => () => window.clearInterval(buildTimer.current), [])

  function buildMap() {
    window.clearInterval(buildTimer.current)
    setSelected(null)
    setShowAll(false)
    // Branches first, then their children, so the map grows outward from the middle.
    const order = [...concepts].sort((a, b) => a.depth - b.depth).map((n) => n.id)
    let i = 0
    setBuilt(new Set())
    buildTimer.current = window.setInterval(() => {
      i++
      setBuilt(new Set(order.slice(0, i)))
      if (i >= order.length) {
        window.clearInterval(buildTimer.current)
        setShowAll(true)
      }
    }, 280)
  }

  function hideAnswers() {
    window.clearInterval(buildTimer.current)
    setBuilt(null)
    setShowAll(false)
  }
  const building = built !== null && !showAll

  const node = nodes.find((n) => n.id === selected)
  const parent = node?.parentId ? nodes.find((n) => n.id === node.parentId) : undefined
  const children = node ? nodes.filter((n) => n.parentId === node.id) : []
  const progress = mastered.size / concepts.length

  function master() {
    if (!node) return
    const next = new Set(mastered).add(node.id)
    setMastered(next)
    saveProgress({ ...generation.progress, mastered: [...next] })
    sfx.slurp()
    earn(5)
    setSelected(null)
    if (next.size === concepts.length) {
      window.setTimeout(() => finish({ headline: 'Fully unravelled', detail: `All ${concepts.length} concepts are in place.` }), 1200)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <Meter value={progress} tone="good" label="Concepts untangled" />
        </div>
        <span className="font-display text-lg tabular">
          {mastered.size}/{concepts.length}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-soft">Tap a concept, explain it to yourself, then check. Every one you know straightens out a strand.</p>
        <div className="flex flex-wrap gap-2">
          <Button variant="sky" size="sm" icon={<MagicWand weight="bold" />} onClick={buildMap} disabled={building}>
            {building ? 'Building...' : 'Build the whole map'}
          </Button>
          <Button
            variant="plain"
            size="sm"
            icon={showAll ? <EyeSlash weight="bold" /> : <Eye weight="bold" />}
            onClick={() => (showAll || building ? hideAnswers() : setShowAll(true))}
            aria-expanded={showAll}
          >
            {showAll || building ? 'Hide answers' : 'Show all answers'}
          </Button>
        </div>
      </div>

      <UntangleBoard
        nodes={nodes}
        mastered={mastered}
        selected={selected}
        drift={progress}
        reveal={showAll || (built ?? false)}
        onSelect={(id) => {
          sfx.tap()
          setSelected(id)
          setRevealed(false)
        }}
      />

      <AnimatePresence mode="wait">
        {node && (
          <motion.section
            key={node.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: { duration: 0.1 } }}
            className="panel flex flex-col gap-4 p-5"
            aria-live="polite"
          >
            <h2 className="font-display text-3xl">{node.label}</h2>
            {!revealed ? (
              <>
                <p className="text-soft">Say out loud what this means{children.length ? ' and what it includes' : ''}. Then check yourself.</p>
                <div className="flex flex-wrap gap-3">
                  <Button onClick={() => setRevealed(true)}>Show answer</Button>
                  <StillTangled concept={node.label} explanation={node.detail} size="md" />
                </div>
              </>
            ) : (
              <>
                <div className="inset flex flex-col gap-2 p-4">
                  <p className="text-lg font-bold">{node.detail || (children.length ? `A group of ${children.length} ideas from your notes.` : parent?.detail || 'Your notes only name this one. Check the notes for how it is used.')}</p>
                  {parent && (
                    <p className="text-soft">
                      Part of <strong className="text-text">{parent.label}</strong>
                    </p>
                  )}
                  {children.length > 0 && (
                    <p className="text-soft">
                      Includes: <strong className="text-text">{children.map((c) => c.label).join(', ')}</strong>
                    </p>
                  )}
                  <SourceRefs text={`${node.label} ${node.detail ?? ''}`} />
                </div>
                <div className="flex flex-wrap gap-3">
                  {mastered.has(node.id) ? (
                    <Button variant="plain" onClick={() => setSelected(null)}>
                      Close
                    </Button>
                  ) : (
                    <Button variant="good" onClick={master} silent>
                      I knew it
                    </Button>
                  )}
                  <StillTangled concept={node.label} explanation={node.detail} size="md" />
                </div>
              </>
            )}
          </motion.section>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {showAll && (
          <motion.section
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
            aria-label="Answer key"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              {nodes
                .filter((n) => n.depth === 1)
                .map((b, i) => (
                  <motion.div key={b.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }} className="panel flex flex-col gap-2 p-4">
                    <h3 className="font-display text-xl">{b.label}</h3>
                    {b.detail && <p className="font-bold">{b.detail}</p>}
                    <ul className="flex flex-col gap-1.5">
                      {nodes
                        .filter((c) => c.parentId === b.id)
                        .map((c) => (
                          <li key={c.id} className="text-soft">
                            <strong className="text-text">{c.label}</strong>
                            {c.detail ? `: ${c.detail}` : ''}
                          </li>
                        ))}
                    </ul>
                  </motion.div>
                ))}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      <div className="flex justify-end">
        <Button variant="plain" onClick={() => finish({ headline: `${mastered.size} of ${concepts.length} untangled`, detail: 'Your progress on this canvas is saved.' })}>
          Finish for now
        </Button>
      </div>
    </div>
  )
}
