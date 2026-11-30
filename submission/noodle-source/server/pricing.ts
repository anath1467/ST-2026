// What a request would cost at OpenAI's list prices, in US dollars per million tokens. The admin panel uses this
// for its estimate; the amount ELM actually charges comes from ELM's own /costs endpoint and is shown beside it.
//
// These figures were gathered on 2026-10-15 from third-party price trackers, not from OpenAI's own page, so check
// them at https://platform.openai.com/docs/pricing and edit this table when they change. Cached-input discounts
// count towards an account's allowance (see chargeUsd) but not the admin panel's estimate, which only has the
// stored token totals. Long-context surcharges are not modelled, so a real bill can differ a little.

export interface Price {
  /** USD per 1M prompt tokens. */
  input: number
  /** USD per 1M completion tokens (reasoning tokens are already counted inside these). */
  output: number
}

export const PRICES: Record<string, Price> = {
  'gpt-5.6-sol': { input: 5, output: 30 },
  // One tracker listed Terra at 2 / 12; most list 2.50 / 15.
  'gpt-5.6-terra': { input: 2.5, output: 15 },
  'gpt-5.6-luna': { input: 1, output: 6 },
  'gpt-5.5': { input: 5, output: 30 },
  'gpt-5.4': { input: 2.5, output: 15 },
  'gpt-5.4-mini': { input: 0.75, output: 4.5 },
  'gpt-5.4-nano': { input: 0.2, output: 1.25 },
  'gpt-5.2': { input: 1.75, output: 14 },
  'gpt-5.1': { input: 1.25, output: 10 },
  'gpt-5-mini': { input: 0.25, output: 2 },
  'gpt-5-nano': { input: 0.05, output: 0.4 },
  'gpt-4.1': { input: 2, output: 8 },
  'gpt-4.1-mini': { input: 0.4, output: 1.6 },
  'gpt-4.1-nano': { input: 0.1, output: 0.4 },
  'gpt-4o': { input: 2.5, output: 10 },
  'gpt-4o-mini': { input: 0.15, output: 0.6 },
}

export type PriceInfo =
  | { kind: 'priced'; price: Price }
  /** Free hosts such as the keyless Pollinations AI. */
  | { kind: 'free' }
  /** University-hosted models (their ids have a "/"): ELM bills these itself, so there is no OpenAI price. */
  | { kind: 'hosted' }
  | { kind: 'unknown' }

/** The price for a model id. A dated id such as gpt-5.4-mini-2026-03-01 uses the longest listed name it starts with. */
export function priceFor(provider: string, model: string): PriceInfo {
  if (provider === 'pollinations') return { kind: 'free' }
  if (model.includes('/')) return { kind: 'hosted' }
  const exact = PRICES[model]
  if (exact) return { kind: 'priced', price: exact }
  const key = Object.keys(PRICES)
    .filter((k) => model.startsWith(`${k}-`))
    .sort((a, b) => b.length - a.length)[0]
  return key ? { kind: 'priced', price: PRICES[key] } : { kind: 'unknown' }
}

/** Roughly how many US dollars a pound buys. Allowances are set in pounds; prices above are in dollars. */
export const USD_PER_GBP = 1.35

/**
 * A stand-in price for models with no OpenAI price that are not free (unlisted ones, or hosted ones on a provider that
 * bills for them), so that an account's allowance still counts what they use. The admin panel's cost estimate leaves
 * these out instead. The University-hosted models on ELM (Qwen, Mistral, Llama, EuroLLM) are free, and cost nothing.
 */
const ASSUMED: Price = { input: 1, output: 5 }

/**
 * What OpenAI bills prompt tokens it served from its prompt cache, as a share of the normal input price (checked
 * against OpenAI's pricing page, which lists cached input at a tenth for GPT-5 models, a quarter for GPT-4.1 and
 * half for GPT-4o). Models with no OpenAI price get no discount, so an allowance never undercounts.
 */
export function cachedShare(provider: string, model: string): number {
  if (priceFor(provider, model).kind !== 'priced') return 1
  if (/^gpt-5/.test(model)) return 0.1
  if (/^gpt-4\.1/.test(model)) return 0.25
  if (/^gpt-4o/.test(model)) return 0.5
  return 1
}

/**
 * Dollars charged against an account's allowance for these tokens. Never null, unlike estimateUsd. `cached` is how many
 * of the prompt tokens the provider served from its prompt cache, which are billed at a lower rate.
 */
export function chargeUsd(provider: string, model: string, prompt: number, completion: number, cached = 0): number {
  const info = priceFor(provider, model)
  if (info.kind === 'free') return 0
  // ELM bills nothing for the models the University hosts (their ids have a "/"), so they take nothing from an allowance.
  if (info.kind === 'hosted' && provider === 'elm') return 0
  const price = info.kind === 'priced' ? info.price : ASSUMED
  const hit = Math.min(Math.max(cached, 0), prompt)
  const inputTokens = prompt - hit + hit * cachedShare(provider, model)
  return (inputTokens * price.input + completion * price.output) / 1_000_000
}

/** Dollars for these tokens, or null when the model has no OpenAI price (hosted or unlisted). */
export function estimateUsd(provider: string, model: string, prompt: number, completion: number): number | null {
  const info = priceFor(provider, model)
  if (info.kind === 'free') return 0
  if (info.kind !== 'priced') return null
  return (prompt * info.price.input + completion * info.price.output) / 1_000_000
}
