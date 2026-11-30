// What GET /api/my-allowance sends to the home page.

/** `enabled` is false when there is nothing to count: no cloud, no service key, or no account. */
export type AllowanceStatus =
  | { enabled: false }
  | {
      enabled: true
      /** The admin account and accounts on the 'unlimited-ai' list have no limit. */
      unlimited: boolean
      limitGbp: number
      usedGbp: number
      remainingGbp: number
      /** A guest's allowance is shared with every other guest seen on the same network. */
      guest: boolean
    }
