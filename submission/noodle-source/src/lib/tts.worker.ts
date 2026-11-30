// Runs the Kokoro neural voice model off the main thread so the page stays responsive.
import { KokoroTTS } from 'kokoro-js'

type Request = { type: 'load' } | { type: 'speak'; id: number; text: string; voice: string }

let model: Promise<KokoroTTS> | null = null
let queue: Promise<void> = Promise.resolve()
const files = new Map<string, { loaded: number; total: number }>()

function load() {
  model ??= KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (p) => {
      if (p.status !== 'progress') return
      files.set(p.file, { loaded: p.loaded, total: p.total })
      let loaded = 0
      let total = 0
      for (const f of files.values()) {
        loaded += f.loaded
        total += f.total
      }
      self.postMessage({ type: 'progress', value: total ? loaded / total : 0 })
    },
  }).then(
    (tts) => {
      self.postMessage({ type: 'ready' })
      return tts
    },
    (err) => {
      model = null
      throw err
    },
  )
  return model
}

self.onmessage = async (e: MessageEvent<Request>) => {
  const msg = e.data
  if (msg.type === 'load') {
    load().catch((err) => self.postMessage({ type: 'failed', message: String(err?.message ?? err) }))
    return
  }
  // One line at a time, in the order asked, so the next line is always the one being made.
  queue = queue.then(async () => {
    try {
      const tts = await load()
      const audio = await tts.generate(msg.text, { voice: msg.voice as never })
      self.postMessage({ type: 'audio', id: msg.id, blob: audio.toBlob() })
    } catch (err) {
      self.postMessage({ type: 'error', id: msg.id, message: String((err as Error)?.message ?? err) })
    }
  })
}
