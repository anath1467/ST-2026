// Each Showdown question carries its answer sealed with this public key. Anyone can seal, but only an account
// that can read the matching private key (feature_secrets, limited by feature_access) can open it. Everyone else
// just sees an opaque string.
import { supabase } from './supabase'

const FEATURE = 'showdown-answers'
const ALGORITHM = { name: 'RSA-OAEP', hash: 'SHA-256' }

export const PUBLIC_KEY: JsonWebKey = {
  kty: 'RSA',
  n: 'pftCMexp60ufqZc_hey2htEQSIOmWPKrfm9vO0PV7RmJgemuu66qaSTStcsnPdDyqSSjl5jOHbL0ioq0KbZ4GhpJlEz7NDI4251AiLynrzM-Q5y_ExY5x-oM_PaefOFIZZxLJKJcGGLmN60ffnXx-qLi5-JmWsxXJxlXi-GjSLwHTDGoKQotbNrEz1tlu6-dG83D_PaaGHTyYHJPJfxYNjdIQvBEUcaVD9iTuOhyhFaFF-2mE8IiQMjJJDgqOPssRoSFOIraqL-i1eakGwKxVDfuIh2XXjPHsLVlgUks5H4lyJVBJij4OEzMHOnckScfBKDis8aK2l89GTUYqfRgaQ',
  e: 'AQAB',
  alg: 'RSA-OAEP-256',
  ext: true,
}

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0))

/** Seals the answer to question `q`. The question number is inside, so a sealed answer cannot be replayed on another question. */
export async function sealAnswer(q: number, answerIndex: number, key: JsonWebKey = PUBLIC_KEY): Promise<string> {
  const publicKey = await crypto.subtle.importKey('jwk', key, ALGORITHM, false, ['encrypt'])
  const sealed = await crypto.subtle.encrypt({ name: 'RSA-OAEP' }, publicKey, new TextEncoder().encode(JSON.stringify([q, answerIndex])))
  return toBase64(new Uint8Array(sealed))
}

/** The answer inside a sealed string for question `q`, or null if it is not for that question or the key does not fit. */
export async function openAnswer(sealed: string, q: number, key: JsonWebKey): Promise<number | null> {
  try {
    const privateKey = await crypto.subtle.importKey('jwk', key, ALGORITHM, false, ['decrypt'])
    const plain = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, privateKey, fromBase64(sealed))
    const [asked, answer] = JSON.parse(new TextDecoder().decode(plain)) as [number, number]
    return asked === q && Number.isInteger(answer) ? answer : null
  } catch {
    return null
  }
}

let privateKey: Promise<JsonWebKey | null> | undefined

/** The private key, or null for any account the database does not give it to. */
export function answerKey(): Promise<JsonWebKey | null> {
  if (!supabase) return Promise.resolve(null)
  privateKey ??= Promise.resolve(supabase.from('feature_secrets').select('value').eq('feature', FEATURE).maybeSingle())
    .then(({ data, error }) => {
      if (error || !data) return null
      try {
        return JSON.parse(data.value) as JsonWebKey
      } catch {
        return null
      }
    })
    .catch(() => null)
  // A missing key may just mean not signed in yet, so ask again next time.
  void privateKey.then((k) => k || (privateKey = undefined))
  return privateKey
}
