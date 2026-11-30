import { ArrowLeft, Check, CheckCircle, Coins, DiceFive, Eye, Lock } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/Button'
import { AtmospherePair } from '../components/AtmospherePair'
import { Chip } from '../components/Chip'
import { RARITY, WallpaperThumb } from '../components/shopBits'
import { toast } from '../components/Toaster'
import { WALLPAPERS } from '../components/Wallpaper'
import { collection, itemsIn, missingRequirements, owns, ownedItems, randomWallpaper } from '../lib/cosmetics'
import { RARITIES, type CosmeticDef, type Rarity } from '../lib/cosmeticData'
import { availableXp } from '../lib/progress'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'

export function Wallpapers() {
  const profile = useApp((s) => s.profile)!
  const buyCosmetic = useApp((s) => s.buyCosmetic)
  const { wallpaper, setWallpaper, preview, setPreview } = useSettings()
  const [rarity, setRarity] = useState<Rarity | 'all'>('all')
  const [busy, setBusy] = useState<string | null>(null)

  // Leaving the page puts any preview back.
  useEffect(() => () => { setPreview(null); useSettings.getState().setSkinPreview(null) }, [setPreview])

  const spendable = availableXp(profile)
  const have = collection(profile).wallpapers
  const all = itemsIn('wallpaper')
  // The browser lists every wallpaper, owned or not. Owned ones carry a green tick.
  const shown = rarity === 'all' ? all : all.filter((i) => i.rarity === rarity)
  // What you own, sorted into rarity groups, rarest first.
  const collected = RARITIES.map((r) => ({ ...r, items: ownedItems(profile, 'wallpaper').filter((i) => i.rarity === r.id) }))
    .filter((r) => r.items.length)
    .reverse()
  const collectedCount = collected.reduce((n, r) => n + r.items.length, 0)
  const previewing = preview ? all.find((i) => i.id === preview) : null

  async function buy(def: CosmeticDef) {
    setBusy(def.id)
    try {
      await buyCosmetic(def.id)
      toast(`${def.name} is yours.`, 'good')
    } catch (err) {
      toast((err as Error).message || 'Could not buy that.', 'bad')
    } finally {
      setBusy(null)
    }
  }

  const renderItem = (def: CosmeticDef) => {
    const isOwned = owns(profile, def.id)
    const missing = missingRequirements(profile, def)
    const short = def.price - spendable
    const inUse = wallpaper === def.id && !preview
    const trying = preview === def.id
    const r = RARITY[def.rarity]
    return (
      <li key={def.id} className={`flex flex-col gap-2 rounded-control border-(length:--bw) border-line p-2.5 ${inUse ? 'bg-good-soft' : 'bg-surface'} ${trying ? 'ring-3 ring-sky' : ''}`}>
        <button type="button" onClick={() => setPreview(trying ? null : def.id)} aria-pressed={trying} aria-label={`${trying ? 'Stop previewing' : 'Preview'} ${def.name}`} className="flex flex-col items-center gap-1.5 rounded-small p-1 text-left hover:bg-surface-2">
          <WallpaperThumb id={def.id} />
          <span className="flex w-full items-start gap-1 font-extrabold leading-tight">
            {isOwned && <CheckCircle size={18} weight="fill" className="mt-px shrink-0 text-good" aria-label="Owned" />}
            {def.name}
          </span>
          <span className={`w-full text-xs font-extrabold ${r.text}`}>{r.label}</span>
        </button>

        <div className="mt-auto flex flex-col gap-2">
        <AtmospherePair id={def.id} />
        {isOwned ? (
          <Button size="sm" variant={inUse ? 'plain' : 'primary'} disabled={inUse} onClick={() => setWallpaper(def.id)}>
            {inUse ? 'In use' : 'Use it'}
          </Button>
        ) : missing.length ? (
          <p className="flex items-start gap-1.5 text-xs font-bold text-soft">
            <Lock size={14} weight="fill" className="mt-0.5 shrink-0" aria-hidden />
            <span>{missing.join('. ')}. Then {def.price} XP.</span>
          </p>
        ) : (
          <>
            <Button size="sm" variant={short > 0 ? 'plain' : 'primary'} disabled={short > 0 || busy !== null} onClick={() => void buy(def)} aria-label={`Buy ${def.name} for ${def.price} XP`}>
              {busy === def.id ? 'Buying...' : `${def.price} XP`}
            </Button>
            {short > 0 && <span className="text-xs text-soft">{short} XP to go</span>}
          </>
        )}
        {inUse && (
          <span className="flex items-center gap-1 text-xs font-bold text-soft">
            <Check size={14} weight="bold" aria-hidden /> Your wallpaper
          </span>
        )}
        </div>
      </li>
    )
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <div>
        <Link to="/app/customise" className="inline-flex items-center gap-1.5 font-bold text-soft hover:text-text">
          <ArrowLeft weight="bold" /> Customise
        </Link>
        <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
          <h1 className="font-display text-4xl md:text-5xl">Wallpapers</h1>
          <p className="inline-flex items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 py-1 font-extrabold" title="Your XP minus what you have already spent, on toppings and the wardrobe too. Your level does not go down.">
            <Coins size={20} weight="fill" className="text-lantern" aria-hidden />
            <span className="tabular">{spendable}</span> XP to spend
          </p>
        </div>
        <p className="mt-2 max-w-2xl text-lg text-soft">
          Animated backgrounds for the whole app. Tap one to see it behind this page before you buy. They all follow your theme and stop moving when animations are off. You own {have.owned} of {have.total}.
        </p>
      </div>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="collection-title">
        <h2 id="collection-title" className="font-display text-2xl">
          Your collection
        </h2>
        {collected.length ? (
          <>
            <p className="text-soft">Wallpapers you own, sorted by rarity. {collectedCount} of {all.length}.</p>
            {collected.map((group) => (
              <div key={group.id} className="flex flex-col gap-2">
                <h3 className="font-extrabold text-soft">
                  {group.name} <span className="tabular">({group.items.length})</span>
                </h3>
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{group.items.map(renderItem)}</ul>
              </div>
            ))}
          </>
        ) : (
          <p className="text-soft">Nothing yet. Wallpapers you buy or win appear here.</p>
        )}
      </section>

      <section className="panel flex flex-col gap-3 p-5" aria-labelledby="free-wallpapers">
        <h2 id="free-wallpapers" className="font-display text-2xl">
          Free for everyone
        </h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Free wallpapers">
          {WALLPAPERS.map((w) => (
            <Chip key={w.id} selected={wallpaper === w.id && !preview} onClick={() => setWallpaper(w.id)}>
              {w.label}
            </Chip>
          ))}
        </div>
        <div>
          <Button variant="sky" size="sm" icon={<DiceFive weight="fill" aria-hidden />} onClick={() => setWallpaper(randomWallpaper(profile, WALLPAPERS.map((w) => w.id), wallpaper))}>
            Random wallpaper
          </Button>
        </div>
        <p className="text-sm text-soft">The Japanese scenes and a plain background. The ones you buy below appear here in Settings too.</p>
      </section>

      {previewing && (
        <div role="status" className="inset flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="flex items-center gap-2 font-bold">
            <Eye size={20} weight="bold" aria-hidden /> Showing {previewing.name} behind this page
          </span>
          <Button size="sm" variant="plain" onClick={() => setPreview(null)}>
            Stop previewing
          </Button>
        </div>
      )}

      <section className="flex flex-col gap-4" aria-label="All wallpapers">
        <h2 className="font-display text-2xl">Everything</h2>
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by rarity">
          <Chip selected={rarity === 'all'} onClick={() => setRarity('all')}>
            All
          </Chip>
          {RARITIES.map((r) => (
            <Chip key={r.id} selected={rarity === r.id} onClick={() => setRarity(r.id)}>
              {r.name}
            </Chip>
          ))}
        </div>

        <p className="text-soft">{shown.filter((i) => owns(profile, i.id)).length} of {shown.length} owned.</p>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{shown.map(renderItem)}</ul>
      </section>
    </div>
  )
}
