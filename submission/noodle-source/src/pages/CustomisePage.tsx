import { Coins, FlowerLotus, ForkKnife, Palette, SpeakerHigh, TShirt } from '@phosphor-icons/react'
import type { ReactNode } from 'react'
import { Avatar } from '../components/Avatar'
import { Bowl } from '../components/Bowl'
import { ButtonLink } from '../components/Button'
import { WallpaperThumb } from '../components/shopBits'
import { WALLPAPERS } from '../components/Wallpaper'
import { collection, lookOf, ownedOutfit, resolveSkin } from '../lib/cosmetics'
import { COSMETIC_BY_ID } from '../lib/cosmeticData'
import { availableXp, ingredients, localDate } from '../lib/progress'
import { resolvePack } from '../lib/soundPacks'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'

function Card({ id, title, text, preview, to, button, icon }: { id: string; title: string; text: string; preview: ReactNode; to: string; button: string; icon: ReactNode }) {
  return (
    <section className="panel flex flex-wrap items-center gap-5 p-5" aria-labelledby={id}>
      <div className="grid w-28 shrink-0 place-items-center">{preview}</div>
      <div className="min-w-52 flex-1">
        <h2 id={id} className="font-display text-3xl">
          {title}
        </h2>
        <p className="mt-1 text-soft">{text}</p>
      </div>
      <ButtonLink to={to} variant="sky" icon={icon}>
        {button}
      </ButtonLink>
    </section>
  )
}

/** One place to change how things look and sound: the avatar, the wallpaper, the sounds and the bowl. Each opens its own page. */
export function CustomisePage() {
  const profile = useApp((s) => s.profile)!
  const activity = useApp((s) => s.activity)
  const { avatar, wallpaper, soundPack, skin } = useSettings()
  const have = collection(profile)
  const usingPack = resolvePack(soundPack, profile.ownedCosmetics ?? [])
  const usingSkin = resolveSkin(skin, profile.ownedCosmetics ?? [])
  const toppings = ingredients(profile)
  const unlocked = toppings.filter((i) => i.unlocked)
  const today = activity[localDate()] ?? 0
  const current = WALLPAPERS.find((w) => w.id === wallpaper)?.label ?? COSMETIC_BY_ID[wallpaper]?.name ?? 'Plain'

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-4xl md:text-5xl">Customise</h1>
          <p className="mt-2 text-lg text-soft">Spend your XP on how everything looks.</p>
        </div>
        <p className="inline-flex items-center gap-1.5 rounded-full border-(length:--bw) border-line bg-surface px-3 py-1 font-extrabold" title="Your XP minus what you have already spent. Your level does not go down.">
          <Coins size={20} weight="fill" className="text-lantern" aria-hidden />
          <span className="tabular">{availableXp(profile)}</span> XP to spend
        </p>
      </div>

      <Card
        id="wardrobe-card"
        title="Wardrobe"
        text={`Hats, glasses, scarves, backdrops, frames, auras and colourways for your avatar. You own ${have.avatar.owned} of ${have.avatar.total}.`}
        preview={<Avatar look={lookOf(avatar, ownedOutfit(profile))} size={96} />}
        to="/app/wardrobe"
        button="Open the wardrobe"
        icon={<TShirt weight="fill" />}
      />

      <Card
        id="wallpapers-card"
        title="Wallpapers"
        text={`${have.wallpapers.total} animated backgrounds for the whole app, on top of the free Japanese ones. You own ${have.wallpapers.owned} of ${have.wallpapers.total}. Now showing: ${current}.`}
        preview={COSMETIC_BY_ID[wallpaper]?.slot === 'wallpaper' ? <WallpaperThumb id={wallpaper} className="h-16 w-28" /> : <FlowerLotus size={64} weight="duotone" className="text-sakura" aria-hidden />}
        to="/app/wallpapers"
        button="Open wallpapers"
        icon={<FlowerLotus weight="fill" />}
      />

      <Card
        id="themes-card"
        title="Themes"
        text={`${have.themes.total} themes that restyle the buttons, panels, top bar and colours across the whole app. You own ${have.themes.owned} of ${have.themes.total}. Now using: ${COSMETIC_BY_ID[usingSkin]?.name ?? 'Classic Noodle'}.`}
        preview={<Palette size={64} weight="duotone" className="text-lantern" aria-hidden />}
        to="/app/themes"
        button="Open themes"
        icon={<Palette weight="fill" />}
      />

      <Card
        id="sounds-card"
        title="Sounds"
        text={`${have.sounds.total} sound packs for taps, answers, streaks and level-ups, on top of the classic ones. You own ${have.sounds.owned} of ${have.sounds.total}. Now using: ${COSMETIC_BY_ID[usingPack]?.name ?? 'Classic Noodle'}.`}
        preview={<SpeakerHigh size={64} weight="duotone" className="text-sky" aria-hidden />}
        to="/app/sounds"
        button="Open sounds"
        icon={<SpeakerHigh weight="fill" />}
      />

      <Card
        id="bowl-card"
        title="My bowl"
        text={`Add toppings to your ramen bowl, check your level and streak, and share a picture of it. You have ${unlocked.length} of ${toppings.length} toppings.`}
        preview={<Bowl level={today / profile.dailyGoal} toppings={unlocked.map((i) => i.id)} size={104} steaming={today >= profile.dailyGoal} />}
        to="/app/bowl"
        button="Open my bowl"
        icon={<ForkKnife weight="fill" />}
      />
    </div>
  )
}
