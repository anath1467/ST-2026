import { motion, useReducedMotionConfig } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { SourceRefs, useHasSources } from '../components/SourceRefs'
import { sfx } from '../lib/sound'
import { shuffle } from '../lib/util'
import type { ModeProps } from './types'

interface Tile {
  key: string
  pair: number
  side: 'term' | 'def'
  text: string
}

function formatTime(ms: number) {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export default function Match({ content, generation, earn, finish, saveProgress }: ModeProps<'match'>) {
  const reduce = useReducedMotionConfig()
  const cites = useHasSources()
  const tiles = useMemo<Tile[]>(
    () =>
      shuffle(
        content.pairs.flatMap((p, i) => [
          { key: `t${i}`, pair: i, side: 'term' as const, text: p.term },
          { key: `d${i}`, pair: i, side: 'def' as const, text: p.def },
        ]),
      ),
    [content],
  )
  const [picked, setPicked] = useState<Tile | null>(null)
  const [matched, setMatched] = useState<Set<number>>(new Set())
  const [wrong, setWrong] = useState<string[]>([])
  const [combo, setCombo] = useState(0)
  const [bestCombo, setBestCombo] = useState(0)
  const [elapsed, setElapsed] = useState(0)
  const start = useRef(performance.now())
  const bestMs = (generation.progress.bestMs as number | undefined) ?? null

  useEffect(() => {
    const t = window.setInterval(() => setElapsed(performance.now() - start.current), 250)
    return () => window.clearInterval(t)
  }, [])

  function pick(tile: Tile) {
    if (matched.has(tile.pair) || wrong.length) return
    if (!picked) {
      sfx.tap()
      setPicked(tile)
      return
    }
    if (picked.key === tile.key) {
      setPicked(null)
      return
    }
    if (picked.pair === tile.pair && picked.side !== tile.side) {
      const nextCombo = combo + 1
      const next = new Set(matched).add(tile.pair)
      setMatched(next)
      setCombo(nextCombo)
      setBestCombo((b) => Math.max(b, nextCombo))
      setPicked(null)
      sfx.combo(nextCombo)
      earn(8 + Math.min(nextCombo - 1, 4) * 2)
      if (next.size === content.pairs.length) {
        const ms = performance.now() - start.current
        const isBest = bestMs === null || ms < bestMs
        if (isBest) saveProgress({ ...generation.progress, bestMs: ms })
        window.setTimeout(
          () => finish({ headline: `Board cleared in ${formatTime(ms)}`, detail: isBest && bestMs !== null ? 'New best time.' : `Best combo: ${Math.max(bestCombo, nextCombo)} in a row.` }),
          500,
        )
      }
    } else {
      sfx.wrong()
      setCombo(0)
      setWrong([picked.key, tile.key])
      window.setTimeout(() => {
        setWrong([])
        setPicked(null)
      }, 650)
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3 font-display text-xl">
        <span className="tabular">
          {matched.size}/{content.pairs.length} matched
        </span>
        {combo > 1 && (
          <motion.span key={combo} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className="rounded-full border-(length:--bw) border-line bg-lantern px-3 text-on-accent">
            {combo} in a row
          </motion.span>
        )}
        <span className="tabular" aria-label="Time">
          {formatTime(elapsed)}
          {bestMs !== null && <span className="ml-2 text-base text-soft">best {formatTime(bestMs)}</span>}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {tiles.map((tile) => {
          const isMatched = matched.has(tile.pair)
          const isPicked = picked?.key === tile.key
          const isWrong = wrong.includes(tile.key)
          return (
            <motion.button
              key={tile.key}
              type="button"
              disabled={isMatched}
              onClick={() => pick(tile)}
              aria-pressed={isPicked}
              animate={isWrong && !reduce ? { x: [0, -6, 6, -4, 4, 0] } : isMatched ? { scale: [1, 1.06, 0.97], opacity: 0.45 } : { scale: isPicked ? 1.03 : 1, opacity: 1 }}
              transition={{ duration: 0.35 }}
              className={[
                'min-h-24 rounded-control border-(length:--bw) border-line p-3 text-center font-bold leading-snug transition-colors duration-150',
                tile.side === 'term' ? 'font-display text-lg' : 'text-sm',
                isMatched ? 'bg-good-soft shadow-none' : isWrong ? 'bg-bad text-on-accent' : isPicked ? 'bg-broth text-on-accent shadow-(--sh-lift-m)' : 'bg-surface shadow-(--sh-lift-m) hover:bg-surface-2',
              ].join(' ')}
            >
              {tile.text}
            </motion.button>
          )
        })}
      </div>

      {cites && matched.size > 0 && (
        <details className="inset px-4 py-3">
          <summary className="cursor-pointer font-bold">Where the matched pairs are covered</summary>
          <ul className="mt-3 flex flex-col gap-3">
            {[...matched].sort((a, b) => a - b).map((i) => (
              <li key={i} className="flex flex-col gap-1.5">
                <p className="font-bold">{content.pairs[i].term}</p>
                <SourceRefs text={`${content.pairs[i].term} ${content.pairs[i].def}`} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
