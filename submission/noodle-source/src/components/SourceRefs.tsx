import { BookOpenText, Microphone, Presentation } from '@phosphor-icons/react'
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setFiles } from '../lib/accountSync'
import { isSlideFile } from '../lib/files'
import { hasSources, referenceFinder, type SourceMaterial, type SourceRef } from '../lib/sources'
import { parsePageRange } from '../lib/relevance'

type Finder = (text: string) => SourceRef[]

const Context = createContext<Finder | null>(null)

const ICON = { slide: Presentation, textbook: BookOpenText, lecture: Microphone } as const

/** Reads what the student attached to a set and lets every activity under it cite where an item is covered. */
export function SourcesProvider({ setId, children }: { setId: string; children: ReactNode }) {
  const [material, setMaterial] = useState<SourceMaterial | null>(null)

  useEffect(() => {
    let alive = true
    setFiles.get(setId).then((f) => {
      if (!alive || !f) return
      const book = f.textbook
      const range = book ? parsePageRange(book.range ?? '', book.pages.length) : null
      setMaterial({
        slides: isSlideFile(f) ? f.pages : undefined,
        textbook: book ? { pages: book.pages, range: range && 'pages' in range ? range.pages : undefined } : undefined,
        transcript: f.transcript,
      })
    })
    return () => {
      alive = false
    }
  }, [setId])

  const finder = useMemo(() => (hasSources(material) ? referenceFinder(material!) : null), [material])
  return <Context.Provider value={finder}>{children}</Context.Provider>
}

/** Whether the set has any slides, textbook or transcript to cite. */
export function useHasSources(): boolean {
  return useContext(Context) !== null
}

/**
 * Where this item is covered in the student's slides, textbook and lecture, as small chips. Pressing a chip
 * shows the passage, so a reference can be checked. Shows nothing when the set has no sources or nothing matches.
 */
export function SourceRefs({ text, className = '' }: { text: string; className?: string }) {
  const find = useContext(Context)
  const refs = useMemo(() => (find && text.trim() ? find(text) : []), [find, text])
  // Which chip is open, remembered with its text so moving to the next question closes it.
  const [open, setOpen] = useState<{ text: string; at: number } | null>(null)
  if (!refs.length) return null
  const shown = open && open.text === text ? refs[open.at] : undefined

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <ul className="flex flex-wrap items-center gap-2" aria-label="Where this is covered">
        {refs.map((r, i) => {
          const Icon = ICON[r.kind]
          const on = shown === r
          return (
            <li key={r.label}>
              <button
                type="button"
                aria-expanded={on}
                onClick={() => setOpen(on ? null : { text, at: i })}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border-(length:--bw) border-line px-3 text-sm font-extrabold transition-colors ${on ? 'bg-sky text-on-accent' : 'bg-surface-2 text-text hover:bg-surface'}`}
              >
                <Icon size={16} weight={on ? 'fill' : 'bold'} aria-hidden />
                {r.label}
              </button>
            </li>
          )
        })}
      </ul>
      {shown && (
        <p className="inset px-3 py-2 text-sm leading-relaxed text-text">
          <strong>{shown.label}: </strong>
          {shown.excerpt}
        </p>
      )}
    </div>
  )
}
