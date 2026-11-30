import { Copy } from '@phosphor-icons/react'
import { Button } from '../components/Button'
import { StillTangled } from '../components/StillTangled'
import { toast } from '../components/Toaster'
import type { ModeProps } from './types'
import { SourceRefs } from '../components/SourceRefs'

export default function Summary({ content, set, earn, finish }: ModeProps<'summary'>) {
  async function copy() {
    const text = [set.title, content.overview, ...content.sections.map((s) => `${s.heading}\n${s.points.map((p) => `- ${p}`).join('\n')}`)].filter(Boolean).join('\n\n')
    try {
      await navigator.clipboard.writeText(text)
      toast('Summary copied.', 'good')
    } catch {
      toast('Could not copy. Select the text instead.', 'bad')
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <article className="panel flex flex-col gap-6 p-6 md:p-8">
        {content.overview && <p className="max-w-[65ch] text-xl font-semibold leading-relaxed">{content.overview}</p>}
        {content.sections.map((s, i) => (
          <section key={i} className="max-w-[65ch]">
            <h2 className="font-display text-2xl">{s.heading}</h2>
            <ul className="mt-2 flex list-disc flex-col gap-1.5 pl-5 leading-relaxed marker:text-broth">
              {s.points.map((p, j) => (
                <li key={j}>{p}</li>
              ))}
            </ul>
            <SourceRefs text={`${s.heading} ${s.points.join(' ')}`} className="mt-3" />
          </section>
        ))}
        <div className="flex flex-wrap justify-between gap-3 border-t-(length:--bw) border-dashed border-surface-2 pt-5">
          <Button variant="plain" size="sm" icon={<Copy weight="bold" />} onClick={copy}>
            Copy summary
          </Button>
          <Button
            variant="good"
            onClick={() => {
              earn(10)
              finish({ headline: 'Summary read', detail: 'Now test it: a Ramen Run game locks it in.' })
            }}
          >
            I've read it
          </Button>
        </div>
      </article>

      {content.keyTerms.length > 0 && (
        <aside className="flex flex-col gap-3 self-start lg:sticky lg:top-24">
          <h2 className="font-display text-2xl">Key terms</h2>
          <dl className="flex flex-col gap-3">
            {content.keyTerms.map((t, i) => (
              <div key={i} className="inset flex flex-col gap-1 p-3">
                <dt className="font-extrabold">{t.term}</dt>
                <dd className="text-sm text-soft">{t.def}</dd>
                <div className="pt-1">
                  <StillTangled concept={t.term} explanation={t.def} />
                </div>
                <SourceRefs text={`${t.term} ${t.def}`} />
              </div>
            ))}
          </dl>
        </aside>
      )}
    </div>
  )
}
