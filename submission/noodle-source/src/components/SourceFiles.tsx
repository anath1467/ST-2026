import { BookOpenText, Microphone, UploadSimple, X } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { cleanText, extractPages, MAX_TEXT_BYTES } from '../lib/extract'
import type { SetFile } from '../lib/files'
import { parsePageRange, parseTranscript } from '../lib/relevance'
import { Button } from './Button'
import { toast } from './Toaster'

export type Textbook = NonNullable<SetFile['textbook']>
export type Transcript = NonNullable<SetFile['transcript']>

/** One extra source: a file to read, or a line showing what was added. */
function SourceRow({ icon, title, hint, added, busy, accept, onFile, onClear, extra, children }: { icon: ReactNode; title: string; hint: string; added?: string; busy?: boolean; accept: string; onFile: (f: File) => void; onClear: () => void; extra?: ReactNode; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  return (
    <div className="inset flex flex-col gap-2 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sky" aria-hidden>
          {icon}
        </span>
        <div className="min-w-48 flex-1">
          <p className="font-extrabold">{title}</p>
          <p className="text-sm text-soft">{added ?? hint}</p>
        </div>
        {added ? (
          <Button variant="plain" size="sm" icon={<X weight="bold" />} onClick={onClear} aria-label={`Remove ${title.toLowerCase()}`}>
            Remove
          </Button>
        ) : (
          <Button variant="sky" size="sm" icon={<UploadSimple weight="bold" />} disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Reading...' : 'Add file'}
          </Button>
        )}
        <input ref={input} type="file" accept={accept} className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} onClick={(e) => ((e.target as HTMLInputElement).value = '')} />
      </div>
      {extra}
      {!added && children}
    </div>
  )
}

/**
 * The course textbook and the lecture transcript for a set. It reads the files and hands the result to its
 * parent, which decides where to keep it: in memory on the new-set page, on this device on a saved set.
 */
export function SourceFiles({ textbook, transcript, onTextbook, onTranscript }: { textbook?: Textbook; transcript?: Transcript; onTextbook: (next: Textbook | undefined) => void; onTranscript: (next: Transcript | undefined) => void }) {
  const [reading, setReading] = useState(false)
  const [pasting, setPasting] = useState(false)
  const [pasted, setPasted] = useState('')
  // The pages box is typed freely and only saved once it names real pages.
  const [range, setRange] = useState(textbook?.range ?? '')
  useEffect(() => setRange(textbook?.range ?? ''), [textbook?.name, textbook?.range])

  const check = parsePageRange(range, textbook?.pages.length ?? Infinity)
  const rangeError = 'error' in check ? check.error : null

  async function addTextbook(f: File) {
    setReading(true)
    try {
      const pages = await extractPages(f)
      // Pages typed before the file was chosen are kept only if the book really has them.
      const keep = !('error' in parsePageRange(range, pages.length)) && range.trim()
      onTextbook({ name: f.name, pages, range: keep || undefined })
    } catch (err) {
      toast((err as Error).message || 'Could not read that textbook.', 'bad')
    } finally {
      setReading(false)
    }
  }

  function saveRange() {
    if (!textbook || rangeError || (textbook.range ?? '') === range.trim()) return
    onTextbook({ ...textbook, range: range.trim() || undefined })
  }

  function saveTranscript(name: string, raw: string) {
    // Control characters and hidden text tricks are dropped before anything else sees the transcript.
    const { text, cues } = parseTranscript(cleanText(raw, MAX_TEXT_BYTES))
    if (text.split(/\s+/).length < 30) return toast('That transcript is too short to use.', 'bad')
    onTranscript({ name, text: text.slice(0, 400_000), cues })
    setPasting(false)
    setPasted('')
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="grid gap-3 md:grid-cols-2">
        <SourceRow
          icon={<BookOpenText size={30} weight="duotone" />}
          title="Textbook"
          hint="Noodle finds the pages that cover each idea and cites them, like Textbook p. 42."
          added={textbook ? `${textbook.name} (${textbook.pages.length} pages)` : undefined}
          extra={
            <label className="flex flex-col gap-1 text-sm">
              <span className="font-bold">Pages to use (optional)</span>
              <input
                className="field"
                value={range}
                placeholder="All pages, or like 42-67, 80"
                inputMode="text"
                autoComplete="off"
                aria-invalid={rangeError ? true : undefined}
                aria-describedby="range-hint"
                onChange={(e) => setRange(e.target.value)}
                onBlur={saveRange}
              />
              <span id="range-hint" className={rangeError ? 'font-bold text-bad' : 'text-soft'}>
                {rangeError ?? (range.trim() ? 'Noodle only searches these pages, so references stay on topic.' : 'Naming the chapters you need keeps references on topic.')}
              </span>
            </label>
          }
          busy={reading}
          accept=".pdf,.txt,.md,.markdown,.pptx"
          onFile={addTextbook}
          onClear={() => onTextbook(undefined)}
        />
        <SourceRow
          icon={<Microphone size={30} weight="duotone" />}
          title="Lecture transcript"
          hint="A .txt, .vtt or .srt file, or paste it. Noodle points to what the lecturer said, with the time when the file has one."
          added={transcript ? `${transcript.name} (${transcript.text.split(/\s+/).length.toLocaleString()} words)` : undefined}
          accept=".txt,.md,.vtt,.srt"
          onFile={async (f) => (f.size > MAX_TEXT_BYTES ? toast('That transcript is over 5 MB.', 'bad') : saveTranscript(f.name, await f.text()))}
          onClear={() => onTranscript(undefined)}
        >
          {pasting ? (
            <div className="flex flex-col gap-2">
              <textarea className="field min-h-28 resize-y" placeholder="Paste the transcript here" value={pasted} onChange={(e) => setPasted(e.target.value)} />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => saveTranscript('Pasted transcript', pasted)} disabled={!pasted.trim()}>
                  Use this
                </Button>
                <Button size="sm" variant="plain" onClick={() => setPasting(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <button type="button" className="self-start text-sm font-bold text-soft underline hover:text-text" onClick={() => setPasting(true)}>
              Paste text instead
            </button>
          )}
        </SourceRow>
      </div>
      {textbook && <p className="text-sm text-soft">Page numbers count pages in the textbook file, which can differ from the numbers printed on them.</p>}
    </div>
  )
}
