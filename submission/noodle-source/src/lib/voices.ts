// Natural-sounding voices for Noodle Radio. The model downloads once (about 90 MB), then the
// browser caches it, and all speech is generated on the device for free.

export type VoiceState = { status: 'idle' | 'loading' | 'ready' | 'failed'; progress: number; message?: string }

type Listener = (state: VoiceState) => void

export const neuralSupported = typeof window !== 'undefined' && 'Worker' in window && typeof WebAssembly === 'object'

let worker: Worker | null = null
let state: VoiceState = { status: 'idle', progress: 0 }
const listeners = new Set<Listener>()
const pending = new Map<number, { resolve: (b: Blob) => void; reject: (e: Error) => void }>()
let nextId = 0

function set(next: Partial<VoiceState>) {
  state = { ...state, ...next }
  listeners.forEach((l) => l(state))
}

function ensureWorker() {
  if (worker) return worker
  worker = new Worker(new URL('./tts.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => {
    const msg = e.data
    if (msg.type === 'progress') set({ status: 'loading', progress: msg.value })
    else if (msg.type === 'ready') set({ status: 'ready', progress: 1 })
    else if (msg.type === 'failed') set({ status: 'failed', message: msg.message })
    else if (msg.type === 'audio') {
      pending.get(msg.id)?.resolve(msg.blob)
      pending.delete(msg.id)
    } else if (msg.type === 'error') {
      pending.get(msg.id)?.reject(new Error(msg.message))
      pending.delete(msg.id)
    }
  }
  worker.onerror = () => set({ status: 'failed', message: 'The voice model could not start in this browser.' })
  return worker
}

export const voices = {
  get state() {
    return state
  },
  subscribe(l: Listener) {
    listeners.add(l)
    return () => void listeners.delete(l)
  },
  load() {
    if (state.status === 'loading' || state.status === 'ready') return
    set({ status: 'loading', progress: 0, message: undefined })
    ensureWorker().postMessage({ type: 'load' })
  },
  speak(text: string, voice: string): Promise<Blob> {
    const id = nextId++
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject })
      ensureWorker().postMessage({ type: 'speak', id, text, voice })
    })
  },
}

/** One warm voice per host. */
export const HOST_VOICES = ['af_heart', 'am_michael'] as const
