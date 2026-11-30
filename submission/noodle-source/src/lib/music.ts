// Soft generative piano for studying, in the slow, dreamy spirit of game-soundtrack piano: a muted
// piano, flowing broken chords, a small motif that comes back and answers itself, and a big
// room of reverb. Every note is synthesized here from code, so the music is original: nothing
// to license, nothing to download, and it never plays the same way twice.

interface Chord {
  /** Semitones above the key's tonic. */
  root: number
  /** Semitones above the chord's own root. */
  shape: number[]
}

const CHORD = {
  one: { root: 0, shape: [0, 4, 7, 11] },
  oneAdd9: { root: 0, shape: [0, 4, 7, 14] },
  two: { root: 2, shape: [0, 3, 7, 10] },
  three: { root: 4, shape: [0, 3, 7, 10] },
  four: { root: 5, shape: [0, 4, 7, 11] },
  five: { root: 7, shape: [0, 2, 7, 14] },
  six: { root: 9, shape: [0, 3, 7, 10] },
} satisfies Record<string, Chord>

// Four-bar loops. Gentle and a bit wistful, never in a hurry to resolve.
const PROGRESSIONS: Chord[][] = [
  [CHORD.one, CHORD.six, CHORD.four, CHORD.five],
  [CHORD.four, CHORD.oneAdd9, CHORD.six, CHORD.three],
  [CHORD.one, CHORD.three, CHORD.four, CHORD.six],
  [CHORD.six, CHORD.four, CHORD.oneAdd9, CHORD.five],
  [CHORD.four, CHORD.five, CHORD.three, CHORD.six],
]
/** MIDI note of each key's tonic: D flat, A flat, E flat, B flat, F. */
const KEYS = [49, 44, 51, 46, 53]
/** Major pentatonic: it sounds right over every chord above. */
const SCALE = [0, 2, 4, 7, 9]

export const BPM = 72
export const BAR_BEATS = 4

export interface NoteEvent {
  midi: number
  /** When in the bar it starts, in beats. */
  beat: number
  /** How long it is held, in beats. It may run past the end of the bar. */
  length: number
  /** 0 to 1. */
  velocity: number
  /** Bass, chord and melody are piano. Pad is a soft held tone underneath. */
  part: 'bass' | 'chord' | 'melody' | 'pad'
}

/** A little tune: each note says when it comes and how many scale steps it moves. */
export interface MotifNote {
  beat: number
  step: number
  length: number
}

/** What carries from one bar to the next. */
export interface Phrase {
  /** The last melody note, so the tune carries on from there. */
  melody?: number
  motif?: MotifNote[]
}

/** Moves a note by whole octaves until it sits inside [low, high]. */
function fold(midi: number, low: number, high: number): number {
  let n = midi
  while (n > high) n -= 12
  while (n < low) n += 12
  return n
}

const scaleFor = (tonic: number) => {
  const notes: number[] = []
  for (let octave = 60; octave <= 84; octave += 12) for (const p of SCALE) notes.push(fold(tonic + p, octave, octave + 11))
  return notes.sort((a, b) => a - b)
}

/** A fresh two or three note motif. */
function makeMotif(rng: () => number): MotifNote[] {
  const beats = [0, 1, 1.5, 2, 3].filter(() => rng() < 0.55)
  const chosen = beats.length >= 2 ? beats.slice(0, 3) : [0, 2]
  return chosen.map((beat) => ({ beat, step: Math.round((rng() - 0.5) * 3), length: 1.5 + rng() * 1.5 }))
}

/**
 * One bar of music: a long bass note, flowing broken chords (or a held, rolled chord), a soft pad
 * under every second bar, and a melody built from a motif that returns and answers itself.
 */
export function composeBar(chord: Chord, tonic: number, rng: () => number, phrase: Phrase = {}, barIndex = 0): { notes: NoteEvent[]; phrase: Phrase } {
  const notes: NoteEvent[] = []
  const root = tonic + chord.root
  notes.push({ midi: fold(root, 36, 47), beat: 0, length: 3.8, velocity: 0.42, part: 'bass' })

  // A pad underneath: the root and fifth held across two bars, barely there.
  if (barIndex % 2 === 0) {
    notes.push({ midi: fold(root, 43, 55), beat: 0, length: 7.6, velocity: 0.16, part: 'pad' })
    notes.push({ midi: fold(root + 7, 50, 62), beat: 0, length: 7.6, velocity: 0.12, part: 'pad' })
  }

  const tones = chord.shape.map((i) => fold(root + i, 55, 70)).sort((a, b) => a - b)
  if (rng() < 0.8) {
    // Broken chord flowing in eighths, the way a left hand rocks across the keys.
    const patterns = [
      [0, 1, 2, 1, 3, 2, 1, 2],
      [0, 2, 1, 3, 2, 1, 2, 1],
      [0, 1, 2, 3, 2, 1, 2, 3],
    ]
    const order = patterns[Math.floor(rng() * patterns.length)]
    order.forEach((t, i) => notes.push({ midi: tones[t % tones.length], beat: i * 0.5, length: 1.6, velocity: 0.17 + rng() * 0.07, part: 'chord' }))
  } else {
    tones.forEach((midi, i) => notes.push({ midi, beat: i * 0.16, length: 3.4, velocity: 0.24 + rng() * 0.06, part: 'chord' }))
  }

  // Melody.
  const scale = scaleFor(tonic)
  const clamp = (i: number) => Math.min(scale.length - 1, Math.max(0, i))
  const start = phrase.melody !== undefined ? Math.max(0, scale.findIndex((m) => m >= phrase.melody!)) : Math.floor(scale.length / 2)
  let motif = phrase.motif
  let at = start
  const phrasePlace = barIndex % 4
  if (phrasePlace === 0 || phrasePlace === 2) {
    // The first bar states the motif. The third answers it, a step higher or lower.
    if (phrasePlace === 0 || !motif) motif = makeMotif(rng)
    if (phrasePlace === 2) at = clamp(start + (rng() < 0.5 ? 1 : -1))
    for (const m of motif) {
      at = clamp(at + m.step)
      notes.push({ midi: scale[at], beat: m.beat, length: m.length, velocity: 0.3 + rng() * 0.1, part: 'melody' })
    }
  } else if (rng() < 0.45) {
    // The bars between are mostly rest, with one long note.
    at = clamp(start + (rng() < 0.5 ? 1 : -1))
    notes.push({ midi: scale[at], beat: rng() < 0.5 ? 0 : 1.5, length: 2.5, velocity: 0.28 + rng() * 0.08, part: 'melody' })
  }
  return { notes, phrase: { melody: scale[at], motif } }
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

/** Builds a big, dark room: noise that fades away over several seconds. */
function roomImpulse(ac: AudioContext, seconds = 5): AudioBuffer {
  const length = Math.floor(ac.sampleRate * seconds)
  const buffer = ac.createBuffer(2, length, ac.sampleRate)
  for (let c = 0; c < 2; c++) {
    const data = buffer.getChannelData(c)
    for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 2.2
  }
  return buffer
}

const PARTIALS = [1, 0.32, 0.12, 0.05]

/** A muted, felt-like piano note: few harmonics, a soft edge, and a long tail. */
function pianoNote(ac: AudioContext, out: AudioNode, midi: number, at: number, hold: number, velocity: number) {
  const f = hz(midi)
  const env = ac.createGain()
  const tone = ac.createBiquadFilter()
  tone.type = 'lowpass'
  tone.frequency.value = Math.min(4200, 800 + f * 2.5)
  env.connect(tone).connect(out)
  // Pedal down: the note rings on after the key is let go.
  env.gain.setValueAtTime(1, at)
  env.gain.setTargetAtTime(0, at + hold, 0.5)
  const ring = 4.2 - midi * 0.022
  const end = at + hold + 3
  PARTIALS.forEach((amp, i) => {
    const n = i + 1
    const osc = ac.createOscillator()
    const g = ac.createGain()
    osc.type = 'sine'
    osc.frequency.value = f * n * Math.sqrt(1 + 0.00015 * n * n)
    osc.detune.value = (Math.random() - 0.5) * 8
    g.gain.setValueAtTime(0.0001, at)
    g.gain.linearRampToValueAtTime(amp * velocity * 0.7, at + 0.014)
    g.gain.setTargetAtTime(0, at + 0.014, Math.max(0.15, ring / (n ** 0.6 * 3)))
    osc.connect(g).connect(env)
    osc.start(at)
    osc.stop(end)
  })
}

/** A slow, airy tone that swells in and fades out. */
function padNote(ac: AudioContext, out: AudioNode, midi: number, at: number, hold: number, velocity: number) {
  const g = ac.createGain()
  g.gain.setValueAtTime(0.0001, at)
  g.gain.linearRampToValueAtTime(velocity * 0.5, at + 2.2)
  g.gain.setValueAtTime(velocity * 0.5, at + Math.max(2.2, hold - 2.5))
  g.gain.linearRampToValueAtTime(0.0001, at + hold)
  g.connect(out)
  for (const detune of [-5, 5]) {
    const osc = ac.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = hz(midi)
    osc.detune.value = detune
    osc.connect(g)
    osc.start(at)
    osc.stop(at + hold + 0.1)
  }
}

const LEVEL = 0.22

interface Engine {
  master: GainNode
  ac: AudioContext
}
let engine: Engine | null = null
let volume = 1
let ducked = false

const target = () => (ducked ? 0.0001 : LEVEL * volume)

/** 0 to 1, from the player's volume slider. */
export function setMusicVolume(v: number) {
  volume = Math.min(1, Math.max(0, v))
  if (engine) engine.master.gain.setTargetAtTime(Math.max(0.0001, target()), engine.ac.currentTime, 0.1)
}

/** Quietly lowers the piano, for example while a louder game soundtrack plays. */
export function duckMusic(on: boolean) {
  ducked = on
  if (engine) engine.master.gain.setTargetAtTime(target(), engine.ac.currentTime, 0.4)
}

/** Starts the piano. Returns a function that fades it out and stops it. */
export function startMusic(rng: () => number = Math.random): () => void {
  let ac: AudioContext
  try {
    ac = new AudioContext()
  } catch {
    return () => {}
  }
  const master = ac.createGain()
  master.gain.setValueAtTime(0.0001, ac.currentTime)
  master.gain.setTargetAtTime(Math.max(0.0001, target()), ac.currentTime, 1.4)
  master.connect(ac.destination)

  const dry = ac.createGain()
  dry.gain.value = 0.75
  const wet = ac.createGain()
  wet.gain.value = 0.55
  const room = ac.createConvolver()
  room.buffer = roomImpulse(ac)
  // Keep the room dark so the tail stays soft and does not hiss.
  const dark = ac.createBiquadFilter()
  dark.type = 'lowpass'
  dark.frequency.value = 3200
  dry.connect(master)
  room.connect(dark).connect(wet).connect(master)
  const bus = ac.createGain()
  bus.connect(dry)
  bus.connect(room)

  const state: Engine = { master, ac }
  engine = state

  // Browsers keep audio silent until the person has tapped something on the page.
  const wake = () => void ac.resume()
  const wakeEvents = ['pointerdown', 'keydown'] as const
  if (ac.state === 'suspended') {
    void ac.resume().catch(() => {})
    wakeEvents.forEach((e) => window.addEventListener(e, wake, { once: true }))
  }

  const beat = 60 / BPM
  let barStart = ac.currentTime + 0.4
  let bar = 0
  let progression = Math.floor(rng() * PROGRESSIONS.length)
  let key = Math.floor(rng() * KEYS.length)
  let phrase: Phrase = {}

  const schedule = () => {
    // Browsers slow a background tab's timers to once a second, then once a minute. Planning well
    // ahead while hidden keeps the music going when you switch to another tab or window.
    const ahead = typeof document !== 'undefined' && document.hidden ? 75 : 2
    while (barStart < ac.currentTime + ahead) {
      const chord = PROGRESSIONS[progression][bar % 4]
      const composed = composeBar(chord, KEYS[key], rng, phrase, bar)
      phrase = composed.phrase
      for (const n of composed.notes) {
        const when = barStart + n.beat * beat + (n.part === 'bass' || n.part === 'pad' ? 0 : rng() * 0.025)
        if (n.part === 'pad') padNote(ac, bus, n.midi, when, n.length * beat, n.velocity)
        else pianoNote(ac, bus, n.midi, when, n.length * beat, n.velocity)
      }
      barStart += BAR_BEATS * beat
      bar++
      // Every two rounds, move to another progression and key so it keeps changing.
      if (bar % 8 === 0) {
        progression = (progression + 1 + Math.floor(rng() * (PROGRESSIONS.length - 1))) % PROGRESSIONS.length
        key = (key + 1 + Math.floor(rng() * (KEYS.length - 1))) % KEYS.length
      }
    }
  }
  schedule()
  const timer = window.setInterval(schedule, 250)

  return () => {
    window.clearInterval(timer)
    wakeEvents.forEach((e) => window.removeEventListener(e, wake))
    if (engine === state) engine = null
    master.gain.cancelScheduledValues(ac.currentTime)
    master.gain.setTargetAtTime(0.0001, ac.currentTime, 0.25)
    // Closing the context also cancels every note that was planned ahead.
    window.setTimeout(() => void ac.close().catch(() => {}), 1500)
  }
}
