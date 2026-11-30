import { handleAdminUsage } from '../server/admin.js'

export function GET(request: Request) {
  return handleAdminUsage(request)
}

export function POST(request: Request) {
  return handleAdminUsage(request)
}
