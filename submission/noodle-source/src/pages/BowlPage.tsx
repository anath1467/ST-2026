import { ArrowLeft, Check, Coins, ShareNetwork } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { Link } from 'react-router'
import { Bowl } from '../components/Bowl'
import { Button } from '../components/Button'
import { toast } from '../components/Toaster'
import { availableXp, ingredients, levelProgress, liveStreak, localDate, type Ingredient } from '../lib/progress'
import { bowlImage, shareOrDownload } from '../lib/shareBowl'
import { useApp } from '../store/app'

function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="inset flex flex-col px-4 py-3">
      <span className="font-display text-3xl tabular">{value}</span>
      <span className="text-sm font-bold text-soft">{label}</span>
    </div>
  )
}

export function BowlPage() {
  const profile = useApp((s) => s.profile)!
  const activity = useApp((s) => s.activity)
  const buyIngredient = useApp((s) => s.buyIngredient)
  const svgRef = useRef<SVGSVGElement>(null)
  const [sharing, setSharing] = useState(false)
  const [buying, setBuying] = useState<string | null>(null)
  const spendable = availableXp(profile)

  async function buy(item: Ingredient) {
    setBuying(item.id)
    try {
      await buyIngredient(item.id)
      toast(`${item.name} added to your bowl.`, 'good')
    } catch (err) {
      toast((err as Error).message || 'Could not buy that.', 'bad')
    } finally {
      setBuying(null)
    }
  }

  const all = ingredients(profile)
  const unlocked = all.filter((i) => i.unlocked)
  const today = activity[localDate()] ?? 0
  const { level, into, needed } = levelProgress(profile.xp)

  async function share() {
    if (!svgRef.current) return
    setSharing(true)
    try {
      const blob = await bowlImage(svgRef.current, profile, unlocked.length)
      const outcome = await shareOrDownload(blob, 'my-noodle-bowl.png')
      if (outcome === 'downloaded') toast('Bowl saved as an image.', 'good')
    } catch (err) {
      toast((err as Error).message || 'Could not create the image.', 'bad')
    } finally {
      setSharing(false)
    }
  }

  return (
    <div className="mx-auto max-w-3xl">
      <section className="flex flex-col gap-5" aria-labelledby="bowl-heading">
        <div>
          <Link to="/app/customise" className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
            <ArrowLeft weight="bold" /> Customise
          </Link>
          <h1 id="bowl-heading" className="mt-3 font-display text-4xl [overflow-wrap:anywhere] md:text-5xl">
            {profile.displayName}'s bowl
          </h1>
        </div>
        <div className="panel flex flex-col items-center gap-4 p-6">
          <Bowl ref={svgRef} level={today / profile.dailyGoal} toppings={unlocked.map((i) => i.id)} size={320} steaming={today >= profile.dailyGoal} />
          <Button icon={<ShareNetwork weight="bold" />} onClick={share} disabled={sharing}>
            {sharing ? 'Plating...' : 'Share my bowl'}
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat value={level} label={`Level (${into}/${needed})`} />
          <Stat value={profile.xp} label="Total XP" />
          <Stat value={liveStreak(profile)} label="Day streak" />
          <Stat value={profile.goalDays} label="Goals hit" />
        </div>

        <div className="mt-2 flex flex-wrap items-end justify-between gap-2">
          <h2 className="font-display text-3xl">Toppings</h2>
          <p className="inline-flex items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 py-1 font-extrabold" title="Your XP minus what you have already spent. Your level does not go down.">
            <Coins size={20} weight="fill" className="text-lantern" aria-hidden />
            <span className="tabular">{spendable}</span> XP to spend
          </p>
        </div>
        <p className="-mt-2 text-soft">Pick any topping you like and pay for it with XP. Your level keeps counting everything you have ever earned.</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {all.map((i) => {
            const short = i.price - spendable
            return (
              <li key={i.id} className={`flex flex-col gap-2 rounded-control border-(length:--bw) border-line p-3 ${i.unlocked ? 'bg-good-soft' : 'bg-surface'}`}>
                <span className="flex items-center gap-1.5 font-extrabold">
                  {i.unlocked && <Check weight="bold" className="shrink-0 text-good" aria-hidden />}
                  {i.name}
                </span>
                {i.unlocked ? (
                  <span className="text-sm text-soft">{i.owned ? 'On your bowl. Bought with XP.' : 'On your bowl. You earned it.'}</span>
                ) : (
                  <>
                    <Button size="sm" variant={short > 0 ? 'plain' : 'primary'} disabled={short > 0 || buying !== null} onClick={() => void buy(i)} aria-label={`Buy ${i.name} for ${i.price} XP`}>
                      {buying === i.id ? 'Adding...' : `${i.price} XP`}
                    </Button>
                    <span className="text-xs text-soft">{short > 0 ? `${short} XP to go. ` : ''}Free when you: {i.requirement.charAt(0).toLowerCase() + i.requirement.slice(1)}</span>
                  </>
                )}
              </li>
            )
          })}
        </ul>
      </section>
    </div>
  )
}
