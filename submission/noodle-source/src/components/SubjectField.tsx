import { useId, useState } from 'react'

/** A subject box that suggests the subjects already in use, so the same one is spelled the same way. */
export function SubjectInput({ value, onChange, suggestions, id, placeholder = 'For example: Biology 101' }: { value: string; onChange: (v: string) => void; suggestions: string[]; id?: string; placeholder?: string }) {
  const list = useId()
  return (
    <>
      <input id={id} className="field" list={list} maxLength={60} autoComplete="off" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
      <datalist id={list}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </>
  )
}

/** Edits a saved set's subject in place. Saves when the box loses focus or Enter is pressed. */
export function SubjectEditor({ value, suggestions, onSave, label }: { value: string | null; suggestions: string[]; onSave: (subject: string) => Promise<void>; label: string }) {
  const [draft, setDraft] = useState(value ?? '')
  const [saving, setSaving] = useState(false)
  const list = useId()

  async function save() {
    if (draft.trim() === (value ?? '')) return
    setSaving(true)
    try {
      await onSave(draft.trim())
    } catch {
      setDraft(value ?? '')
    } finally {
      setSaving(false)
    }
  }

  return (
    <label className="flex items-center gap-2">
      <span className="text-sm font-bold text-soft">{label}</span>
      <input
        className="field min-h-10 w-52 py-1 text-sm"
        list={list}
        maxLength={60}
        autoComplete="off"
        placeholder="Add a subject"
        value={draft}
        disabled={saving}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      />
      <datalist id={list}>
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </label>
  )
}
