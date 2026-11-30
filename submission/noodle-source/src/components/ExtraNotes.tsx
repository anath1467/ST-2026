import { useRef, useState } from 'react'
import { ACCEPTED_FILES, extractPages, MAX_TEXT_BYTES } from '../lib/extract'
import { appendNotes, NOTES_LIMIT } from '../lib/extraNotes'
import type { StudySet } from '../lib/repo/types'
import { useApp } from '../store/app'
import { Button } from './Button'

export function ExtraNotes({ set, onSaved }: { set: StudySet; onSaved: (set: StudySet) => void }) {
  const repo = useApp((s) => s.repo)
  const [text, setText] = useState('')
  const [files, setFiles] = useState<{ name: string; text: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const lock = useRef(false)
  const extra = [text.trim(), ...files.map((f) => `[Supplement: ${f.name}]\n${f.text}`)].filter(Boolean).join('\n\n')
  const total = set.notes.length + (extra ? extra.length + 2 : 0)

  async function read(selected: File[]) {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(''); setMessage('')
    try {
      const added: typeof files = []
      for (const f of selected) {
        const pages = await extractPages(f)
        const content = pages.map((p, i) => p.trim() ? `${pages.length > 1 ? `[Page ${i + 1}] ` : ''}${p.trim()}` : '').filter(Boolean).join('\n\n')
        if (!content) throw new Error(`${f.name} has no readable text.`)
        added.push({ name: f.name, text: content })
        if (added.reduce((n, x) => n + x.text.length, 0) > MAX_TEXT_BYTES) throw new Error('Choose fewer files at once.')
      }
      setFiles((previous) => [...previous, ...added])
    } catch (err) { setError((err as Error).message) }
    finally { lock.current = false; setBusy(false) }
  }

  async function save() {
    if (lock.current) return
    lock.current = true; setBusy(true); setError(''); setMessage('')
    try {
      const cleaned = appendNotes('', extra)
      appendNotes(set.notes, cleaned)
      const updated = await repo.appendNotes(set.id, cleaned)
      onSaved(updated); setText(''); setFiles([])
      setMessage('Material added. Cook a fresh batch in an activity to include it.')
    } catch (err) { setError((err as Error).message || 'Could not save the extra material.') }
    finally { lock.current = false; setBusy(false) }
  }

  return <details className="panel p-5">
    <summary className="cursor-pointer font-display text-2xl">Add extra notes & material</summary>
    <div className="mt-4 flex flex-col gap-3">
      <p className="text-sm text-soft">Add to this set without replacing your original notes. Files are imported as text. Existing activities, cheat sheets and lecture rooms stay as they are.</p>
      <label className="flex flex-col gap-2 font-bold">Extra text & notes
        <textarea className="field min-h-32" value={text} disabled={busy} maxLength={NOTES_LIMIT} onChange={(e) => setText(e.target.value)} placeholder="Paste extra context, lecture notes or a useful explanation…" />
      </label>
      <label className="flex flex-col gap-2 text-sm font-bold">Supplementary files (.txt, .md, .csv, .rtf, .pdf, .pptx)
        <input type="file" multiple accept={ACCEPTED_FILES} disabled={busy} onChange={(e) => { const chosen = Array.from(e.target.files ?? []); e.target.value = ''; void read(chosen) }} />
      </label>
      {files.length > 0 && <ul className="flex flex-col gap-2">{files.map((f, i) => <li key={i} className="flex items-center justify-between gap-3 rounded-control bg-surface-2 p-3"><span className="min-w-0 truncate">{f.name} · {f.text.length.toLocaleString()} characters</span><Button size="sm" variant="plain" disabled={busy} aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, n) => n !== i))}>Remove</Button></li>)}</ul>}
      <p className={`text-sm ${total > NOTES_LIMIT ? 'text-bad' : 'text-soft'}`}>{total.toLocaleString()} / {NOTES_LIMIT.toLocaleString()} characters in this set</p>
      {error && <p role="alert" className="text-bad">{error}</p>}
      {message && <p role="status" className="text-good">{message}</p>}
      <Button className="self-start" disabled={busy || !extra || total > NOTES_LIMIT} onClick={() => void save()}>{busy ? 'Working…' : 'Add to study set'}</Button>
    </div>
  </details>
}
