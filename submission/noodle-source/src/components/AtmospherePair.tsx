import { atmosphereFor } from '../lib/atmospheres'
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'
import { Button } from './Button'

export function AtmospherePair({ id }: { id: string }) {
  const pair = atmosphereFor(id)
  const owned = useApp((s) => s.profile?.ownedCosmetics ?? [])
  const settings = useSettings()
  if (!pair) return null
  const wallpaper = `wp-${pair.id}`, skin = `theme-${pair.id}`
  const previewing = settings.preview === wallpaper && settings.skinPreview === skin
  const haveBoth = owned.includes(wallpaper) && owned.includes(skin)
  return <>
    <Button size="sm" variant="plain" aria-pressed={previewing} onClick={() => { settings.setPreview(previewing ? null : wallpaper); settings.setSkinPreview(previewing ? null : skin) }}>{previewing ? 'Stop pair preview' : 'Preview matching pair'}</Button>
    {haveBoth && <Button size="sm" onClick={() => { settings.setWallpaper(wallpaper); settings.setSkin(skin); settings.setPreview(null); settings.setSkinPreview(null) }}>Use matching pair</Button>}
  </>
}
