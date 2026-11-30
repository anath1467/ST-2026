import { Pause, Play, SkipForward } from '@phosphor-icons/react'
import { motion } from 'motion/react'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Button } from '../components/Button'
import { Meter } from '../components/Meter'
import { Noodly } from '../components/Noodly'
import { HOST_VOICES, neuralSupported, voices } from '../lib/voices'
import { useSettings } from '../store/settings'
import type { ModeProps } from './types'

const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

/** Pick two different English voices if the device has them. */
function pickVoices(): [SpeechSynthesisVoice | undefined, SpeechSynthesisVoice | undefined] {
  const voices = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'))
  const preferred = voices.filter((v) => /natural|neural|google|samantha|daniel|aria|jenny|guy/i.test(v.name))
  const pool = preferred.length >= 2 ? preferred : voices
  return [pool[0], pool.find((v) => v !== pool[0]) ?? pool[0]]
}

export default function Podcast({ content, earn, finish }: ModeProps<'podcast'>) {
  const { hosts, lines } = content
  const soundOn = useSettings((s) => s.soundOn)
  const voiceState = useSyncExternalStore(voices.subscribe, () => voices.state)
  const [engine, setEngine] = useState<'studio' | 'device'>(neuralSupported ? 'studio' : 'device')
  const [current, setCurrent] = useState(-1)
  const [playing, setPlaying] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const [heard, setHeard] = useState(false)
  const deviceVoices = useRef<ReturnType<typeof pickVoices>>([undefined, undefined])
  const lineRefs = useRef<(HTMLLIElement | null)[]>([])
  const playingRef = useRef(false)
  // Bumped on pause and skip so a line that finishes generating late does not start playing.
  const run = useRef(0)
  // Every line is spoken ahead of time. The audio is kept as a Blob and only turned into a URL when it plays,
  // so React's dev double-mount cannot revoke a URL that is still in the cache.
  const clips = useRef(new Map<number, Promise<Blob>>())
  const madeUrls = useRef<string[]>([])
  const audio = useRef<HTMLAudioElement | null>(null)
  const [ready, setReady] = useState<ReadonlySet<number>>(new Set())
  const [notice, setNotice] = useState<string | null>(null)

  const studio = engine === 'studio' && voiceState.status !== 'failed'
  const preparing = studio && ready.size < lines.length
  const canPlay = studio ? !preparing : canSpeak

  useEffect(() => {
    if (!canSpeak) return
    const load = () => (deviceVoices.current = pickVoices())
    load()
    window.speechSynthesis.addEventListener('voiceschanged', load)
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', load)
      window.speechSynthesis.cancel()
    }
  }, [])

  // Speak the whole episode as soon as it opens, so Play starts instantly and never stalls between lines.
  useEffect(() => {
    if (engine !== 'studio') return
    voices.load()
    lines.forEach((_, i) =>
      clip(i)?.then(
        () => setReady((prev) => (prev.has(i) ? prev : new Set(prev).add(i))),
        () => {
          setNotice('The studio voices hit a problem, so the hosts are using your device voices.')
          setEngine('device')
        },
      ),
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine])

  useEffect(() => {
    const made = madeUrls.current
    return () => {
      run.current++
      audio.current?.pause()
      made.forEach(URL.revokeObjectURL)
      made.length = 0
    }
  }, [])

  useEffect(() => {
    lineRefs.current[current]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [current])

  function clip(i: number) {
    if (i >= lines.length) return
    if (!clips.current.has(i)) {
      const p = voices.speak(lines[i].text, HOST_VOICES[lines[i].speaker])
      p.catch(() => clips.current.delete(i))
      clips.current.set(i, p)
    }
    return clips.current.get(i)!
  }

  function done() {
    playingRef.current = false
    setPlaying(false)
    setWaiting(false)
    setCurrent(-1)
    audio.current = null
    if (!heard) {
      setHeard(true)
      earn(10)
    }
  }

  async function playStudio(i: number) {
    if (i >= lines.length) return done()
    const token = ++run.current
    setCurrent(i)
    setWaiting(true)
    let blob: Blob
    try {
      blob = (await clip(i))!
    } catch {
      setNotice('The studio voices hit a problem, so the hosts are using your device voices.')
      setEngine('device')
      playingRef.current = false
      setPlaying(false)
      setWaiting(false)
      return
    }
    if (token !== run.current || !playingRef.current) return
    setWaiting(false)
    const url = URL.createObjectURL(blob)
    madeUrls.current.push(url)
    const a = new Audio(url)
    audio.current = a
    a.onended = () => token === run.current && playingRef.current && playStudio(i + 1)
    a.play().catch(() => {
      // Do not sit silent: say what happened and let them press Play again.
      if (token !== run.current) return
      playingRef.current = false
      setPlaying(false)
      setNotice('Your browser would not play the sound. Press Play to try again, and check the tab is not muted.')
    })
  }

  function speakDevice(i: number) {
    if (i >= lines.length) return done()
    setCurrent(i)
    const line = lines[i]
    const u = new SpeechSynthesisUtterance(line.text)
    const voice = deviceVoices.current[line.speaker]
    if (voice) u.voice = voice
    // Two personalities even when the device only has one voice.
    u.pitch = line.speaker === 0 ? 1.25 : 0.9
    u.rate = line.speaker === 0 ? 1.08 : 1.0
    u.onend = () => playingRef.current && speakDevice(i + 1)
    window.speechSynthesis.speak(u)
  }

  function stop() {
    playingRef.current = false
    run.current++
    audio.current?.pause()
    if (canSpeak) window.speechSynthesis.cancel()
    setPlaying(false)
    setWaiting(false)
  }

  function toggle() {
    if (!canPlay) return
    if (playing) return stop()
    setNotice(null)
    playingRef.current = true
    setPlaying(true)
    const from = current >= 0 ? current : 0
    if (studio) {
      // Resume the paused clip where it stopped rather than restarting the line.
      if (audio.current && !audio.current.ended && current >= 0) {
        const token = ++run.current
        audio.current.onended = () => token === run.current && playingRef.current && playStudio(current + 1)
        audio.current.play().catch(() => {})
      } else playStudio(from)
    } else {
      window.speechSynthesis.cancel()
      speakDevice(from)
    }
  }

  function skip() {
    if (!playing) return
    if (studio) {
      audio.current?.pause()
      audio.current = null
      playStudio(current + 1)
    } else window.speechSynthesis.cancel() // triggers onend, which moves to the next line
  }

  function switchEngine(next: 'studio' | 'device') {
    stop()
    audio.current = null
    setNotice(null)
    setEngine(next)
  }

  const talking = playing && !waiting

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <section className="panel flex flex-col gap-5 bg-sakura p-6 text-on-accent md:flex-row md:items-center">
        <div className="flex items-end gap-2">
          <Noodly mood={talking && lines[current]?.speaker === 0 ? 'happy' : waiting ? 'think' : 'idle'} size={56} />
          <Noodly mood={talking && lines[current]?.speaker === 1 ? 'cheer' : waiting ? 'think' : 'idle'} size={64} />
        </div>
        <div className="flex-1">
          <h2 className="font-display text-3xl leading-tight">Noodle Radio</h2>
          <p className="font-semibold">
            {hosts[0].name} asks, {hosts[1].name} explains. About 60 seconds.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="plain" size="lg" onClick={toggle} disabled={!canPlay} icon={playing ? <Pause weight="fill" /> : <Play weight="fill" />}>
            {preparing ? 'Getting ready...' : playing ? 'Pause' : current >= 0 ? 'Resume' : 'Play'}
          </Button>
          {playing && (
            <Button variant="plain" size="lg" onClick={skip} aria-label="Skip line" icon={<SkipForward weight="fill" />} />
          )}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        {neuralSupported && (
          <div role="radiogroup" aria-label="Voices" className="inline-flex rounded-full border-(length:--bw) border-line bg-surface p-1">
            {(
              [
                ['studio', 'Studio voices'],
                ['device', 'Device voices'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={engine === id}
                onClick={() => switchEngine(id)}
                className={`rounded-full px-3 py-1 text-sm font-extrabold transition-colors ${engine === id ? 'bg-broth text-on-accent' : 'text-soft hover:text-text'}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {studio && voiceState.status === 'loading' && (
          <div className="flex min-w-48 flex-1 items-center gap-3 text-sm text-soft" role="status">
            <div className="flex-1">
              <Meter value={voiceState.progress} tone="good" label="Studio voices downloading" />
            </div>
            <span className="shrink-0 tabular">Tuning in {Math.round(voiceState.progress * 100)}%</span>
          </div>
        )}
        {preparing && voiceState.status !== 'loading' && (
          <div className="flex min-w-48 flex-1 items-center gap-3 text-sm text-soft" role="status">
            <div className="flex-1">
              <Meter value={ready.size / lines.length} tone="good" label="Lines recorded" />
            </div>
            <span className="shrink-0 tabular">
              Recording {ready.size} of {lines.length} lines
            </span>
          </div>
        )}
      </div>
      {notice && (
        <p role="alert" className="text-soft">
          {notice}
        </p>
      )}
      {engine === 'studio' && voiceState.status === 'failed' && <p className="text-soft">Studio voices could not load here, so the hosts are using your device voices.</p>}
      {studio && voiceState.status === 'loading' && <p className="text-sm text-soft">The first listen downloads the studio voices once (about 90 MB). After that they load straight away.</p>}
      {!canPlay && <p className="text-soft">This browser cannot read aloud, so here is the transcript.</p>}
      {canPlay && !soundOn && <p className="text-soft">Sound effects are muted, but the hosts will still talk. Check your device volume.</p>}

      <ol className="flex flex-col gap-3" aria-label="Transcript">
        {lines.map((line, i) => {
          const active = i === current
          return (
            <motion.li
              key={i}
              ref={(el) => {
                lineRefs.current[i] = el
              }}
              animate={{ opacity: current === -1 || active ? 1 : 0.45, scale: active ? 1.02 : 1 }}
              transition={{ duration: 0.25 }}
              className={`flex gap-3 ${line.speaker === 1 ? 'flex-row-reverse text-right' : ''}`}
            >
              <span className={`mt-1 grid size-10 shrink-0 place-items-center rounded-full border-(length:--bw) border-line font-display ${line.speaker === 0 ? 'bg-sky' : 'bg-broth'} text-on-accent`}>
                {hosts[line.speaker].name[0]}
              </span>
              <p className={`max-w-[80%] rounded-control border-(length:--bw) border-line px-4 py-3 leading-relaxed ${active ? 'bg-surface-2 text-lg font-bold' : 'bg-surface'}`}>{line.text}</p>
            </motion.li>
          )
        })}
      </ol>

      <div className="flex justify-end">
        <Button
          variant={heard ? 'primary' : 'plain'}
          onClick={() => {
            stop()
            if (!heard) earn(5)
            finish({ headline: 'Episode finished', detail: 'Now try Speed Slurp to see what stuck.' })
          }}
        >
          {heard ? 'Finish' : 'I read the transcript'}
        </Button>
      </div>
    </div>
  )
}
