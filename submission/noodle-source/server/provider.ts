import { createHash } from 'node:crypto'
import { EXAM_LIMITS } from '../shared/exam.js'
import { chargeUsd } from './pricing.js'
import { recordUsage } from './usage.js'

// One OpenAI-compatible chat client that covers every free/cheap provider we care about.
// Gemini, Groq, OpenRouter and OpenAI all expose the same /chat/completions shape.

interface Preset {
  url: string
  model: string
  needsKey: boolean
  jsonMode: boolean
  /** Extra request fields for this provider. */
  extra?: Record<string, unknown>
  /** Steadier model to try when the main one stays overloaded (HTTP 503). */
  fallbackModel?: string
  /** The field that caps a reply's length, when the provider takes one. OpenAI's newer models want max_completion_tokens. */
  tokenParam?: 'max_tokens' | 'max_completion_tokens'
  /** Can read pictures sent with a request. The maths tutor only asks providers that can. */
  vision?: boolean
  /** Takes OpenAI's prompt_cache_key, which routes requests that share a prompt start to the same cache. */
  cacheKey?: boolean
}

const PRESETS: Record<string, Preset> = {
  // Free and keyless. Rate-limited and slower, but lets the app run with zero setup.
  // Its anonymous model is a reasoning model; low effort keeps replies fast and non-empty.
  pollinations: { url: 'https://text.pollinations.ai/openai', model: 'openai-fast', needsKey: false, jsonMode: false, vision: true, extra: { reasoning_effort: 'low' } },
  // Free tier with a key from https://aistudio.google.com/apikey
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    // 3.1 first: on 2026-10-13 3.5 Flash-Lite answered almost every request with "high demand" or hung for
    // 40 s+, while 3.1 answered in 5 to 30 s. Swap back once 3.5 is steady.
    model: 'gemini-3.1-flash-lite',
    needsKey: true,
    jsonMode: true,
    vision: true,
    // Keeps any thinking short; plain JSON generation does not need it.
    extra: { reasoning_effort: 'low' },
    // Flash-Lite uses the fewest tokens (16 for a tiny reply, against 130 to 1000+ for the bigger
    // Flash models, which think first). The free tier caps each model separately, so a second
    // Lite model keeps going when the first is used up or overloaded.
    fallbackModel: 'gemini-3.5-flash-lite',
  },
  // Free tier with a key from https://console.groq.com/keys
  groq: { url: 'https://api.groq.com/openai/v1/chat/completions', model: 'llama-3.3-70b-versatile', needsKey: true, jsonMode: true },
  // Free models with a key from https://openrouter.ai/keys. The free list changes often, so the
  // default is OpenRouter's own free router, which picks a free model that supports JSON output.
  openrouter: {
    url: 'https://openrouter.ai/api/v1/chat/completions',
    model: 'openrouter/free',
    needsKey: true,
    jsonMode: true,
    vision: true,
    // Free models think for a minute or more by default (measured: 70 s+ against 1.6 s with it off).
    extra: { reasoning: { enabled: false } },
    fallbackModel: 'google/gemma-4-31b-it:free',
  },
  openai: { url: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini', needsKey: true, jsonMode: true, vision: true, cacheKey: true },
  // University of Edinburgh ELM, an OpenAI-compatible gateway. Needs an ELM key.
  // gpt-5.4-nano, chosen on 2026-10-15 by running Noodle's real prompts on mini, nano and gpt-5.6-luna. It was 4 to 5
  // times cheaper than luna on every feature (a quiz 0.10p against 0.53p, 20 annotated slides 0.26p against 1.44p)
  // and 3 times cheaper than mini, with valid, grounded output for all 14 modes. It only needs a little reasoning to
  // judge which slides are admin (see THINKS below). Teach Noodly uses luna (0.12p a turn) and cheat sheets use
  // gpt-5.6-terra, since they are limited to one a day and need to be good. AI_MODEL switches every request to another model ELM lists, and elmExtra() below picks the
  // request fields it accepts.
  elm: { url: 'https://elm.edina.ac.uk/api/v1/chat/completions', model: 'gpt-5.4-nano', needsKey: true, jsonMode: true, vision: true, cacheKey: true, tokenParam: 'max_completion_tokens' },
}

export interface ProviderConfig extends Preset {
  name: string
  /** One or more API keys, tried in order. Empty for keyless providers. */
  keys: string[]
}

/** AI_API_KEY can hold several keys separated by commas, spaces or new lines. */
export function parseKeys(raw: string | undefined): string[] {
  return [...new Set((raw ?? '').split(/[\s,]+/).filter(Boolean))]
}

export function resolveProvider(env: NodeJS.ProcessEnv = process.env): ProviderConfig {
  const requested = (env.AI_PROVIDER || '').trim().toLowerCase()
  const keys = parseKeys(env.AI_API_KEY)
  const name = requested && PRESETS[requested] ? requested : 'pollinations'
  const preset = PRESETS[name]
  if (preset.needsKey && !keys.length) {
    // A provider was chosen but no key set: fall back rather than fail the demo.
    return fallbackProvider()
  }
  const model = env.AI_MODEL?.trim() || preset.model
  return { ...preset, name, keys, model, ...(name === 'elm' ? { extra: elmExtra(model) } : {}) }
}

/**
 * Request fields for an ELM model. Thinking tokens are billed like output and Noodle's JSON writing does not need
 * them, so reasoning is switched off wherever the model allows it (checked against ELM on 2026-10-15): GPT-5.1 and
 * later and the University-hosted Qwen and Mistral models take 'none', the original GPT-5 line takes 'minimal', and
 * the o-series cannot go below 'low'. OpenAI's reasoning models only accept the default temperature.
 */
export function elmExtra(model: string): Record<string, unknown> {
  if (/^(Qwen\/|mistralai\/)/.test(model)) return { reasoning_effort: 'none' }
  if (/^(gpt-5\.\d|gpt-6)/.test(model)) return { reasoning_effort: 'none', temperature: 1 }
  if (/^gpt-5/.test(model)) return { reasoning_effort: 'minimal', temperature: 1 }
  if (/^o\d/.test(model)) return { reasoning_effort: 'low', temperature: 1 }
  return {}
}

/** Longest reply, in tokens, for each kind of request. A guard against a runaway answer, not a target. */
const TOKEN_CAPS: Record<string, number> = { cheatsheet: 8_000, 'cheatsheet-organize': 3_000, annotate: 6_000, teach: 1_500, metaphor: 1_500, tutor: 3_000, 'tutor-watch': 3_000, exampaper: 9_000, 'exampaper-plan': EXAM_LIMITS.planOut, 'exampaper-write': EXAM_LIMITS.writeOut, 'exampaper-scheme': EXAM_LIMITS.schemeOut, 'exampaper-latex': EXAM_LIMITS.latexOut, 'cheatsheet-latex': EXAM_LIMITS.latexOut, polish: EXAM_LIMITS.latexOut, 'exampaper-check': EXAM_LIMITS.checkOut, 'exampaper-validate': EXAM_LIMITS.checkOut, readpictures: 4_500 }
const DEFAULT_TOKEN_CAP = 6_000

/**
 * The provider config to use for one kind of request. On ELM, Teach Noodly runs on a sharper model than the rest
 * (unless AI_MODEL pins one model for everything), and the tasks that judge slides get a little reasoning, which
 * measured as the difference between skipping admin slides and annotating them. AI_MODEL_CHEATSHEET changes the
 * cheat sheet model. Only the chosen provider is switched, since model ids belong to one provider.
 */
export function forLabel(config: ProviderConfig, label: string, env: NodeJS.ProcessEnv = process.env): ProviderConfig {
  if (config.name !== (env.AI_PROVIDER || '').trim().toLowerCase()) return config
  let model = label.startsWith('cheatsheet') ? env.AI_MODEL_CHEATSHEET?.trim() : undefined
  if (!model && config.name === 'elm' && !env.AI_MODEL?.trim()) model = ELM_TASK_MODELS[label]
  let out = config
  if (model && model !== config.model) out = { ...config, model, ...(config.name === 'elm' ? { extra: elmExtra(model) } : {}) }
  // The University-hosted models only take none/high, so they are left as they are.
  if (out.name === 'elm' && THINKS.has(label) && out.extra?.reasoning_effort === 'none' && !out.model.includes('/')) {
    out = { ...out, extra: { ...out.extra, reasoning_effort: 'low' } }
  }
  return out
}

/**
 * Models for particular tasks on ELM when AI_MODEL is not set. Teach Noodly needs sharper questions, and cheat sheets
 * need to be right: they are limited to one a day, so a stronger model costs little overall (a 100 slide course is
 * about 14p on terra, measured on 2026-10-15).
 *
 * Reading pictures runs on the free University-hosted Qwen 3.5 397B, which sees pictures. Measured on 2026-10-27
 * against Mistral Small 4 (also free and able to see) on a speed-time graph, a force diagram and a table: Qwen read
 * the graph's axes and points exactly, while Mistral invented tick spacing; three pictures took 6 s on Qwen and 3 s on
 * Mistral. Both read the force arrow on the slope the wrong way round, so a diagram's directions can be misread.
 *
 * The other free models were tried on the expensive tasks and left out, for these reasons:
 * - Checking a practice paper's mark scheme runs on Qwen and not on luna or terra: on 2026-10-27, on five answers with three planted mistakes (a
 *   wrong sum, an answer worked towards a guess, and slightly wrong roots), Qwen found all three in 3 runs out of 3 with the right corrected
 *   figures, while terra and luna each found only the one in 2 runs and luna wrongly flagged a right answer in 1. Qwen flagged a right answer in
 *   all 3 runs, and is slow (see CHECK_ATTEMPT_MS), but it is free.
 * - Practice papers: the plan and the questions are written by luna and the mark scheme by terra. Written in one reply, Qwen
 *   wrote a sound 60 mark paper with every multiple choice answer right but took 48 s, over ATTEMPT_MS, and Mistral took 18 s
 *   but marked a 450 m answer as 300 m, gave bare letters for answers and wrote a question with no matching option. Written in
 *   short steps Qwen also managed (34 s for a paper, free), but the paper is written on luna by choice.
 * - Cheat sheets: Qwen kept every expected fact (as terra did) but took 28 to 46 s on a real size batch, over
 *   ATTEMPT_MS. Mistral took 5 to 8 s but dropped the intercept facts in 1 of 4 runs. They stay on terra.
 * - The personal tutor's automatic check: Qwen raised a false alarm on correct working in 1 of 2 runs (terra 0 of 2).
 */
const ELM_TASK_MODELS: Record<string, string> = { teach: 'gpt-5.6-luna', tutor: 'gpt-5.6-luna', 'tutor-watch': 'gpt-5.6-terra', cheatsheet: 'gpt-5.6-terra', 'cheatsheet-organize': 'gpt-5.6-terra', exampaper: 'gpt-5.6-luna', 'exampaper-plan': 'gpt-5.6-luna', 'exampaper-write': 'gpt-5.6-luna', 'exampaper-scheme': 'gpt-5.6-terra', 'exampaper-latex': 'Qwen/Qwen3.5-397B-A17B-FP8', 'cheatsheet-latex': 'Qwen/Qwen3.5-397B-A17B-FP8', polish: 'Qwen/Qwen3.5-397B-A17B-FP8', 'exampaper-check': 'Qwen/Qwen3.5-397B-A17B-FP8', 'exampaper-validate': 'Qwen/Qwen3.5-397B-A17B-FP8', readpictures: 'Qwen/Qwen3.5-397B-A17B-FP8' }
/**
 * Tasks that decide which slides are worth annotating or reading, which keeps admin slides out, and the personal tutor,
 * which has to get its sums right. They get a little thinking.
 */
const THINKS = new Set(['annotate', 'cheatsheet', 'cheatsheet-organize', 'tutor', 'tutor-watch'])

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status = 502,
    /** Every key was rejected (401/403) or out of quota, so retrying the same provider will not help. */
    readonly rejected = false,
  ) {
    super(message)
  }
}

/**
 * Providers to try in order: the chosen one, then OpenRouter's free models if OPENROUTER_API_KEY is
 * set, then the keyless AI. A provider is skipped when its keys are all refused or out of quota.
 */
export function providerChain(env: NodeJS.ProcessEnv = process.env): ProviderConfig[] {
  const chain = [resolveProvider(env)]
  const routerKeys = parseKeys(env.OPENROUTER_API_KEY)
  if (routerKeys.length && !chain.some((p) => p.name === 'openrouter')) chain.push({ ...PRESETS.openrouter, name: 'openrouter', keys: routerKeys })
  if (!chain.some((p) => p.name === 'pollinations')) chain.push(fallbackProvider())
  return chain
}

/** The keyless provider, used when the chosen one refuses our key. */
export function fallbackProvider(): ProviderConfig {
  return { ...PRESETS.pollinations, name: 'pollinations', keys: [] }
}

// Keys that recently ran out of quota or were refused, and when to try them again.
const cooldown = new Map<string, number>()

/** Keys that are ready first. If every key is cooling down, try them all anyway. */
function inOrder(keys: string[]): string[] {
  const now = Date.now()
  const ready = keys.filter((k) => (cooldown.get(k) ?? 0) <= now)
  return ready.length ? ready : keys
}

const isLimit = (r: Response) => r.status === 429 || r.status === 402
/** 401/403, or Google's 400 for a key that is mistyped or was deleted. */
async function isRefused(r: Response): Promise<boolean> {
  if (r.status === 401 || r.status === 403) return true
  if (r.status !== 400) return false
  return /api[ _]?key|auth key/i.test(await r.clone().text().catch(() => ''))
}

/** A daily quota stays empty for hours; a per-minute one refills within a minute. */
async function limitCooldown(r: Response): Promise<number> {
  const text = (await r.clone().text().catch(() => '')).toLowerCase()
  return /per ?day|daily/.test(text) ? 60 * 60_000 : 60_000
}

/**
 * Longest a single request may take. A healthy reply takes 5 to 30 s, but an overloaded model can hang for a
 * minute (measured: 59 s, then a timeout) and use up the whole budget before the other model or key gets a turn.
 */
export const ATTEMPT_MS = 30_000

/** Tasks that run on the model they were measured on, with no backup from another provider (see askJson in handler.ts). */
const PINNED = new Set(['exampaper-plan', 'exampaper-write', 'exampaper-scheme', 'exampaper-check', 'exampaper-latex', 'exampaper-validate', 'cheatsheet-latex', 'polish', 'readpictures'])
export const isPinned = (label: string) => PINNED.has(label)
/** Steps that must come back whole: a reply cut short is an error, not something to repair. */
const STRICT_LENGTH = new Set(['exampaper-plan', 'exampaper-write', 'exampaper-scheme', 'exampaper-check', 'exampaper-latex', 'exampaper-validate', 'cheatsheet-latex', 'polish'])

/**
 * How long one attempt may take. The mark scheme is written on a model that thinks first, and a chunk of it took 26 s
 * when measured on 2026-10-27, too close to the usual 30 s, so it gets longer. The request as a whole still stops at 55 s.
 */
/**
 * The check of a mark scheme runs on the free hosted Qwen, which writes its own working out in full and does about 40 tokens a second:
 * three questions took 27 to 35 s when measured on 2026-10-27, and five took 43 to 62 s, so a request is kept to three and may have nearly
 * all of the 55 s a request is allowed.
 */
export const CHECK_ATTEMPT_MS = 52_000
export const attemptMsFor = (label: string) => (label === 'exampaper-scheme' ? 45_000 : label === 'exampaper-check' || label === 'exampaper-validate' ? CHECK_ATTEMPT_MS : ATTEMPT_MS)
/** How long a model that hung or said it is overloaded is skipped, for every key. */
const OVERLOADED_MS = 2 * 60_000

/** 503 is the host saying the model is overloaded; 504 is a request we gave up on (see `send` below). */
const isOverloaded = (r: Response) => r.status === 503 || r.status === 504

/**
 * Providers that cache the start of a prompt (OpenAI and ELM, from about 1,024 tokens) bill the repeated part at a
 * fraction of the price, but only when requests with the same start reach the same cache. The key is made from the
 * system prompt and the first part of the user prompt, which is the notes for game modes (see buildUserPrompt), so a
 * quiz, flashcards and a summary of the same notes share one cache entry.
 */
export function cacheKeyFor(system: string, user: string): string {
  return `noodle-${createHash('sha256').update(system).update('\0').update(user.slice(0, 2_000)).digest('hex').slice(0, 32)}`
}

/** Providers that turned prompt_cache_key down. They are not sent it again. */
const cacheKeyRefused = new Set<string>()

/** Ask one provider. `attemptMs` caps each request, and `cancel` stops it once another provider has answered. */
export async function chatJson(config: ProviderConfig, system: string, user: string, deadline = Date.now() + 55_000, attemptMs = ATTEMPT_MS, cancel?: AbortSignal, meta: { label?: string; userId?: string; images?: string[]; spend?: { usd: number } } = {}): Promise<string> {
  // Pictures go after the text, as data URLs, in the order given.
  const content = meta.images?.length
    ? [{ type: 'text', text: user }, ...meta.images.map((url) => ({ type: 'image_url', image_url: { url, detail: 'high' } }))]
    : user
  const body: Record<string, unknown> = {
    model: config.model,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content },
    ],
    temperature: 0.6,
  }
  if (config.jsonMode) body.response_format = { type: 'json_object' }
  if (config.tokenParam) body[config.tokenParam] = TOKEN_CAPS[meta.label ?? ''] ?? DEFAULT_TOKEN_CAP
  if (config.cacheKey && !cacheKeyRefused.has(config.name)) body.prompt_cache_key = cacheKeyFor(system, user)
  Object.assign(body, config.extra)

  // A request that hangs past its share of the time comes back as a 504, so it is handled like an overloaded model.
  const send = async (key: string | undefined, model = config.model, overrides: Record<string, unknown> = {}): Promise<Response> => {
    const left = deadline - Date.now()
    if (left < 2_000) return new Response(null, { status: 504 })
    try {
      return await fetch(config.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify({ ...body, model, ...overrides }),
        signal: cancel ? AbortSignal.any([cancel, AbortSignal.timeout(Math.min(attemptMs, left))]) : AbortSignal.timeout(Math.min(attemptMs, left)),
      })
    } catch (err) {
      if (err instanceof Error && err.name === 'TimeoutError') return new Response(null, { status: 504 })
      throw err
    }
  }
  const other = config.fallbackModel && config.fallbackModel !== config.model ? config.fallbackModel : undefined
  const skipMain = (key: string | undefined) =>
    !!other && ((cooldown.get(`overloaded|${config.model}`) ?? 0) > Date.now() || (!!key && (cooldown.get(`${key}|${config.model}`) ?? 0) > Date.now()))

  const keys: (string | undefined)[] = config.keys.length ? inOrder(config.keys) : [undefined]
  let response: Response
  try {
    response = undefined as unknown as Response
    for (const key of keys) {
      // A model that ran out today, or is overloaded, is skipped until it recovers.
      const model = skipMain(key) ? other! : config.model
      response = await send(key, model)
      // A gateway that does not know prompt_cache_key says so; ask again without it, and stop sending it.
      if (response.status === 400 && 'prompt_cache_key' in body && /prompt_cache_key/i.test(await response.clone().text().catch(() => ''))) {
        cacheKeyRefused.add(config.name)
        delete body.prompt_cache_key
        response = await send(key, model)
      }
      // OpenRouter's free router sometimes picks a model that cannot turn reasoning off, and refuses the request.
      if (response.status === 400 && 'reasoning' in body && /reasoning is mandatory/i.test(await response.clone().text().catch(() => ''))) {
        response = await send(key, model, { reasoning: undefined })
      }
      if (isOverloaded(response)) {
        if (other && model !== other) {
          // Overload is the host's, not the key's, so every key skips this model for a while.
          cooldown.set(`overloaded|${config.model}`, Date.now() + OVERLOADED_MS)
          response = await send(key, other)
        } else if (!other && response.status === 503 && deadline - Date.now() > 15_000) {
          // With no other model to try, a short wait usually gets through.
          await new Promise((r) => setTimeout(r, 2_000))
          response = await send(key, model)
        }
      }
      // Each model has its own free allowance, so a steadier one may still have room.
      if (key && other && model !== other && isLimit(response)) {
        cooldown.set(`${key}|${config.model}`, Date.now() + (await limitCooldown(response)))
        response = await send(key, other)
      }
      if (!key) break
      // Out of quota or refused: skip this key for a while and try the next one.
      if (isLimit(response)) cooldown.set(key, Date.now() + (await limitCooldown(response)))
      else if (await isRefused(response)) cooldown.set(key, Date.now() + 10 * 60_000)
      // Each key has its own share of the host, so an overloaded reply on one is worth trying on the next.
      else if (!isOverloaded(response)) break
    }
    // Every key is limited (or the keyless tier is). Wait once and retry.
    if (isLimit(response) && deadline - Date.now() > 25_000) {
      // The keyless tier allows about one request per 15 seconds, so a short wait rarely helps.
      await new Promise((r) => setTimeout(r, config.name === 'pollinations' ? 12_000 : 4_000))
      response = await send(keys[0])
    }
  } catch {
    // Unreachable host: the next provider may still answer.
    throw new ProviderError('Could not reach the AI service.', 502, true)
  }

  if (isOverloaded(response)) {
    // Let the caller move on to the next provider while there is still time.
    if (response.status === 504) throw new ProviderError('The AI is very busy and took too long to answer. Try again in a moment.', 504, true)
    throw new ProviderError('The AI service is busy right now. Wait a moment and try again.', 503, true)
  }

  if (response.status === 429 || response.status === 402) {
    const hint = config.name === 'pollinations' ? ' The free keyless AI allows a few requests per minute; adding a free Gemini key removes this limit.' : ''
    // With keys configured, running out of all of them lets the caller fall back to the keyless AI.
    throw new ProviderError(`The AI service is busy right now. Wait a moment and try again.${hint}`, 429, config.keys.length > 0)
  }
  if (!response.ok) {
    const refused = await isRefused(response)
    // The host's own error text stays in the server log; the browser only gets a short, generic message.
    console.error(`[${config.name}] returned ${response.status}: ${(await response.text().catch(() => '')).slice(0, 300)}`)
    throw new ProviderError(`The AI service returned ${response.status}. Try again in a moment.`, 502, refused)
  }

  let data: {
    model?: string
    choices?: { message?: { content?: string }; finish_reason?: string }[]
    usage?: {
      prompt_tokens?: number
      completion_tokens?: number
      total_tokens?: number
      /** OpenAI, ELM and Gemini report how much of the prompt came from their cache here. */
      prompt_tokens_details?: { cached_tokens?: number }
      completion_tokens_details?: { reasoning_tokens?: number }
    }
  }
  try {
    data = await response.json()
  } catch (err) {
    // The deadline can also strike while the reply is still streaming in.
    const timedOut = err instanceof Error && err.name === 'TimeoutError'
    throw new ProviderError(timedOut ? 'The AI took too long to answer. Try fewer items or shorter notes.' : 'The AI sent back a broken answer.', timedOut ? 504 : 502, timedOut)
  }
  // One line per answered request in the server log (the terminal in dev, Vercel's logs live), and a row in
  // ai_usage for the admin panel.
  const u = data.usage
  if (u) {
    const usage = {
      provider: config.name,
      model: data.model ?? config.model,
      label: meta.label ?? 'other',
      userId: meta.userId,
      prompt: u.prompt_tokens ?? 0,
      cached: u.prompt_tokens_details?.cached_tokens ?? 0,
      completion: u.completion_tokens ?? 0,
      reasoning: u.completion_tokens_details?.reasoning_tokens ?? 0,
      total: u.total_tokens ?? 0,
    }
    console.log(`[ai-usage] provider=${usage.provider} model=${usage.model} label=${usage.label} prompt=${usage.prompt} cached=${usage.cached} completion=${usage.completion} reasoning=${usage.reasoning} total=${usage.total}`)
    // What this request takes from an allowance, added up by the caller, which may make several to answer one question.
    if (meta.spend) meta.spend.usd += chargeUsd(usage.provider, usage.model, usage.prompt, usage.completion, usage.cached)
    await recordUsage(usage)
  }
  // A practice paper step that ran out of room has lost its last items. Trying to use what is left would give a paper
  // with questions or answers missing, so it is refused, and the caller asks for fewer items at a time.
  if (STRICT_LENGTH.has(meta.label ?? '') && data.choices?.[0]?.finish_reason === 'length') throw new ProviderError('The AI ran out of room before it finished.', 422, true)
  const text = data.choices?.[0]?.message?.content
  if (!text) throw new ProviderError('The AI returned an empty answer.')
  return text
}

/**
 * Close a reply the model cut off mid-way (free tiers cap output length). Drops the unfinished
 * trailing item and closes every open bracket, so the complete items before it survive.
 */
export function repairTruncated(text: string): string | null {
  const stack: string[] = []
  let inString = false
  let escaped = false
  let cut: { at: number; stack: string[] } | null = null
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{' || ch === '[') stack.push(ch)
    else if (ch === '}' || ch === ']') {
      stack.pop()
      if (!stack.length) return null // Already complete; nothing to repair.
      // A finished object or array is a safe place to stop.
      cut = { at: i + 1, stack: [...stack] }
    }
  }
  if (!cut) return null
  const closers = cut.stack.reverse().map((c) => (c === '{' ? '}' : ']')).join('')
  return text.slice(0, cut.at) + closers
}

/**
 * LaTeX commands that start with a letter JSON also uses for an escape (\n, \r, \t). A model that forgets to double
 * the backslash in "\\theta" sends "\theta", which JSON reads as a tab and "heta". \b and \f never mean anything in
 * prose, so any command starting with them is LaTeX; for the other three only these whole names are.
 */
const LATEX_N = new Set(['nu', 'ne', 'neq', 'not', 'notin', 'ni', 'nabla', 'nleq', 'ngeq', 'nless', 'ngtr', 'nmid', 'ncong', 'nsim', 'nparallel', 'nrightarrow', 'nleftarrow', 'newline'])
const LATEX_R = new Set(['rho', 'right', 'rangle', 'rightarrow', 'rfloor', 'rceil', 'rm', 'rightharpoonup', 'rVert', 'rbrace', 'rbrack'])
const LATEX_T = new Set(['times', 'theta', 'text', 'textbf', 'textit', 'tau', 'to', 'tan', 'tanh', 'top', 'tfrac', 'tilde', 'therefore', 'triangle', 'tag', 'tiny', 'texttt'])

const BACKSLASH = '\\'

/**
 * Doubles the backslashes in a model's JSON that were meant as LaTeX: "\frac", "\theta", "\(" and the like. Without
 * this "\frac{3}{4}" parses as a form feed and "rac{3}{4}", and "\(" does not parse at all. Real escapes (\n, \",
 * \\, é) are left alone, and so is a correctly doubled "\\frac".
 */
export function fixLatexEscapes(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (ch !== BACKSLASH) {
      out += ch
      continue
    }
    const next = text[i + 1]
    if (next === undefined) {
      out += BACKSLASH + BACKSLASH
    } else if (next === BACKSLASH || next === '"' || next === '/') {
      out += ch + next
      i++
    } else if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) {
      out += text.slice(i, i + 6)
      i += 5
    } else if (/[A-Za-z]/.test(next)) {
      const word = /^[A-Za-z]+/.exec(text.slice(i + 1))![0]
      const latex = next === 'n' ? LATEX_N.has(word) : next === 'r' ? LATEX_R.has(word) : next === 't' ? LATEX_T.has(word) : true
      if (latex) {
        out += BACKSLASH + BACKSLASH + word
        i += word.length
      } else {
        out += ch + next
        i++
      }
    } else {
      // "\(", "\,", "\{" and so on are not JSON escapes, so the backslash is the LaTeX's own.
      out += BACKSLASH + BACKSLASH
    }
  }
  return out
}

/** Pull a JSON object out of a model reply that may include code fences or chatter. */
export function extractJson(raw: string): unknown {
  const text = fixLatexEscapes(raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim())
  const start = text.indexOf('{')
  if (start === -1) throw new ProviderError('The AI answer was not valid JSON.')
  const end = text.lastIndexOf('}')
  const candidates = [
    end > start ? text.slice(start, end + 1) : '',
    // Common model slip: trailing commas before a closing bracket.
    end > start ? text.slice(start, end + 1).replace(/,\s*([}\]])/g, '$1') : '',
    repairTruncated(text.slice(start)) ?? '',
  ]
  for (const candidate of candidates) {
    if (!candidate) continue
    try {
      return JSON.parse(candidate)
    } catch {
      // Try the next repair.
    }
  }
  throw new ProviderError('The AI answer was not valid JSON.')
}
