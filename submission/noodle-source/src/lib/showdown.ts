// Live multiplayer transport. Uses Supabase Realtime broadcast when configured, otherwise a
// BroadcastChannel so a Showdown still works between tabs on one device (handy for demos).
import { supabase } from './supabase'
import type { Outfit } from './cosmeticData'

export const QUESTION_MS = 20_000
/** In a game with no central host, how long the leaderboard shows before the next question. */
export const REVEAL_MS = 7_000

export interface ShowdownPlayer {
  id: string
  name: string
  avatar?: string
  /** What the avatar wears. Cosmetic only: it comes from the player's own device, so it is not proof of ownership. */
  outfit?: Outfit
  score: number
}

export interface QuestionPayload {
  q: number
  total: number
  question: string
  options: string[]
  durationMs: number
  /** The answer, sealed (see answerKey.ts). Only an account with the private key can read it. */
  sealed?: string
}

export interface RevealPayload {
  q: number
  answerIndex: number
  board: (ShowdownPlayer & { delta: number })[]
  /** Set when there is no central host: the next question starts by itself after this long. */
  nextMs?: number
}

export type Events = {
  join: { id: string; name: string; avatar?: string; outfit?: Outfit }
  answer: { id: string; q: number; choice: number; ms: number }
  lobby: { players: ShowdownPlayer[]; title: string; party?: boolean }
  question: QuestionPayload
  reveal: RevealPayload
  end: { board: ShowdownPlayer[] }
}

export type Handlers = { [K in keyof Events]?: (payload: Events[K]) => void }

export interface ShowdownChannel {
  ready: Promise<void>
  send<K extends keyof Events>(event: K, payload: Events[K]): void
  close(): void
}

export const isCloudShowdown = !!supabase

const EVENTS = ['join', 'answer', 'lobby', 'question', 'reveal', 'end'] as const

export function openShowdown(code: string, handlers: Handlers): ShowdownChannel {
  const dispatch = (event: string, payload: unknown) => (handlers as Record<string, ((p: unknown) => void) | undefined>)[event]?.(payload)

  if (supabase) {
    const client = supabase
    const channel = client.channel(`showdown-${code}`, { config: { broadcast: { self: false } } })
    for (const event of EVENTS) channel.on('broadcast', { event }, ({ payload }) => dispatch(event, payload))
    const ready = new Promise<void>((resolve, reject) => {
      channel.subscribe((status) => {
        if (status === 'SUBSCRIBED') resolve()
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') reject(new Error('Could not connect to the Showdown room.'))
      })
    })
    return {
      ready,
      send: (event, payload) => void channel.send({ type: 'broadcast', event, payload }),
      close: () => void client.removeChannel(channel),
    }
  }

  const bc = new BroadcastChannel(`noodle-showdown-${code}`)
  bc.onmessage = (e: MessageEvent<{ event: string; payload: unknown }>) => dispatch(e.data.event, e.data.payload)
  return {
    ready: Promise.resolve(),
    send: (event, payload) => bc.postMessage({ event, payload }),
    close: () => bc.close(),
  }
}

/** Kahoot-style: 500 for a correct answer plus up to 500 for speed. */
export function pointsFor(correct: boolean, ms: number, durationMs = QUESTION_MS): number {
  if (!correct) return 0
  return Math.round(500 + 500 * Math.max(0, 1 - ms / durationMs))
}

/** The address that opens Showdown already set up to join this room. */
export function showdownLink(code: string, origin = location.origin): string {
  return `${origin}/app/showdown?code=${encodeURIComponent(code)}`
}

/** A room code from the address, or null if it is missing or not four letters. */
export function codeFromParam(raw: string | null | undefined): string | null {
  const code = (raw ?? '').trim().toUpperCase()
  return /^[A-Z]{4}$/.test(code) ? code : null
}

export function makeCode(): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  return Array.from({ length: 4 }, () => letters[Math.floor(Math.random() * letters.length)]).join('')
}
