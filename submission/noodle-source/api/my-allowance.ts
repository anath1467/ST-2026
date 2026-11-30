import { handleMyAllowance } from '../server/allowance.js'

export function GET(request: Request) {
  return handleMyAllowance(request)
}
