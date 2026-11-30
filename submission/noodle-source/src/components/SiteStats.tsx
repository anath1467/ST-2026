import { HandHeart, UsersThree } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import type { SiteStats as Stats } from '../lib/repo/types'
import { useApp } from '../store/app'
import { Button } from './Button'
import { toast } from './Toaster'

const nf = new Intl.NumberFormat()

/** Historical total plus deduplicated growth. Hidden without the cloud. */
export function SiteStats({ className = '' }: { className?: string }) {
  const repo = useApp((s) => s.repo)
  const ready = useApp((s) => s.status === 'ready')
  const [stats, setStats] = useState<Stats | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!ready) return
    let alive = true
    repo.siteStats().then((s) => alive && setStats(s), () => alive && setStats(null))
    return () => {
      alive = false
    }
  }, [repo, ready])

  if (!stats) return null

  async function interested() {
    if (busy || stats?.youInterested) return
    setBusy(true)
    try {
      setStats(await repo.expressInterest())
      toast('Thanks, we have counted you in.', 'good')
    } catch (err) {
      toast((err as Error).message || 'Could not save that. Please try again.', 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className={`panel flex flex-wrap items-center justify-between gap-4 p-5 ${className}`} aria-label="Noodle in numbers">
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        <div className="flex items-center gap-3">
          <UsersThree size={32} weight="duotone" className="shrink-0 text-sky" aria-hidden />
          <div className="flex flex-col-reverse">
            <dt className="text-sm font-bold text-soft">
              {stats.users === 1 ? 'total noodler' : 'total noodlers'}
            </dt>
            <dd className="font-display text-3xl leading-none tabular">{nf.format(stats.users)}</dd>
          </div>
        </div>
      </dl>
      <Button variant={stats.youInterested ? 'plain' : 'sakura'} disabled={busy || stats.youInterested} icon={<HandHeart weight="fill" aria-hidden />} onClick={interested}>
        {stats.youInterested ? "You're interested" : "I'm interested"}
      </Button>
    </section>
  )
}
