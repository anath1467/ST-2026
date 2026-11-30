// The sound packs. Each one is a full set of interaction sounds made from oscillators, so there are no audio
// files to download or license. The ids match the 'sound' items in cosmeticData.ts, and 'classic' is free.
import { click, tone } from './synth'

export const SFX_NAMES = ['tap', 'correct', 'wrong', 'flip', 'slurp', 'combo', 'levelUp', 'streak', 'countdown'] as const
export type SfxName = (typeof SFX_NAMES)[number]

/** Plays one sound at time `t`. `n` is the combo count, only used by combo. */
export type Voice = (ac: AudioContext, t: number, n?: number) => void
export type Pack = Record<SfxName, Voice>

export const DEFAULT_PACK = 'classic'

/** What the app sounded like before there were packs. */
const classic: Pack = {
  tap: (ac, t) => tone(ac, 660, t, 0.06, 'triangle', 0.06),
  correct: (ac, t) => {
    tone(ac, 784, t, 0.12, 'triangle')
    tone(ac, 1175, t + 0.08, 0.2, 'triangle')
  },
  wrong: (ac, t) => tone(ac, 220, t, 0.25, 'square', 0.06, 150),
  flip: (ac, t) => tone(ac, 420, t, 0.09, 'sine', 0.08, 700),
  slurp: (ac, t) => tone(ac, 300, t, 0.35, 'sawtooth', 0.04, 1200),
  combo: (ac, t, n = 1) => tone(ac, 520 + Math.min(n, 10) * 60, t, 0.1, 'triangle', 0.1),
  levelUp: (ac, t) => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(ac, f, t + i * 0.09, 0.28, 'triangle', 0.12)),
  streak: (ac, t) => {
    tone(ac, 392, t, 0.18, 'sawtooth', 0.05, 784)
    tone(ac, 988, t + 0.16, 0.3, 'triangle', 0.1)
  },
  countdown: (ac, t) => tone(ac, 880, t, 0.05, 'square', 0.04),
}

/** What makes one pack sound unlike another. */
interface Spec {
  /** Pitch of the tonic, in Hz. */
  root: number
  /** The main sound, and the one used for wrong answers and sweeps. */
  wave: OscillatorType
  low: OscillatorType
  /** Semitones above the root that the arpeggios walk through. At least five. */
  scale: number[]
  /** How long notes ring, against 1. */
  len: number
  /** Loudness against 1. Bright waves need less. */
  gain: number
  /** Each note's end pitch against its start. Under 1 falls, over 1 rises, 1 stays put. */
  glide?: number
  /** A knock of noise at the start of taps and wrong answers. */
  knock?: boolean
  /** A second voice, an octave down, to make the notes fuller. */
  layer?: OscillatorType
}

const SPEC: Record<string, Spec> = {
  'sfx-bubbles': { root: 523, wave: 'sine', low: 'sine', scale: [0, 4, 7, 12, 16], len: 0.8, gain: 1.1, glide: 1.6 },
  'sfx-woodblock': { root: 440, wave: 'triangle', low: 'triangle', scale: [0, 2, 4, 7, 9], len: 0.5, gain: 1.3, knock: true },
  'sfx-chiptune': { root: 523, wave: 'square', low: 'square', scale: [0, 4, 7, 12, 16], len: 0.7, gain: 0.5 },
  'sfx-chimes': { root: 784, wave: 'sine', low: 'sine', scale: [0, 2, 7, 9, 12], len: 2.2, gain: 0.8 },
  'sfx-marimba': { root: 392, wave: 'triangle', low: 'sine', scale: [0, 4, 7, 11, 14], len: 1.2, gain: 1.2, glide: 0.98 },
  'sfx-koto': { root: 330, wave: 'triangle', low: 'sine', scale: [0, 2, 3, 7, 8], len: 1.6, gain: 1.1, glide: 0.97 },
  'sfx-arcade': { root: 392, wave: 'square', low: 'sawtooth', scale: [0, 3, 7, 10, 15], len: 0.9, gain: 0.55, glide: 1.25 },
  'sfx-taiko': { root: 110, wave: 'sine', low: 'sine', scale: [0, 3, 7, 10, 12], len: 1.5, gain: 2.2, glide: 0.5, knock: true },
  'sfx-glass': { root: 880, wave: 'sine', low: 'sine', scale: [0, 4, 7, 12, 16], len: 2.5, gain: 0.6 },
  'sfx-synthwave': { root: 330, wave: 'sawtooth', low: 'sawtooth', scale: [0, 3, 7, 12, 15], len: 1.4, gain: 0.5, glide: 1.01, layer: 'square' },
  'sfx-laser': { root: 660, wave: 'sawtooth', low: 'square', scale: [0, 5, 7, 12, 17], len: 0.7, gain: 0.5, glide: 0.4 },
  'sfx-orchestra': { root: 262, wave: 'sawtooth', low: 'sawtooth', scale: [0, 4, 7, 12, 19], len: 1.8, gain: 0.45, layer: 'triangle' },
}

/** Turns a description of a sound into all nine sounds. */
function build(s: Spec): Pack {
  const hz = (semitones: number) => s.root * 2 ** (semitones / 12)
  const glide = s.glide ?? 1
  const note = (ac: AudioContext, semitones: number, at: number, dur: number, vol: number, type = s.wave) => {
    const f = hz(semitones)
    tone(ac, f, at, dur * s.len, type, vol * s.gain, glide === 1 ? undefined : f * glide)
    if (s.layer) tone(ac, f / 2, at, dur * s.len, s.layer, vol * s.gain * 0.7, glide === 1 ? undefined : (f / 2) * glide)
  }
  return {
    tap: (ac, t) => {
      if (s.knock) click(ac, t, 0.05)
      note(ac, 12, t, 0.06, 0.06)
    },
    correct: (ac, t) => {
      note(ac, s.scale[2] + 12, t, 0.12, 0.14)
      note(ac, s.scale[4] + 12, t + 0.08, 0.2, 0.14)
    },
    wrong: (ac, t) => {
      if (s.knock) click(ac, t, 0.07, 0.04)
      tone(ac, hz(-12), t, 0.25 * s.len, s.low, 0.06 * s.gain, hz(-17))
    },
    flip: (ac, t) => tone(ac, hz(5), t, 0.09 * s.len, s.wave, 0.08 * s.gain, hz(17)),
    slurp: (ac, t) => tone(ac, hz(-3), t, 0.35, s.low, 0.04 * s.gain, hz(21)),
    combo: (ac, t, n = 1) => note(ac, 3 + Math.min(n, 10) * 1.5, t, 0.1, 0.1),
    levelUp: (ac, t) => s.scale.slice(0, 5).forEach((st, i) => note(ac, st + 12, t + i * 0.09, 0.28, 0.12)),
    streak: (ac, t) => {
      tone(ac, hz(-5), t, 0.18, s.low, 0.05 * s.gain, hz(7))
      note(ac, s.scale[4] + 12, t + 0.16, 0.3, 0.1)
    },
    countdown: (ac, t) => tone(ac, hz(19), t, 0.05, s.low, 0.04 * s.gain),
  }
}

export const PACKS: Record<string, Pack> = {
  [DEFAULT_PACK]: classic,
  ...Object.fromEntries(Object.entries(SPEC).map(([id, spec]) => [id, build(spec)])),
}

/** The pack to use: the chosen one if it exists and is either free or owned, otherwise the classic sounds. */
export function resolvePack(chosen: string, owned: readonly string[]): string {
  if (chosen === DEFAULT_PACK) return DEFAULT_PACK
  return PACKS[chosen] && owned.includes(chosen) ? chosen : DEFAULT_PACK
}
