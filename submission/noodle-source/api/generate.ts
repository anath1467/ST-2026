import { handleGenerateRequest } from '../server/handler.js'

export function POST(request: Request) {
  return handleGenerateRequest(request)
}
