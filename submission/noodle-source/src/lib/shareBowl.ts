import { levelFromXp, liveStreak, type Profile } from './progress'

/** Render the bowl SVG plus a caption into a 1080x1350 PNG for sharing. */
export async function bowlImage(svg: SVGSVGElement, profile: Profile, toppingCount: number): Promise<Blob> {
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.setAttribute('width', '840')
  clone.setAttribute('height', '735')
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const xml = new XMLSerializer().serializeToString(clone)
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`
  await img.decode()
  await document.fonts.ready

  const canvas = document.createElement('canvas')
  canvas.width = 1080
  canvas.height = 1350
  const ctx = canvas.getContext('2d')!

  ctx.fillStyle = '#171A38'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  const glow = ctx.createRadialGradient(900, 0, 50, 900, 0, 900)
  glow.addColorStop(0, 'rgba(255,170,80,0.28)')
  glow.addColorStop(1, 'rgba(255,170,80,0)')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.fillStyle = 'rgba(196,191,227,0.1)'
  for (let x = 20; x < canvas.width; x += 40) for (let y = 20; y < canvas.height; y += 40) ctx.fillRect(x, y, 3, 3)

  ctx.textAlign = 'center'
  ctx.fillStyle = '#0B0C22'
  ctx.font = '140px "Lilita One"'
  ctx.fillText('NOODLE', 546, 216)
  ctx.fillStyle = '#FFF4DE'
  ctx.fillText('NOODLE', 540, 210)

  ctx.drawImage(img, 120, 290, 840, 735)

  ctx.fillStyle = '#FFC94A'
  ctx.font = '64px "Lilita One"'
  ctx.fillText(`${profile.displayName}'s bowl`, 540, 1130)
  ctx.fillStyle = '#C4BFE3'
  ctx.font = '700 40px "Nunito Variable", sans-serif'
  const streak = liveStreak(profile)
  ctx.fillText(`Level ${levelFromXp(profile.xp)}, ${streak}-day streak, ${toppingCount} toppings`, 540, 1200)

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image.'))), 'image/png'))
}

export async function shareOrDownload(blob: Blob, filename: string) {
  const file = new File([blob], filename, { type: 'image/png' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: 'My Noodle bowl' })
      return 'shared'
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'cancelled'
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  return 'downloaded'
}
