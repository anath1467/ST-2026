// /api/my-allowance: how much of its AI allowance the signed in account has left, for the home page.
// The numbers are the ones checkAllowance() refuses on, so what a player sees is what will actually happen.
import type { AllowanceStatus } from '../shared/allowance.js'
import { featureAllowed, sessionUser } from './guard.js'
import { GUEST_LIMIT_GBP, allowanceLimits, loadBudget, usageRecordingOn } from './usage.js'

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}

export async function handleMyAllowance(request: Request, env: NodeJS.ProcessEnv = process.env): Promise<Response> {
  if (request.method !== 'GET') return json({ error: 'Use GET.' }, 405)
  const off: AllowanceStatus = { enabled: false }
  if (!usageRecordingOn(env)) return json(off)
  const userId = await sessionUser(request, env)
  if (!userId) return json(off)

  const limits = allowanceLimits(env)
  const budget = await loadBudget(userId, env)
  if (!budget) return json(off)
  const unlimited = !budget.guest && ((await featureAllowed(request, 'admin', env)) || (await featureAllowed(request, 'unlimited-ai', env)))

  const limitGbp = budget.guest ? GUEST_LIMIT_GBP : budget.limitGbp ?? limits.limitGbp
  const usedGbp = budget.costUsd / limits.usdPerGbp
  const status: AllowanceStatus = {
    enabled: true,
    unlimited,
    limitGbp,
    usedGbp,
    remainingGbp: Math.max(0, limitGbp - usedGbp),
    guest: budget.guest,
  }
  return json(status)
}
