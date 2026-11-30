import { ArrowLeft, Check, CheckCircle, Coins, Eye, Lock } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/Button'
import { AtmospherePair } from '../components/AtmospherePair'
import { Chip } from '../components/Chip'
import { RARITY, ThemeSample } from '../components/shopBits'
import { toast } from '../components/Toaster'
import { collection, itemsIn, missingRequirements, owns, ownedItems, resolveSkin } from '../lib/cosmetics'
import { DEFAULT_SKIN, RARITIES, type CosmeticDef, type Rarity } from '../lib/cosmeticData'
import { availableXp } from '../lib/progress'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'

export function Themes() {
  const profile = useApp((s) => s.profile)!
  const buyCosmetic = useApp((s) => s.buyCosmetic)
  const { skin, setSkin, skinPreview, setSkinPreview, theme } = useSettings()
  const [rarity, setRarity] = useState<Rarity | 'all'>('all')
  const [busy, setBusy] = useState<string | null>(null)

  // Leaving the page puts any trial back.
  useEffect(() => () => { setSkinPreview(null); useSettings.getState().setPreview(null) }, [setSkinPreview])

  const spendable = availableXp(profile)
  const have = collection(profile).themes
  const all = itemsIn('skin')
  const using = resolveSkin(skin, profile.ownedCosmetics ?? [])
  const shown = rarity === 'all' ? all : all.filter((i) => i.rarity === rarity)
  // What you own, sorted into rarity groups, rarest first.
  const collected = RARITIES.map((r) => ({ ...r, items: ownedItems(profile, 'skin').filter((i) => i.rarity === r.id) }))
    .filter((r) => r.items.length)
    .reverse()
  const collectedCount = collected.reduce((n, r) => n + r.items.length, 0)
  const trying = skinPreview === DEFAULT_SKIN ? { name: 'Classic Noodle' } : skinPreview ? all.find((i) => i.id === skinPreview) : null
  const mode = theme === 'day' ? 'day' : 'night'

  async function buy(def: CosmeticDef) {
    setBusy(def.id)
    try {
      await buyCosmetic(def.id)
      toast(`${def.name} is yours.`, 'good')
      // Put it to use straight away, which is what most people want.
      setSkin(def.id)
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
    const inUse = using === def.id && !skinPreview
    const isTrying = skinPreview === def.id
    const r = RARITY[def.rarity]
    return (
      <li key={def.id} className={`flex flex-col gap-2 rounded-control border-(length:--bw) border-line p-2.5 ${inUse ? 'bg-good-soft' : 'bg-surface'} ${isTrying ? 'ring-3 ring-sky' : ''}`}>
        <ThemeSample id={def.id} mode={mode} />
        <div className="flex flex-col gap-0.5">
          <span className="flex items-start gap-1 font-extrabold leading-tight">
            {isOwned && <CheckCircle size={18} weight="fill" className="mt-px shrink-0 text-good" aria-label="Owned" />}
            {def.name}
          </span>
          <span className={`text-xs font-extrabold ${r.text}`}>{r.label}</span>
        </div>

        <div className="mt-auto flex flex-col gap-2">
        <Button size="sm" variant="plain" icon={<Eye weight="bold" aria-hidden />} aria-pressed={isTrying} onClick={() => setSkinPreview(isTrying ? null : def.id)}>
          {isTrying ? 'Stop trying' : 'Try it on the app'}
        </Button>

        <AtmospherePair id={def.id} />
        {isOwned ? (
          <Button size="sm" variant={inUse ? 'plain' : 'primary'} disabled={inUse} onClick={() => setSkin(def.id)}>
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
            <Check size={14} weight="bold" aria-hidden /> Your theme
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
          <h1 className="font-display text-4xl md:text-5xl">Themes</h1>
          <p className="inline-flex items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 py-1 font-extrabold" title="Your XP minus what you have already spent, on toppings and the wardrobe too. Your level does not go down.">
            <Coins size={20} weight="fill" className="text-lantern" aria-hidden />
            <span className="tabular">{spendable}</span> XP to spend
          </p>
        </div>
        <p className="mt-2 max-w-2xl text-lg text-soft">
          Change how the buttons, panels, top bar and colours look across all of Noodle. Every theme has a night and a day version, so the light and dark switch still works. You own {have.owned} of {have.total}.
        </p>
      </div>

      <section className="panel flex flex-col gap-3 p-5" aria-labelledby="free-themes">
        <h2 id="free-themes" className="font-display text-2xl">
          Free for everyone
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Chip selected={using === DEFAULT_SKIN && !skinPreview} onClick={() => setSkin(DEFAULT_SKIN)}>
            Classic Noodle
          </Chip>
          <Button
            size="sm"
            variant="plain"
            icon={<Eye weight="bold" aria-hidden />}
            aria-pressed={skinPreview === DEFAULT_SKIN}
            onClick={() => setSkinPreview(skinPreview === DEFAULT_SKIN ? null : DEFAULT_SKIN)}
          >
            {skinPreview === DEFAULT_SKIN ? 'Stop trying' : 'Try it on the app'}
          </Button>
        </div>
        <p className="text-sm text-soft">The look Noodle has always had. The themes you buy appear here too once you own them.</p>
      </section>

      {trying && (
        <div role="status" className="inset sticky top-20 z-20 flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <span className="flex items-center gap-2 font-bold">
            <Eye size={20} weight="bold" aria-hidden /> Trying {trying.name} on the whole app. Nothing is kept until you buy or use it.
          </span>
          <Button size="sm" variant="plain" onClick={() => setSkinPreview(null)}>
            Stop trying
          </Button>
        </div>
      )}

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="collection-title">
        <h2 id="collection-title" className="font-display text-2xl">
          Your collection
        </h2>
        {collected.length ? (
          <>
            <p className="text-soft">Themes you own, sorted by rarity. {collectedCount} of {all.length}.</p>
            {collected.map((group) => (
              <div key={group.id} className="flex flex-col gap-2">
                <h3 className="font-extrabold text-soft">
                  {group.name} <span className="tabular">({group.items.length})</span>
                </h3>
                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{group.items.map(renderItem)}</ul>
              </div>
            ))}
          </>
        ) : (
          <p className="text-soft">Nothing yet. Themes you buy appear here.</p>
        )}
      </section>

      <section className="flex flex-col gap-4" aria-label="All themes">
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
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">{shown.map(renderItem)}</ul>
      </section>
    </div>
  )
}
