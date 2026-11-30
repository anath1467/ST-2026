import { useMemo, useState } from 'react'
import { Button } from '../components/Button'
import { Meter } from '../components/Meter'
import { SourceRefs } from '../components/SourceRefs'
import { sfx } from '../lib/sound'
import { answersMatch } from '../lib/util'
import type { ModeProps } from './types'

type Status = 'empty' | 'right' | 'wrong' | 'revealed'

export default function FillBlanks({ content, earn, finish }: ModeProps<'fillblanks'>) {
  const blanks = useMemo(() => content.paragraphs.flat().flatMap((s) => (s.kind === 'blank' ? [s.answer] : [])), [content])
  const [values, setValues] = useState<string[]>(() => blanks.map(() => ''))
  const [status, setStatus] = useState<Status[]>(() => blanks.map(() => 'empty'))
  const [checks, setChecks] = useState(0)
  const [revealed, setRevealed] = useState(false)

  const right = status.filter((s) => s === 'right').length

  function check() {
    let gained = 0
    const next = status.map((s, i) => {
      if (s === 'right' || s === 'revealed') return s
      if (answersMatch(values[i], blanks[i])) {
        gained++
        return 'right'
      }
      return values[i].trim() ? 'wrong' : 'empty'
    })
    setStatus(next)
    setChecks((c) => c + 1)
    if (gained) {
      sfx.correct()
      earn(gained * (checks === 0 ? 6 : 4))
    } else sfx.wrong()
    if (next.every((s) => s === 'right')) {
      finish({ headline: 'Every gap filled', detail: checks === 0 ? 'Perfect on the first check.' : `Done in ${checks + 1} checks.` })
    }
  }

  // Show the answers in the gaps and stay here, so they can be read. The results screen comes from "Finish".
  function reveal() {
    setValues(blanks)
    setStatus((s) => s.map((x) => (x === 'right' ? x : 'revealed')))
    setRevealed(true)
  }

  function done() {
    finish({ headline: 'Answers revealed', detail: `You filled ${right} of ${blanks.length} yourself. Try a fresh batch later to lock the rest in.` })
  }

  let blankIndex = -1
  const styles: Record<Status, string> = {
    empty: 'bg-surface-2',
    right: 'bg-good-soft border-good',
    wrong: 'bg-bad-soft border-bad',
    revealed: 'bg-surface-2 italic',
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <Meter value={right / blanks.length} tone="good" label="Gaps filled" />
        </div>
        <span className="font-display text-lg tabular">
          {right}/{blanks.length}
        </span>
      </div>

      <form
        className="panel flex flex-col gap-5 p-6 text-lg leading-[2.6] md:p-8"
        onSubmit={(e) => {
          e.preventDefault()
          check()
        }}
      >
        {content.paragraphs.map((paragraph, p) => (
          <p key={p}>
            {paragraph.map((seg, s) => {
              if (seg.kind === 'text') return <span key={s}>{seg.text}</span>
              blankIndex++
              const i = blankIndex
              const locked = status[i] === 'right' || status[i] === 'revealed'
              return (
                <input
                  key={s}
                  value={values[i]}
                  disabled={locked}
                  aria-label={`Gap ${i + 1}`}
                  aria-invalid={status[i] === 'wrong'}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    const v = e.target.value
                    setValues((vals) => vals.map((x, j) => (j === i ? v : x)))
                    if (status[i] === 'wrong') setStatus((st) => st.map((x, j) => (j === i ? 'empty' : x)))
                  }}
                  style={{ width: `${Math.max(6, blanks[i].length + 2)}ch` }}
                  className={`mx-1 inline-block rounded-[10px] border-(length:--bw) border-line px-2 py-0.5 text-center align-middle font-bold leading-normal text-text outline-none focus:border-sky ${styles[status[i]]}`}
                />
              )
            })}
          </p>
        ))}
        {revealed && (
          <div className="flex flex-col gap-3">
            {content.paragraphs.map((paragraph, p) => (
              <SourceRefs key={p} text={paragraph.map((seg) => (seg.kind === 'text' ? seg.text : seg.answer)).join('')} />
            ))}
          </div>
        )}
        {revealed ? (
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <p className="font-bold text-soft" role="status">
              The answers are in the gaps. {right > 0 ? `You filled ${right} of ${blanks.length} yourself.` : 'Read through them, then finish.'}
            </p>
            <Button onClick={done}>Finish</Button>
          </div>
        ) : (
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button variant="plain" onClick={reveal}>
              Show answers
            </Button>
            <Button type="submit" silent>
              Check answers
            </Button>
          </div>
        )}
      </form>
    </div>
  )
}
