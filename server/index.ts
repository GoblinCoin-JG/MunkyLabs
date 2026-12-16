import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'
import { loadEnv } from 'vite'
import { readRequest } from '../src/ai/validate.ts'
import { readCartridgeRequest } from '../src/ai/cartridge.ts'
import { ask, Failure, illustrate, type Backend } from './openai.ts'
import { makeCartridge } from './cartridge.ts'

const loopback = new Set(['127.0.0.1', '::ffff:127.0.0.1', '::1', '[::1]', 'localhost'])

/**
 * Local, single-creator API. Never grant a nonlocal caller access to a server key unless
 * the operator explicitly supplies a private origin behind an authenticated reverse proxy.
 * Do not trust client-provided X-Forwarded-* headers.
 */
function trusted(req: IncomingMessage, origin?: string) {
  try {
    const host = req.headers.host
    if (!host) return false
    const url = new URL('http://' + host)
    const local = loopback.has(req.socket.remoteAddress ?? '') && loopback.has(url.hostname)
    const expected = local ? url.origin : origin
    if (!expected) return false
    if (!local && (!expected.startsWith('https://') || new URL(expected).host !== host)) return false
    if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') return false
    // Same-origin GET usually omits Origin; an action always requires it.
    return (
      req.headers['x-munkylabs'] === 'studio' &&
      (req.headers.origin === expected || (req.method === 'GET' && !req.headers.origin))
    )
  } catch {
    return false
  }
}

async function body(req: IncomingMessage, limit: number) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] ?? '')) {
    throw new Failure(415, 'Expected studio JSON.')
  }
  const chunks: Buffer[] = []
  let size = 0
  const tooLarge = new Failure(413, 'Request too large. Shorten the brief or use a smaller attachment.')
  if (Number(req.headers['content-length']) > limit) throw tooLarge
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw tooLarge
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new Failure(400, 'Invalid studio request.')
  }
}

export function studioAPI(backend: Backend) {
  // A small global rolling budget is intentional for this single-user development server.
  const limits = {
    chat: { count: 20, size: 7300000 },
    image: { count: 4, size: 20000 },
    cartridge: { count: 3, size: 300000 },
  }
  const starts: Record<keyof typeof limits, number[]> = { chat: [], image: [], cartridge: [] }
  let active = 0
  return async function api(req: IncomingMessage, res: ServerResponse, next: () => void) {
    const path = req.url?.split('?')[0] ?? ''
    if (!path.startsWith('/api/studio/')) return next()
    res.setHeader('Content-Type', 'application/json; charset=utf-8')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    const send = (status: number, data: unknown) => {
      res.statusCode = status
      res.end(JSON.stringify(data))
    }
    const route = path.slice('/api/studio/'.length)
    const authorized = trusted(req, backend.privateOrigin)
    const enabled = authorized && Boolean(backend.apiKey.trim())
    if (route === 'status' && req.method === 'GET') {
      return send(
        200,
        enabled
          ? { available: true, model: backend.model }
          : {
              available: false,
              reason: authorized
                ? 'Set OPENAI_API_KEY on the studio server and restart it to connect Codex.'
                : 'A private studio origin is required for live AI.',
            },
      )
    }
    if (route !== 'chat' && route !== 'image' && route !== 'cartridge')
      return send(404, { error: 'Unknown studio route.' })
    if (req.method !== 'POST') return send(405, { error: 'Expected POST.' })
    if (!authorized) return send(403, { error: 'Use this studio from its trusted origin.' })
    if (!enabled) return send(503, { error: 'Set OPENAI_API_KEY on the studio server first.' })
    const now = Date.now()
    const recent = starts[route].filter((time) => time > now - 60000)
    if (active >= 3 || recent.length >= limits[route].count) {
      return send(429, { error: 'Studio request limit reached. Try again in a minute.' })
    }
    starts[route] = [...recent, now]
    active++
    const controller = new AbortController()
    res.on('close', () => controller.abort())
    try {
      const payload = await body(req, limits[route].size)
      if (route === 'cartridge') {
        const input = readCartridgeRequest(payload)
        if (!input)
          throw new Failure(
            400,
            'Check the selected prototype, project context and request length (1–6,000 characters).',
          )
        return send(200, await makeCartridge(backend, input, controller.signal))
      }
      if (route === 'chat') {
        const input = readRequest(payload)
        if (!input)
          throw new Failure(
            400,
            'Check project settings, prompt length (6,000 characters), and image format (PNG, JPEG, WebP).',
          )
        return send(200, await ask(backend, input, controller.signal))
      }
      const prompt = typeof payload?.prompt === 'string' ? payload.prompt.trim() : ''
      if (!prompt || prompt.length > 4000) throw new Failure(400, 'Describe your image in 1–4,000 characters.')
      return send(200, { image: await illustrate(backend, prompt, controller.signal) })
    } catch (error) {
      if (error instanceof Failure) send(error.status, { error: error.message })
      else send(502, { error: 'Unable to complete this studio request. No changes were made.' })
    } finally {
      active--
    }
  }
}

export function studioAI(): Plugin {
  let api: ReturnType<typeof studioAPI>
  return {
    name: 'munkylabs-ai',
    apply: 'serve',
    configResolved(config) {
      const env = loadEnv(config.mode, config.root, ['OPENAI_', 'MUNKYLABS_'])
      api = studioAPI({
        apiKey: env.OPENAI_API_KEY || '',
        model: env.OPENAI_CODEX_MODEL || 'gpt-5-codex',
        imageModel: env.OPENAI_IMAGE_MODEL || 'gpt-image-1',
        privateOrigin: env.MUNKYLABS_ORIGIN,
        fetch,
      })
    },
    configureServer(server) {
      server.middlewares.use(api)
    },
    configurePreviewServer(server) {
      server.middlewares.use(api)
    },
  }
}
