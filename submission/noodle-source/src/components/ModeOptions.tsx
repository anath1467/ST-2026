import type { Detail, Difficulty, GenerateOptions, ModeId } from '../../shared/types'
import { MODES } from '../modes/registry'
import { ChipGroup } from './Chip'

const DIFFICULTIES: { value: Difficulty; label: string }[] = [
  { value: 'easy', label: 'Easy' },
  { value: 'medium', label: 'Medium' },
  { value: 'hard', label: 'Hard' },
]

const DETAILS: { value: Detail; label: string }[] = [
  { value: 'brief', label: 'Brief' },
  { value: 'standard', label: 'Standard' },
  { value: 'detailed', label: 'In depth' },
]

export function ModeOptions({ mode, value, onChange }: { mode: ModeId; value: GenerateOptions; onChange: (v: GenerateOptions) => void }) {
  const meta = MODES[mode]
  const opts = { ...meta.defaults, ...value }
  if (!meta.counts && !meta.difficulty && !meta.detail) return null
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-4">
      {meta.counts && (
        <ChipGroup label={meta.countLabel ?? 'How many'} value={opts.count ?? meta.counts[0]} options={meta.counts.map((c) => ({ value: c, label: String(c) }))} onChange={(count) => onChange({ ...opts, count })} />
      )}
      {meta.difficulty && <ChipGroup label="Difficulty" value={opts.difficulty ?? 'medium'} options={DIFFICULTIES} onChange={(difficulty) => onChange({ ...opts, difficulty })} />}
      {meta.detail && <ChipGroup label="Detail" value={opts.detail ?? 'standard'} options={DETAILS} onChange={(detail) => onChange({ ...opts, detail })} />}
    </div>
  )
}
