import { PRICES, USD_PER_GBP } from '../../server/pricing'

// What one cheat sheet costs, for the warning before a second one in a day. Measured on 2026-10-15 by making a
// sheet from a 57 slide deck (27,600 characters): 7,203 tokens in and 5,797 out across 2 requests, 7.8p. A 1000
// slide course comes out near the £1.40 the user guide quotes, so the cost is taken as proportional to the text.
const TOKENS_IN_PER_CHAR = 7_203 / 27_600
const TOKENS_OUT_PER_CHAR = 5_797 / 27_600
/** Cheat sheets run on this model on ELM (see ELM_TASK_MODELS in server/provider.ts). */
const MODEL = 'gpt-5.6-terra'

/** About what a sheet made from `chars` characters of course text will take from the AI allowance, in pounds. */
export function estimateSheetGbp(chars: number): number {
  const price = PRICES[MODEL]
  const usd = (chars * TOKENS_IN_PER_CHAR * price.input + chars * TOKENS_OUT_PER_CHAR * price.output) / 1_000_000
  return usd / USD_PER_GBP
}

/** "3p" under a pound (never below 1p), "£1.40" above. */
export function formatGbp(gbp: number): string {
  if (gbp < 1) return `${Math.max(1, Math.round(gbp * 100))}p`
  return `£${gbp.toFixed(2)}`
}
