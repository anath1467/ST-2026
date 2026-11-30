// The two building blocks every sound is made from.

/** One note: a short oscillator with a quick attack and an exponential fade, optionally gliding to another pitch. */
export function tone(ac: AudioContext, freq: number, at: number, duration: number, type: OscillatorType = 'sine', volume = 0.14, slideTo?: number) {
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, at + duration)
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  osc.connect(gain).connect(ac.destination)
  osc.start(at)
  osc.stop(at + duration + 0.02)
}

/** A very short burst of noise, for the knock of wood or the slap of a drum skin. */
export function click(ac: AudioContext, at: number, volume = 0.08, duration = 0.025) {
  const length = Math.max(1, Math.floor(ac.sampleRate * duration))
  const buffer = ac.createBuffer(1, length, ac.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length)
  const src = ac.createBufferSource()
  const gain = ac.createGain()
  src.buffer = buffer
  gain.gain.setValueAtTime(volume, at)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  src.connect(gain).connect(ac.destination)
  src.start(at)
}
