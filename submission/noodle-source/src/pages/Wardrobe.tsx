import { ArrowLeft, Check, CheckCircle, Coins, DiceFive, Lock } from '@phosphor-icons/react'
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Avatar, AvatarPicker } from '../components/Avatar'
import { Button } from '../components/Button'
import { Chip } from '../components/Chip'
import { RARITY } from '../components/shopBits'
import { toast } from '../components/Toaster'
import { collection, itemsIn, missingRequirements, ownedOutfit, owns, ownedItems, randomOutfit } from '../lib/cosmetics'
import { SLOTS, type CosmeticDef, type Look, type Outfit, type Slot } from '../lib/cosmeticData'
import { availableXp } from '../lib/progress'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'

/** The outfit with one slot emptied. */
function without(outfit: Outfit, slot: Slot): Outfit {
  const next = { ...outfit }
  delete next[slot]
  return next
}

export function Wardrobe() {
  const profile = useApp((s) => s.profile)!
  const buyCosmetic = useApp((s) => s.buyCosmetic)
  const setOutfit = useApp((s) => s.setOutfit)
  const { avatar: base, setAvatar } = useSettings()
  const [params] = useSearchParams()
  // ?tab=aura opens straight on that tab.
  const [tab, setTab] = useState<Slot>(() => SLOTS.find((t) => t.id === params.get('tab'))?.id ?? 'hat')
  const [tryOn, setTryOn] = useState<Outfit>({})
  const [busy, setBusy] = useState<string | null>(null)

  const worn = useMemo(() => ownedOutfit(profile), [profile])
  const look: Look = { base, ...worn, ...tryOn }
  const spendable = availableXp(profile)
  const have = collection(profile).avatar

  async function buy(def: CosmeticDef) {
    setBusy(def.id)
    try {
      await buyCosmetic(def.id)
      toast(`${def.name} is yours.`, 'good')
      // Put it on straight away, which is what most people want.
      await setOutfit({ ...ownedOutfit({ ownedCosmetics: [...profile.ownedCosmetics, def.id], outfit: profile.outfit }), [def.slot]: def.id })
      setTryOn((t) => without(t, def.slot as Slot))
    } catch (err) {
      toast((err as Error).message || 'Could not buy that.', 'bad')
    } finally {
      setBusy(null)
    }
  }

  async function wear(slot: Slot, id: string | null) {
    setBusy(id ?? slot)
    try {
      const next: Outfit = { ...worn }
      if (id) next[slot] = id
      else delete next[slot]
      await setOutfit(next)
      setTryOn((t) => without(t, slot))
    } catch (err) {
      toast((err as Error).message || 'Could not change that.', 'bad')
    } finally {
      setBusy(null)
    }
  }

  /** Wears a random owned item in every slot that has one. */
  async function shuffle() {
    if (!Object.keys(randomOutfit(profile)).length) {
      toast('You do not own any items yet. Buy one first.', 'bad')
      return
    }
    setBusy('shuffle')
    try {
      await setOutfit(randomOutfit(profile))
      setTryOn({})
    } catch (err) {
      toast((err as Error).message || 'Could not change that.', 'bad')
    } finally {
      setBusy(null)
    }
  }

  function tryItem(def: CosmeticDef) {
    const slot = def.slot as Slot
    setTryOn((t) => (t[slot] === def.id ? without(t, slot) : { ...t, [slot]: def.id }))
  }

  // The browser lists everything in a category, owned or not. Owned items carry a green tick.
  const items = itemsIn(tab)
  const owned = items.filter((i) => owns(profile, i.id)).length
  // What you own, sorted into the same categories.
  const collected = SLOTS.map((s) => ({ ...s, items: ownedItems(profile, s.id) })).filter((s) => s.items.length)
  const collectedCount = collected.reduce((n, s) => n + s.items.length, 0)
  const tryingAny = Object.keys(tryOn).length > 0

  const renderItem = (def: CosmeticDef) => {
    const slot = def.slot as Slot
    const isOwned = owns(profile, def.id)
    const missing = missingRequirements(profile, def)
    const short = def.price - spendable
    const equipped = worn[slot] === def.id
    const trying = tryOn[slot] === def.id
    const r = RARITY[def.rarity]
    return (
      <li key={def.id} className={`flex flex-col gap-2 rounded-control border-(length:--bw) border-line p-2.5 ${equipped ? 'bg-good-soft' : 'bg-surface'} ${trying ? 'ring-3 ring-sky' : ''}`}>
        <button type="button" onClick={() => tryItem(def)} aria-pressed={trying} aria-label={`${trying ? 'Stop trying' : 'Try on'} ${def.name}`} className="flex flex-col items-center gap-1.5 rounded-small p-1 text-left hover:bg-surface-2">
          <Avatar look={{ base, [slot]: def.id }} size={84} />
          <span className="flex w-full items-start gap-1 font-extrabold leading-tight">
            {isOwned && <CheckCircle size={18} weight="fill" className="mt-px shrink-0 text-good" aria-label="Owned" />}
            {def.name}
          </span>
          <span className={`w-full text-xs font-extrabold ${r.text}`}>{r.label}</span>
        </button>

        {isOwned ? (
          <Button size="sm" variant={equipped ? 'plain' : 'primary'} disabled={busy !== null} onClick={() => wear(slot, equipped ? null : def.id)}>
            {equipped ? 'Take off' : 'Wear it'}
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
        {isOwned && equipped && (
          <span className="flex items-center gap-1 text-xs font-bold text-soft">
            <Check size={14} weight="bold" aria-hidden /> Wearing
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
          <h1 className="font-display text-4xl md:text-5xl">Wardrobe</h1>
          <p className="inline-flex items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 py-1 font-extrabold" title="Your XP minus what you have already spent, on toppings too. Your level does not go down.">
            <Coins size={20} weight="fill" className="text-lantern" aria-hidden />
            <span className="tabular">{spendable}</span> XP to spend
          </p>
        </div>
        <p className="mt-2 max-w-2xl text-lg text-soft">
          Dress your avatar with XP. Click anything to try it on first. Rarer items cost far more and also ask for a level or an achievement. You own {have.owned} of {have.total}.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside className="flex flex-col gap-3 lg:sticky lg:top-20 lg:self-start">
          <div className="panel flex flex-col items-center gap-3 p-5">
            <Avatar look={look} size={200} />
            <p className="text-center text-sm font-bold text-soft">{tryingAny ? 'Trying things on. Nothing is kept until you buy or wear it.' : 'This is how others see you in Showdown.'}</p>
            {tryingAny && (
              <Button variant="plain" size="sm" onClick={() => setTryOn({})}>
                Put it all back
              </Button>
            )}
            <Button variant="sky" size="sm" disabled={busy !== null} icon={<DiceFive weight="fill" aria-hidden />} onClick={() => void shuffle()}>
              Randomise my outfit
            </Button>
            {Object.keys(worn).length > 0 && !tryingAny && (
              <Button
                variant="plain"
                size="sm"
                onClick={async () => {
                  try {
                    await setOutfit({})
                  } catch (err) {
                    toast((err as Error).message, 'bad')
                  }
                }}
              >
                Take everything off
              </Button>
            )}
          </div>
        </aside>

        <div className="flex flex-col gap-6">
        <section className="panel flex flex-col gap-3 p-5" aria-label="Avatar">
          <AvatarPicker value={base} onChange={setAvatar} />
          <p className="text-sm text-soft">All eight characters are free. Your outfit goes on whichever one you pick.</p>
        </section>

        <section className="panel flex flex-col gap-4 p-5" aria-labelledby="collection-title">
          <h2 id="collection-title" className="font-display text-2xl">
            Your collection
          </h2>
          {collected.length ? (
            <>
              <p className="text-soft">Everything you own, sorted by type and rarest first. {collectedCount} items.</p>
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
            <p className="text-soft">Nothing yet. Items you buy or win appear here.</p>
          )}
        </section>

        <section className="flex flex-col gap-4" aria-label="All items">
          <h2 className="font-display text-2xl">Everything</h2>
          <div className="flex flex-wrap gap-2" role="group" aria-label="What to browse">
            {SLOTS.map((t) => (
              <Chip key={t.id} selected={tab === t.id} onClick={() => setTab(t.id)}>
                {t.name}
              </Chip>
            ))}
          </div>
          <p className="text-soft">{owned} of {items.length} owned.</p>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">{items.map(renderItem)}</ul>
        </section>
        </div>
      </div>
    </div>
  )
}
