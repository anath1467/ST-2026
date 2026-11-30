import { DownloadSimple } from '@phosphor-icons/react'
import { useMemo } from 'react'
import { ankiCards, ankiCounts, ANKI_MODES, downloadAnki } from '../lib/exportSheets'
import type { Generation, StudySet } from '../lib/repo/types'
import { MODES } from '../modes/registry'
import { Button } from './Button'
import { toast } from './Toaster'

/** Hands a set's cooked cards over as a file Anki can import, so nothing here is a dead end. */
export function AnkiExport({ set, generations }: { set: StudySet; generations: Generation[] }) {
  const byMode = useMemo(() => {
    const out: Record<string, unknown> = {}
    for (const g of generations) if ((ANKI_MODES as readonly string[]).includes(g.mode)) out[g.mode] = g.content
    return out as Parameters<typeof ankiCards>[1]
  }, [generations])
  const counts = useMemo(() => ankiCounts(set.title, byMode), [set.title, byMode])
  const total = Object.values(counts).reduce((n, c) => n + (c ?? 0), 0)

  const detail = Object.entries(counts)
    .map(([mode, n]) => `${n} from ${MODES[mode as keyof typeof MODES].name}`)
    .join(', ')

  return (
    <section className="panel flex flex-wrap items-center gap-5 p-6 md:p-8" aria-labelledby="anki-title">
      <DownloadSimple size={40} weight="duotone" className="text-good" aria-hidden />
      <div className="min-w-60 flex-1">
        <h2 id="anki-title" className="font-display text-3xl">Take your cards to Anki</h2>
        <p className="mt-1 text-soft">
          {total > 0
            ? `${total} ${total === 1 ? 'card' : 'cards'} ready (${detail}). In Anki, choose File, then Import, and pick the downloaded file.`
            : 'Cook flashcards, layered cards, match, a quiz or fill in the blanks below, and they can be exported here.'}
        </p>
      </div>
      <Button
        variant="plain"
        disabled={total === 0}
        icon={<DownloadSimple weight="bold" aria-hidden />}
        onClick={() => {
          downloadAnki(set.title, ankiCards(set.title, byMode))
          toast(`Saved ${total} cards for Anki.`, 'good')
        }}
      >
        Download for Anki
      </Button>
    </section>
  )
}
