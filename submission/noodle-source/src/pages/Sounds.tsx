import { ArrowLeft, Check, CheckCircle, Coins, Lock, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { RARITY } from '../components/shopBits'
import { toast } from '../components/Toaster'
import { collection, itemsIn, missingRequirements, owns, ownedItems } from '../lib/cosmetics'
import { RARITIES, type CosmeticDef, type Rarity } from '../lib/cosmeticData'
import { availableXp } from '../lib/progress'
import { previewPack } from '../lib/sound'
import { DEFAULT_PACK, resolvePack } from '../lib/soundPacks'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'

export function Sounds() {
  const profile = useApp((s) => s.profile)!
  const buyCosmetic = useApp((s) => s.buyCosmetic)
  const { soundPack, setSoundPack, soundOn } = useSettings()
  const [rarity, setRarity] = useState<Rarity | 'all'>('all')
  const [busy, setBusy] = useState<string | null>(null)

  const spendable = availableXp(profile)
  const have = collection(profile).sounds
  const all = itemsIn('sound')
  const using = resolvePack(soundPack, profile.ownedCosmetics ?? [])
  // The browser lists every pack, owned or not. Owned ones carry a green tick.
  const shown = rarity === 'all' ? all : all.filter((i) => i.rarity === rarity)
  // What you own, sorted into rarity groups, rarest first.
  const collected = RARITIES.map((r) => ({ ...r, items: ownedItems(profile, 'sound').filter((i) => i.rarity === r.id) }))
    .filter((r) => r.items.length)
    .reverse()
  const collectedCount = collected.reduce((n, r) => n + r.items.length, 0)

  async function buy(def: CosmeticDef) {
    setBusy(def.id)
    try {
      await buyCosmetic(def.id)
      toast(`${def.name} is yours.`, 'good')
      // Put it to use straight away, which is what most people want.
      setSoundPack(def.id)
      previewPack(def.id)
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
    const inUse = using === def.id
    const r = RARITY[def.rarity]
    return (
      <li key={def.id} className={`flex flex-col gap-2 rounded-control border-(length:--bw) border-line p-2.5 ${inUse ? 'bg-good-soft' : 'bg-surface'}`}>
        <button type="button" onClick={() => previewPack(def.id)} aria-label={`Listen to ${def.name}`} className="flex flex-col items-center gap-1.5 rounded-small p-1 text-left hover:bg-surface-2">
          <span className="grid h-16 w-full place-items-center rounded-small border-2 border-line bg-surface-2 text-sky">
            <SpeakerHigh size={34} weight="duotone" aria-hidden />
          </span>
          <span className="flex w-full items-start gap-1 font-extrabold leading-tight">
            {isOwned && <CheckCircle size={18} weight="fill" className="mt-px shrink-0 text-good" aria-label="Owned" />}
            {def.name}
          </span>
          <span className={`w-full text-xs font-extrabold ${r.text}`}>{r.label}</span>
        </button>

        {isOwned ? (
          <Button size="sm" variant={inUse ? 'plain' : 'primary'} disabled={inUse} onClick={() => setSoundPack(def.id)}>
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
            <Check size={14} weight="bold" aria-hidden /> Your sounds
          </span>
        )}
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
          <h1 className="font-display text-4xl md:text-5xl">Sounds</h1>
          <p className="inline-flex items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 py-1 font-extrabold" title="Your XP minus what you have already spent, on toppings and the wardrobe too. Your level does not go down.">
            <Coins size={20} weight="fill" className="text-lantern" aria-hidden />
            <span className="tabular">{spendable}</span> XP to spend
          </p>
        </div>
        <p className="mt-2 max-w-2xl text-lg text-soft">
          Change what taps, right and wrong answers, streaks and level-ups sound like. Tap any pack to hear it before you buy. You own {have.owned} of {have.total}.
        </p>
        {!soundOn && (
          <p role="status" className="mt-3 inline-flex items-center gap-2 rounded-control border-(length:--bw) border-line bg-surface-2 px-4 py-2 font-bold">
            <SpeakerSlash size={20} weight="bold" aria-hidden /> Sound effects are muted, so previews are silent. Turn them on in Settings.
          </p>
        )}
      </div>

      <section className="panel flex flex-col gap-3 p-5" aria-labelledby="free-sounds">
        <h2 id="free-sounds" className="font-display text-2xl">
          Free for everyone
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Chip selected={using === DEFAULT_PACK} onClick={() => setSoundPack(DEFAULT_PACK)}>
            Classic Noodle
          </Chip>
          <Button size="sm" variant="plain" icon={<SpeakerHigh weight="bold" />} onClick={() => previewPack(DEFAULT_PACK)}>
            Listen
          </Button>
        </div>
        <p className="text-sm text-soft">The sounds Noodle has always had. The packs you buy appear here too once you own them.</p>
      </section>

      <section className="panel flex flex-col gap-4 p-5" aria-labelledby="collection-title">
        <h2 id="collection-title" className="font-display text-2xl">
          Your collection
        </h2>
        {collected.length ? (
          <>
            <p className="text-soft">Sound packs you own, sorted by rarity. {collectedCount} of {all.length}.</p>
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
          <p className="text-soft">Nothing yet. Sound packs you buy appear here.</p>
        )}
      </section>

      <section className="flex flex-col gap-4" aria-label="All sound packs">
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
