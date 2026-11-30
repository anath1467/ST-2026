// What GET /api/admin-usage sends to the admin panel.

export type PriceKind = 'priced' | 'free' | 'hosted' | 'unknown'

export interface UsageByModel {
  provider: string
  model: string
  requests: number
  prompt: number
  completion: number
  reasoning: number
  total: number
  /** Estimated dollars at OpenAI list prices; null when the model has no such price. */
  costUsd: number | null
  priceKind: PriceKind
}

/** One feature: a game mode, 'teach', 'annotate', 'cheatsheet' (its reading and sorting steps together) and so on. */
export interface UsageTask {
  label: string
  requests: number
  total: number
  /** Estimated dollars for the priced part of this usage. */
  costUsd: number
  /** Tokens that have no OpenAI price (University hosted or unlisted models), so are not in costUsd. */
  unpricedTokens: number
}

export interface UsageByUser {
  /** Null for requests saved before people were tracked. */
  userId: string | null
  name: string
  requests: number
  total: number
  costUsd: number
  unpricedTokens: number
  /** Everything this account has been charged since tracking began, in dollars. */
  allTimeUsd: number | null
  /** What it has been charged since the admin last reset it, or in all, which is what the allowance counts. */
  usedUsd: number | null
  /** Their own limit in pounds, if the admin has set one. Null means the default applies. */
  limitGbp: number | null
  /** When the admin last started their count again, if they have. */
  resetAt: string | null
  /** What this person's tokens went on, most expensive first. */
  tasks: UsageTask[]
}

export interface UsageByDay {
  /** YYYY-MM-DD, UTC. */
  day: string
  requests: number
  total: number
  costUsd: number
}

export interface UsageRecent {
  at: string
  provider: string
  model: string
  label: string
  /** Who asked, when known. */
  name: string | null
  prompt: number
  completion: number
  reasoning: number
  total: number
  /** What this one request cost at list price, or null when its model has no price set. */
  costUsd: number | null
  priceKind: UsageByModel['priceKind']
}

/** One page of the request history, from GET /api/admin-usage?view=requests. */
export interface AdminRequests {
  page: number
  pageSize: number
  /** Requests matching the filters, across all pages. */
  count: number
  rows: UsageRecent[]
}

/** Someone who used the AI in the period, for the person picker. */
export interface UsagePerson {
  userId: string
  name: string
  costUsd: number
}

export interface AdminUsage {
  days: number
  /** The person everything below is narrowed to, or null for everyone. */
  filterUserId: string | null
  /** Everyone with usage in the period, whoever is picked. */
  people: UsagePerson[]
  /** The provider and model new requests go to right now. */
  current: { provider: string; model: string }
  /** False when SUPABASE_SERVICE_ROLE_KEY is not set, so tokens are not being saved. */
  recording: boolean
  /** What each ordinary account may use. The admin and listed accounts are exempt. */
  limits: { perAccountGbp: number; perAccountUsd: number; usdPerGbp: number; dailyRequests: number }
  totals: { requests: number; prompt: number; completion: number; reasoning: number; total: number; costUsd: number; unpricedTokens: number }
  byModel: UsageByModel[]
  byTask: UsageTask[]
  byUser: UsageByUser[]
  byDay: UsageByDay[]
  recent: UsageRecent[]
}
