// Synthesized sound effects and cram-mode music. No audio files, nothing to license or download.
import { useApp } from '../store/app'
import { useSettings } from '../store/settings'
import { duckPlayer } from './player'
import { PACKS, resolvePack, type SfxName } from './soundPacks'

let ctx: AudioContext | null = null

function audio(): AudioContext | null {
  if (!useSettings.getState().soundOn) return null
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

/** The pack in use. A pack that is not owned (a reset account, say) falls back to the classic sounds. */
function activePack(): string {
  return resolvePack(useSettings.getState().soundPack, useApp.getState().profile?.ownedCosmetics ?? [])
}

function play(name: SfxName, pack = activePack(), n?: number) {
  const ac = audio()
  if (ac) PACKS[pack][name](ac, ac.currentTime, n)
}

export const sfx = {
  tap: () => play('tap'),
  correct: () => play('correct'),
  wrong: () => play('wrong'),
  flip: () => play('flip'),
  slurp: () => play('slurp'),
  combo: (n: number) => play('combo', undefined, n),
  levelUp: () => play('levelUp'),
  streak: () => play('streak'),
  countdown: () => play('countdown'),
}

let preview: number[] = []

/** Plays a short tune with one pack, owned or not, so it can be heard before it is bought. */
export function previewPack(pack: string) {
  if (!PACKS[pack]) return
  preview.forEach(window.clearTimeout)
  const steps: [SfxName, number][] = [['tap', 0], ['correct', 350], ['wrong', 900], ['levelUp', 1450]]
  preview = steps.map(([name, at]) => window.setTimeout(() => play(name, pack), at))
}

/** Starts a fast 150 BPM loop for Instant Ramen mode. Returns a stop function. */
export function startCramMusic(): () => void {
  const ac = audio()
  if (!ac) return () => {}
  const master = ac.createGain()
  master.gain.value = 0.5
  master.connect(ac.destination)
  // The study piano steps aside while this plays.
  duckPlayer(true)

  const step = 60 / 150 / 4 // sixteenth note
  const bass = [110, 110, 131, 110, 147, 110, 131, 165]
  const lead = [440, 523, 587, 659, 784, 659, 587, 523]
  let next = ac.currentTime + 0.05
  let index = 0

  const voice = (freq: number, at: number, dur: number, type: OscillatorType, vol: number, slide?: number) => {
    const osc = ac.createOscillator()
    const gain = ac.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freq, at)
    if (slide) osc.frequency.exponentialRampToValueAtTime(slide, at + dur)
    gain.gain.setValueAtTime(vol, at)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur)
    osc.connect(gain).connect(master)
    osc.start(at)
    osc.stop(at + dur + 0.02)
  }

  const schedule = () => {
    while (next < ac.currentTime + 0.2) {
      const beat = index % 16
      if (beat % 4 === 0) voice(150, next, 0.18, 'sine', 0.5, 45) // kick
      if (beat % 4 === 2) voice(6000, next, 0.04, 'square', 0.03) // hat
      if (beat % 2 === 0) voice(bass[(index / 2) % 8 | 0], next, step * 1.8, 'sawtooth', 0.08)
      if (beat === 3 || beat === 7 || beat === 11 || beat === 14) voice(lead[(index / 4) % 8 | 0], next, step * 1.5, 'triangle', 0.07)
      next += step
      index++
    }
  }

  schedule()
  const timer = window.setInterval(schedule, 50)
  return () => {
    window.clearInterval(timer)
    duckPlayer(false)
    master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.1)
    window.setTimeout(() => master.disconnect(), 500)
  }
}
