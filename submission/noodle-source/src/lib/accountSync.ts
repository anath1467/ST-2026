// What a student uploads or has made, on the account as well as on the device, so signing in on another device shows it: the file a set was
// made from with its annotated slides, textbook and transcript, cheat sheets, exam papers, saved lecture rooms, and the flashcard review history.
// The browser's copy (files.ts) is the working copy and works offline; the copy on the account (the account_records table, with files in the
// account-files bucket) is what the other devices read. Saving writes the device first and the account a moment later, opening a record
// takes whichever copy is newer, and syncAccount() catches up at start. Nothing here ever stops a record being saved on the device: a
// failed upload leaves it there to be sent next time.
import {
  cheatsheets as deviceCheatsheets,
  examPapers as deviceExamPapers,
  fileEdits,
  savedRooms as deviceSavedRooms,
  setFiles as deviceSetFiles,
  type CheatsheetRecord,
  type ExamPaperRecord,
  type SavedRoom,
  type SetFile,
} from './files'
import { loadReviews, mergeReviews, saveReviews } from './reviewHistory'
import { supabase } from './supabase'
import { setDeviceOnly, staysOnDevice } from './temporary'

const TABLE = 'account_records'
const BUCKET = 'account-files'
/** How long to wait for the account to answer a question before carrying on with the device's copy. */
const ASK_MS = 5_000
const WRITE_MS = 15_000
/** Moving a file takes as long as it takes. */
const FILE_MS = 180_000
/** Changes made within this long of each other are sent once. */
const SETTLE_MS = 1_500
/** The most records one catch-up asks the account for. */
const FETCH_LIMIT = 1000
/** A record bigger than this (a very long deck's reading) stays on the device only. */
export const MAX_ROW_BYTES = 8_000_000
/** The bucket's own limit. A bigger file stays on the device only. */
export const MAX_FILE_BYTES = 50 * 1024 * 1024

type Kind = 'set-file' | 'cheatsheet' | 'exam-paper' | 'saved-room' | 'reviews'
type Json = Record<string, any>

interface Row {
  kind: Kind
  key: string
  data: Json
  blob_path: string | null
  blob_sig: string | null
  updated_ms: number | string
}

/** One kind of record: where the device keeps it, and how it is cut into a row and a file. */
interface Store<T> {
  kind: Kind
  key(record: T): string
  /** When it was last changed (ms). */
  stamp(record: T): number
  /** The record as it is saved: one that has changed is stamped as changed now. */
  touch(record: T): T
  pack(record: T): { data: Json; blob: Blob | null; sig: string }
  unpack(key: string, data: Json, blob: Blob | null): T | null
  /** True keeps the record on the device only. */
  onDevice(key: string): boolean
  device: { get(key: string): Promise<T | undefined>; put(record: T): Promise<unknown>; remove(key: string): Promise<unknown>; list(): Promise<T[]> }
}

const blobSig = (blob: Blob, name: string) => `${blob.size}:${blob.type}:${name}`

const setFileStore: Store<SetFile> = {
  kind: 'set-file',
  key: (f) => f.setId,
  stamp: (f) => f.updatedAt ?? 0,
  touch: (f) => ({ ...f, updatedAt: Date.now() }),
  pack: ({ blob, ...data }) => ({ data, blob, sig: blobSig(blob, data.name) }),
  unpack: (key, data, blob) => (blob ? ({ ...data, setId: key, blob: new Blob([blob], { type: String(data.type ?? '') }) } as SetFile) : null),
  // A temporary set is meant to be gone when the tab closes, and a set can be kept on this device by choice. Either way it never leaves.
  onDevice: staysOnDevice,
  device: deviceSetFiles,
}

const cheatsheetStore: Store<CheatsheetRecord> = {
  kind: 'cheatsheet',
  key: (r) => r.setId,
  stamp: (r) => r.updatedAt ?? 0,
  touch: (r) => ({ ...r, updatedAt: Date.now() }),
  pack: (r) => ({ data: r as unknown as Json, blob: null, sig: '' }),
  unpack: (key, data) => ({ ...data, setId: key }) as CheatsheetRecord,
  onDevice: staysOnDevice,
  device: deviceCheatsheets,
}

const examPaperStore: Store<ExamPaperRecord> = {
  kind: 'exam-paper',
  key: (r) => r.setId,
  stamp: (r) => r.updatedAt ?? 0,
  touch: (r) => ({ ...r, updatedAt: Date.now() }),
  pack: (r) => ({ data: r as unknown as Json, blob: null, sig: '' }),
  unpack: (key, data) => ({ ...data, setId: key }) as ExamPaperRecord,
  onDevice: staysOnDevice,
  device: deviceExamPapers,
}

const savedRoomStore: Store<SavedRoom> = {
  kind: 'saved-room',
  key: (r) => r.roomId,
  stamp: (r) => r.savedAt ?? 0,
  touch: (r) => r,
  pack: ({ file, ...data }) => ({ data: { ...data, fileName: file?.name ?? null }, blob: file?.blob ?? null, sig: file ? blobSig(file.blob, file.name) : '' }),
  unpack: (key, { fileName, ...data }, blob) => ({ ...data, roomId: key, file: blob && fileName ? { name: String(fileName), blob: new Blob([blob], { type: blob.type }) } : undefined }) as SavedRoom,
  onDevice: () => false,
  device: deviceSavedRooms,
}

// ------------------------------------------------------------------ what this browser knows about the account

const STATE_KEY = 'noodle:sync-state'
const DELETED_KEY = 'noodle:sync-deleted'
const OWNER_KEY = 'noodle:sync-owner'

/** `owner` is the account that has this record, at the time `stamp`. A record with none was made before sync existed. */
type Known = Record<string, { owner: string; stamp: number }>

const recordId = (kind: Kind, key: string) => `${kind}:${key}`

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
    return raw && typeof raw === 'object' ? (raw as T) : fallback
  } catch {
    return fallback
  }
}

function writeJson(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Without storage the device simply asks the account again next time.
  }
}

const known = () => readJson<Known>(STATE_KEY, {})
const markKnown = (id: string, owner: string, stamp: number) => writeJson(STATE_KEY, { ...known(), [id]: { owner, stamp } })

function forget(id: string) {
  const all = known()
  if (id in all) {
    delete all[id]
    writeJson(STATE_KEY, all)
  }
}

/** Records removed on this device whose removal from the account has not gone through yet, with the account each belongs to. */
const removedOffline = () => readJson<Record<string, string>>(DELETED_KEY, {})

function setRemoved(id: string, owner: string | null) {
  const all = removedOffline()
  if (owner) all[id] = owner
  else delete all[id]
  writeJson(DELETED_KEY, all)
}

/**
 * Records made on this device before sync existed carry no owner, and are taken to be the signed-in person's. Not when the device has
 * since been used by somebody else: then nobody can tell whose they are, so they stay where they are.
 */
function mayAdopt(uid: string): boolean {
  try {
    const last = localStorage.getItem(OWNER_KEY)
    return !last || last === uid
  } catch {
    return true
  }
}

// ------------------------------------------------------------------ talking to the account

/** Says in the console why the account could not be used, since the app carries on quietly without it. */
function warn(what: string, why: unknown) {
  console.warn(`[noodle] sync: ${what}`, (why as { message?: string } | null)?.message ?? why)
}

const within = <T,>(work: PromiseLike<T>, ms: number): Promise<T> =>
  Promise.race([Promise.resolve(work), new Promise<never>((_, reject) => setTimeout(() => reject(new Error('The account did not answer.')), ms))])

/** The signed-in account, or null with no cloud or no session. */
async function sessionUser(): Promise<string | null> {
  if (!supabase) return null
  try {
    const { data } = await supabase.auth.getSession()
    return data.session?.user.id ?? null
  } catch {
    return null
  }
}

/** The account to talk to now: the signed-in one, unless the device is offline. */
async function userId(): Promise<string | null> {
  return typeof navigator !== 'undefined' && navigator.onLine === false ? null : sessionUser()
}

const filePath = (uid: string, kind: Kind, key: string) => `${uid}/${kind}/${key.replace(/[^\w.-]/g, '_')}`

/** When the account's copy was last changed: null when it has none, undefined when it could not be asked. */
async function remoteStamp(kind: Kind, key: string): Promise<number | null | undefined> {
  try {
    const { data, error } = await within(supabase!.from(TABLE).select('updated_ms').eq('kind', kind).eq('key', key).maybeSingle(), ASK_MS)
    if (error) return warn(`could not check ${kind} ${key}`, error) as undefined
    return data ? Number(data.updated_ms) : null
  } catch (err) {
    return warn(`could not check ${kind} ${key}`, err) as undefined
  }
}

async function remoteRow(kind: Kind, key: string): Promise<Row | null | undefined> {
  try {
    const { data, error } = await within(supabase!.from(TABLE).select('*').eq('kind', kind).eq('key', key).maybeSingle(), WRITE_MS)
    if (error) return warn(`could not read ${kind} ${key}`, error) as undefined
    return (data as Row | null) ?? null
  } catch (err) {
    return warn(`could not read ${kind} ${key}`, err) as undefined
  }
}

/** Some columns of every record of one kind, or null when the account could not be asked. */
async function remoteList(kind: Kind, columns: string): Promise<Json[] | null> {
  try {
    const { data, error } = await within(supabase!.from(TABLE).select(columns).eq('kind', kind).limit(FETCH_LIMIT), WRITE_MS)
    if (error) warn(`could not list ${kind}`, error)
    return error || !data ? null : (data as unknown as Json[])
  } catch (err) {
    warn(`could not list ${kind}`, err)
    return null
  }
}

/** Text from a PDF can hold what a Postgres JSON column refuses: a null character, or half of a surrogate pair. Those are dropped or replaced. */
const BAD_TEXT = /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

export function scrub<T>(value: T): T {
  if (typeof value === 'string') return value.replace(BAD_TEXT, (c) => (c === '\u0000' ? '' : '�')) as T
  if (Array.isArray(value)) return value.map(scrub) as T
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, scrub(v)])) as T
  return value
}

async function upsertRow(uid: string, row: Row): Promise<boolean> {
  if (JSON.stringify(row.data).length > MAX_ROW_BYTES) {
    warn(`${row.kind} ${row.key} is too big to keep on the account`, 'over 8 MB')
    return false
  }
  try {
    const { error } = await within(supabase!.from(TABLE).upsert({ user_id: uid, ...row, data: scrub(row.data) }, { onConflict: 'user_id,kind,key' }), WRITE_MS)
    if (error) warn(`could not save ${row.kind} ${row.key}`, error)
    return !error
  } catch (err) {
    warn(`could not save ${row.kind} ${row.key}`, err)
    return false
  }
}

/** The account's copy of a record, with its file. Null when there is none or it could not be got. */
async function pull<T>(store: Store<T>, key: string): Promise<T | null> {
  const row = await remoteRow(store.kind, key)
  if (!row) return null
  let blob: Blob | null = null
  if (row.blob_path) {
    try {
      const { data, error } = await within(supabase!.storage.from(BUCKET).download(row.blob_path), FILE_MS)
      if (error || !data) {
        warn(`could not download the file for ${store.kind} ${key}`, error)
        return null
      }
      blob = data
    } catch (err) {
      warn(`could not download the file for ${store.kind} ${key}`, err)
      return null
    }
  }
  return store.unpack(key, row.data ?? {}, blob)
}

/** Sends a record to the account. Its file goes first, and not at all when the account already has that file. */
async function push<T>(store: Store<T>, uid: string, record: T): Promise<boolean> {
  const key = store.key(record)
  if (store.onDevice(key)) return false
  const { data, blob, sig } = store.pack(record)
  if (blob && blob.size > MAX_FILE_BYTES) {
    warn(`the file for ${store.kind} ${key} is over 50 MB, so it stays on this device`, blob.size)
    return false
  }
  try {
    const path = blob ? filePath(uid, store.kind, key) : null
    if (blob && path) {
      const there = await within(supabase!.from(TABLE).select('blob_sig').eq('kind', store.kind).eq('key', key).maybeSingle(), ASK_MS)
      if (there.error) {
        warn(`could not check ${store.kind} ${key}`, there.error)
        return false
      }
      if (there.data?.blob_sig !== sig) {
        const up = await within(supabase!.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: blob.type || undefined }), FILE_MS)
        if (up.error) {
          warn(`could not upload the file for ${store.kind} ${key}`, up.error)
          return false
        }
      }
    }
    const sent = await upsertRow(uid, { kind: store.kind, key, data, blob_path: path, blob_sig: blob ? sig : null, updated_ms: store.stamp(record) })
    if (sent) markKnown(recordId(store.kind, key), uid, store.stamp(record))
    return sent
  } catch (err) {
    warn(`could not send ${store.kind} ${key}`, err)
    return false
  }
}

/** Takes a record off the account: its file, then its row. */
async function drop(uid: string, kind: Kind, key: string): Promise<boolean> {
  try {
    const gone = await within(supabase!.storage.from(BUCKET).remove([filePath(uid, kind, key)]), FILE_MS)
    if (gone.error) {
      warn(`could not remove the file for ${kind} ${key}`, gone.error)
      return false
    }
    const { error } = await within(supabase!.from(TABLE).delete().eq('kind', kind).eq('key', key), WRITE_MS)
    if (error) warn(`could not remove ${kind} ${key}`, error)
    return !error
  } catch (err) {
    warn(`could not remove ${kind} ${key}`, err)
    return false
  }
}

// ------------------------------------------------------------------ sending, a moment after a change

const chains = new Map<string, Promise<unknown>>()
const timers = new Map<string, ReturnType<typeof setTimeout>>()

/** Runs jobs for one record one after another, so two sends of the same record never overlap. */
function inOrder(id: string, job: () => Promise<void>): Promise<void> {
  const next = (chains.get(id) ?? Promise.resolve()).then(job, job).finally(() => {
    if (chains.get(id) === next) chains.delete(id)
  })
  chains.set(id, next)
  return next
}

/** Sends what the device holds for a record now, unless the account already has it. */
function send<T>(store: Store<T>, key: string): Promise<void> {
  return inOrder(recordId(store.kind, key), async () => {
    try {
      const uid = await userId()
      if (!uid) return
      let latest: T | undefined = await store.device.get(key)
      if (!latest) return
      // Made before records had a time: give it one so it can be compared with the account's copy.
      if (store.stamp(latest) === 0) {
        latest = store.touch(latest)
        await store.device.put(latest)
      }
      const have = known()[recordId(store.kind, key)]
      if (have && have.owner === uid && have.stamp >= store.stamp(latest)) return
      await push(store, uid, latest)
    } catch {
      // Stays on the device, and is sent at the next start.
    }
  })
}

/** Sends a record soon. Several changes in a row, like a cheat sheet filling up batch by batch, go as one. */
function sendSoon<T>(store: Store<T>, key: string) {
  const id = recordId(store.kind, key)
  clearTimeout(timers.get(id))
  timers.set(
    id,
    setTimeout(() => {
      timers.delete(id)
      void send(store, key)
    }, SETTLE_MS),
  )
}

// ------------------------------------------------------------------ the stores pages use

/** A device store that also keeps its records on the account. Same calls as the device's own. */
function synced<T>(store: Store<T>) {
  return {
    /** The device's copy or the account's, whichever is newer. A record made on another device is brought here the first time it is opened. */
    async get(key: string): Promise<T | undefined> {
      const mine = await store.device.get(key)
      const uid = await userId()
      const id = recordId(store.kind, key)
      if (!uid || id in removedOffline() || store.onDevice(key)) return mine
      const there = await remoteStamp(store.kind, key)
      if (there === undefined) return mine
      if (there === null) {
        // Not on the account. Either it never got there, or it was removed from another device, which the catch-up at start deals with.
        const have = known()[id]
        if (mine && (have ? have.owner !== uid : mayAdopt(uid))) sendSoon(store, key)
        return mine
      }
      if (mine && store.stamp(mine) >= there) {
        if (store.stamp(mine) > there) sendSoon(store, key)
        return mine
      }
      const theirs = await pull(store, key)
      if (!theirs) return mine
      await store.device.put(theirs).catch(() => undefined)
      markKnown(id, uid, there)
      return theirs
    },

    /** Saves on the device, which has to work, and then on the account, which follows a moment later. */
    async put(record: T): Promise<void> {
      const next = store.touch(record)
      await store.device.put(next)
      const key = store.key(next)
      const id = recordId(store.kind, key)
      if (id in removedOffline()) setRemoved(id, null)
      sendSoon(store, key)
    },

    /** Removes it from the device and the account. If the account cannot be reached, the removal is kept and tried again at the next start. */
    async remove(key: string): Promise<void> {
      await store.device.remove(key)
      const id = recordId(store.kind, key)
      clearTimeout(timers.get(id))
      forget(id)
      // Signed in but offline still counts: the removal waits to be sent.
      const uid = await sessionUser()
      if (!uid) return
      setRemoved(id, uid)
      if (await drop(uid, store.kind, key)) setRemoved(id, null)
    },
  }
}

const files = synced(setFileStore)
export const setFiles = { ...files, ...fileEdits(files) }
export const cheatsheets = synced(cheatsheetStore)
export const examPapers = synced(examPaperStore)

const rooms = synced(savedRoomStore)
export const savedRooms = {
  ...rooms,
  /** The rooms saved on this device and on the account. One only the account has shows with its title; opening it brings the rest. */
  async list(): Promise<SavedRoom[]> {
    const mine = await deviceSavedRooms.list()
    const uid = await userId()
    if (!uid) return mine
    const rows = await remoteList('saved-room', 'key, updated_ms, title:data->>title')
    if (!rows) return mine
    const removed = removedOffline()
    const byId = new Map(mine.map((r) => [r.roomId, r]))
    for (const r of rows) {
      if (recordId('saved-room', r.key) in removed) continue
      const have = byId.get(r.key)
      const savedAt = Number(r.updated_ms) || 0
      if (!have) byId.set(r.key, { roomId: r.key, title: String(r.title ?? 'Lecture'), savedAt, pages: [], notes: [], votes: {}, contributors: [] })
      else if (savedAt > have.savedAt) byId.set(r.key, { ...have, title: String(r.title ?? have.title), savedAt })
    }
    return [...byId.values()].sort((a, b) => b.savedAt - a.savedAt)
  },
}

// ------------------------------------------------------------------ choosing per set

/**
 * Stops a set's files going to the account, or starts them going. Turning it off takes what the account holds for the set off it,
 * so the other devices lose their copies at their next start; this device keeps its own.
 */
export async function setSyncing(setId: string, on: boolean): Promise<void> {
  setDeviceOnly(setId, !on)
  const uid = await sessionUser()
  if (!uid) return
  const apply = async <T,>(store: Store<T>) => {
    const id = recordId(store.kind, setId)
    clearTimeout(timers.get(id))
    if (on) {
      setRemoved(id, null)
      await send(store, setId)
    } else {
      forget(id)
      setRemoved(id, uid)
      if (await drop(uid, store.kind, setId)) setRemoved(id, null)
    }
  }
  await apply(setFileStore)
  await apply(cheatsheetStore)
  await apply(examPaperStore)
}

// ------------------------------------------------------------------ catching up

/**
 * Brings the account and this device level for one kind: what the device has and the account lacks, or has older, is sent; what the device
 * holds that was removed from the account on another device is removed here too. What only the account has is not downloaded now (files can
 * be large): opening it does that. False when the account could not be asked.
 */
async function catchUp<T>(store: Store<T>, uid: string, adopt: boolean): Promise<boolean> {
  const rows = await remoteList(store.kind, 'key, updated_ms')
  if (!rows) return false
  const complete = rows.length < FETCH_LIMIT
  const there = new Map(rows.map((r) => [String(r.key), Number(r.updated_ms) || 0]))
  const all = known()
  for (const record of await store.device.list()) {
    const key = store.key(record)
    const id = recordId(store.kind, key)
    const have = all[id]
    // Kept by somebody else who used this browser: not this account's to send or to remove.
    if (have && have.owner !== uid) continue
    const theirs = there.get(key)
    if (theirs === undefined) {
      if (have && complete) {
        await store.device.remove(key).catch(() => undefined)
        forget(id)
      } else if (have || adopt) await send(store, key)
    } else if (store.stamp(record) > theirs) {
      if (have || adopt) await send(store, key)
    } else if (!have && adopt && store.stamp(record) === theirs) markKnown(id, uid, theirs)
  }
  return true
}

/** Flashcard review counts from this device and the account, kept as the larger count for each day. */
async function catchUpReviews(uid: string): Promise<boolean> {
  const row = await remoteRow('reviews', 'all')
  if (row === undefined) return false
  const mine = loadReviews()
  const theirs = (row?.data?.counts ?? {}) as Record<string, number>
  const both = mergeReviews(mine, theirs)
  if (JSON.stringify(both) !== JSON.stringify(mine)) saveReviews(both)
  if (JSON.stringify(both) !== JSON.stringify(mergeReviews(theirs, {}))) await upsertRow(uid, { kind: 'reviews', key: 'all', data: { counts: both }, blob_path: null, blob_sig: null, updated_ms: Date.now() })
  return true
}

let catching: Promise<void> | null = null

/** Sends the removals that did not go through, then levels this device with the account. Safe to call again while it runs. */
export function syncAccount(): Promise<void> {
  catching ??= (async () => {
    const uid = await userId()
    if (!uid) return
    const adopt = mayAdopt(uid)
    for (const [id, owner] of Object.entries(removedOffline())) {
      if (owner !== uid) continue
      const at = id.indexOf(':')
      if (await drop(uid, id.slice(0, at) as Kind, id.slice(at + 1))) setRemoved(id, null)
    }
    const reached = await Promise.all([
      catchUp(setFileStore, uid, adopt),
      catchUp(cheatsheetStore, uid, adopt),
      catchUp(examPaperStore, uid, adopt),
      catchUp(savedRoomStore, uid, adopt),
      catchUpReviews(uid),
    ].map((p) => p.catch(() => false)))
    // Only once the account has answered is it known whose records these are.
    if (reached.some(Boolean)) {
      try {
        localStorage.setItem(OWNER_KEY, uid)
      } catch {
        // Next time asks again.
      }
    }
  })()
    .catch(() => undefined)
    .finally(() => {
      catching = null
    })
  return catching
}

let reviewTimer: ReturnType<typeof setTimeout> | undefined

/** Sends the review counts to the account soon after a card is reviewed. */
export function syncReviewsSoon() {
  clearTimeout(reviewTimer)
  reviewTimer = setTimeout(async () => {
    const uid = await userId()
    if (uid) await catchUpReviews(uid).catch(() => false)
  }, 5_000)
}

/**
 * For finding out why something is not on the account: every record this device holds, whether the account has it, and what stops it being
 * sent. Run `await noodleSync.report()` in the browser's console. `noodleSync.now()` runs the catch-up again.
 */
export async function syncReport(): Promise<void> {
  const uid = await sessionUser()
  const owner = (() => {
    try {
      return localStorage.getItem(OWNER_KEY)
    } catch {
      return null
    }
  })()
  console.info('[noodle] sync: signed in as', uid, '| this device was last synced for', owner, '| legacy records adopted:', uid ? mayAdopt(uid) : false)
  if (!uid) return
  const state = known()
  const rows: Record<string, unknown>[] = []
  const stores: Store<any>[] = [setFileStore, cheatsheetStore, examPaperStore, savedRoomStore]
  for (const store of stores) {
    const there = await remoteList(store.kind, 'key, updated_ms')
    const theirs = new Map((there ?? []).map((r) => [String(r.key), Number(r.updated_ms)]))
    const mine = await store.device.list()
    for (const record of mine) {
      const key = store.key(record)
      const have = state[recordId(store.kind, key)]
      const stamp = store.stamp(record)
      const account = theirs.get(key)
      rows.push({
        kind: store.kind,
        key,
        'device stamp': stamp,
        'account stamp': account ?? (there ? 'none' : 'could not ask'),
        'device only': store.onDevice(key),
        'known as sent': have ? (have.owner === uid ? have.stamp : `for another account (${have.owner})`) : 'no',
        'oversize': JSON.stringify(store.pack(record).data).length > MAX_ROW_BYTES,
      })
      theirs.delete(key)
    }
    for (const [key, account] of theirs) rows.push({ kind: store.kind, key, 'device stamp': 'not on this device', 'account stamp': account })
  }
  console.table(rows)
}

if (typeof window !== 'undefined') (window as unknown as { noodleSync: unknown }).noodleSync = { report: syncReport, now: syncAccount }
