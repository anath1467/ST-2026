import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { handleAdminUsage } from './server/admin.js'
import { handleMyAllowance } from './server/allowance.js'
import { handleGenerateRequest } from './server/handler.js'

// Serves /api/generate, /api/admin-usage and /api/my-allowance during `npm run dev`, using the same code as the Vercel functions.
function devApi(env: Record<string, string>): Plugin {
  return {
    name: 'noodle-dev-api',
    configureServer(server) {
      Object.assign(process.env, env)
      const serve = (path: string, handle: (request: Request) => Promise<Response>) => server.middlewares.use(path, async (req, res) => {
        const chunks: Buffer[] = []
        for await (const chunk of req) chunks.push(chunk as Buffer)
        const headers: Record<string, string> = { 'content-type': req.headers['content-type'] ?? 'application/json' }
        if (typeof req.headers.authorization === 'string') headers.authorization = req.headers.authorization
        const request = new Request(`http://localhost${path}`, {
          method: req.method,
          headers,
          body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
        })
        const response = await handle(request)
        res.statusCode = response.status
        res.setHeader('content-type', 'application/json')
        res.end(await response.text())
      })
      serve('/api/generate', handleGenerateRequest)
      serve('/api/admin-usage', handleAdminUsage)
      serve('/api/my-allowance', handleMyAllowance)
    },
  }
}

const AUDIO = /\.(mp3|m4a|ogg|oga|wav|flac|aac)$/i
const IMAGE = /\.(jpe?g|png|webp|avif)$/i

/** The audio files dropped into public/music, in name order, each with its cover picture if one sits beside it with the same name. */
function musicFiles(root: string): (string | { file: string; cover: string })[] {
  try {
    const all = readdirSync(join(root, 'public', 'music'))
    const covers = new Map(all.filter((f) => IMAGE.test(f)).map((f) => [f.replace(/\.[^.]+$/, '').toLowerCase(), f]))
    return all
      .filter((f) => AUDIO.test(f))
      .sort((a, b) => a.localeCompare(b))
      .map((file) => {
        const cover = covers.get(file.replace(/\.[^.]+$/, '').toLowerCase())
        return cover ? { file, cover } : file
      })
  } catch {
    return []
  }
}

// Serves /music/playlist.json (and writes it into the build) so the music player finds every file
// in public/music without a list to keep up to date by hand.
function musicList(): Plugin {
  let root = process.cwd()
  return {
    name: 'noodle-music-list',
    configResolved(config) {
      root = config.root
    },
    configureServer(server) {
      server.middlewares.use('/music/playlist.json', (_req, res) => {
        res.setHeader('content-type', 'application/json')
        res.setHeader('cache-control', 'no-cache')
        res.end(JSON.stringify(musicFiles(root)))
      })
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'music/playlist.json', source: JSON.stringify(musicFiles(root)) })
    },
  }
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  return {
    plugins: [react(), tailwindcss(), devApi(env), musicList()],
    worker: { format: 'es' },
    build: { chunkSizeWarningLimit: 1200 },
  }
})
