import type { ReactNode } from 'react'
import { sfx } from '../lib/sound'

export function Chip({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => {
        sfx.tap()
        onClick()
      }}
      className={[
        'min-h-10 rounded-full border-(length:--bw) border-line px-4 text-sm font-extrabold transition-[transform,background-color,box-shadow] duration-100',
        selected ? 'bg-sky text-on-accent shadow-(--sh-lift-s) -translate-y-px' : 'bg-surface-2 text-text hover:bg-surface',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

export function ChipGroup<T extends string | number>({ label, value, options, onChange }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-bold text-soft">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <Chip key={String(o.value)} selected={o.value === value} onClick={() => onChange(o.value)}>
            {o.label}
          </Chip>
        ))}
      </div>
    </fieldset>
  )
}
