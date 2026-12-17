import type { IncomingMessage, ServerResponse } from 'node:http'
import { homedir } from 'node:os'
import { isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { Plugin } from 'vite'
import { loadEnv } from 'vite'
import { readRequest } from '../src/ai/validate.ts'
import { readCartridgeRequest } from '../src/ai/cartridge.ts'
import { ask, Failure, illustrate, type Backend } from './openai.ts'
import { effortFor, isEffort, isModel, validPreference, type CodexCatalog } from '../src/ai/codexModels.ts'
import { localCodex } from './codex.ts'
import { proposeFeel } from './feel.ts'
import { planProject } from './onboarding.ts'
import { draftEditor } from './editorDraft.ts'
import { proposeIdeas } from './ideas.ts'
import { reviewDesign } from './design.ts'
import { proposeCheck } from './checks.ts'
import { makeCartridge } from './cartridge.ts'
import { Generations } from './generations.ts'
import { isTicket, validCount, validIdeas } from '../src/ai/passes.ts'
import { WorkspaceStore } from './workspaces.ts'
import type { WorkspaceRequest } from '../src/workspaces/types.ts'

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

export function studioAPI(base: Backend, workspaces?: WorkspaceStore) {
  let catalog: CodexCatalog | undefined
  async function checkCodex() {
    catalog = undefined
    catalog = (await base.codex?.check()) || undefined
    return catalog
  }

  // Bind one validated pair to this request, including every pass in a queued run.
  async function forRequest(req: IncomingMessage): Promise<Backend> {
    const codex = base.codex
    const model = req.headers['x-munkylabs-model']
    const effort = req.headers['x-munkylabs-effort']
    const automatic = model === undefined && effort === undefined
    if (!codex || (automatic && !catalog)) return base
    if ((model !== undefined && !isModel(model)) || (effort !== undefined && !isEffort(effort)))
      throw new Failure(400, 'Check the Codex model and effort.')
    const choice = { model, effort }
    const available = catalog || (await checkCodex())
    if (!available || !validPreference(available, choice))
      throw new Failure(
        422,
        'That model or effort is unavailable. Open Codex connection and refresh your choices.',
      )
    return {
      ...base,
      codex: {
        check: () => codex.check(),
        run(task, signal) {
          const level = effortFor(available, choice, task.effort)
          if (automatic && (!task.effort || level === task.effort)) return codex.run(task, signal)
          const longer = level && !['none', 'minimal', 'low', 'medium'].includes(level)
          return codex.run(
            {
              ...task,
              model: automatic ? undefined : model || available.model,
              effort: level,
              timeout: longer ? Math.max(task.timeout, 600000) : task.timeout,
            },
            signal,
          )
        },
      },
    }
  }
  // A small global rolling budget is intentional for this single-user development server.
  const limits = {
    chat: { count: 20, size: 7300000 },
    design: { count: 5, size: 300000 },
    feel: { count: 5, size: 1250000 },
    ideas: { count: 5, size: 1250000 },
    onboarding: { count: 8, size: 200000 },
    editor: { count: 5, size: 250000 },
    playtest: { count: 6, size: 1100000 },
    image: { count: 4, size: 20000 },
    // One annotated screenshot plus the previous source and bounded project context.
    cartridge: { count: 3, size: 8000000 },
  }
  const starts: Record<keyof typeof limits, number[]> = {
    chat: [],
    image: [],
    cartridge: [],
    playtest: [],
    design: [],
    feel: [],
    ideas: [],
    onboarding: [],
    editor: [],
  }
  const queue = workspaces && base.codex ? new Generations(workspaces.root) : undefined
  let active = 0
  function reserve(route: keyof typeof limits, count = 1) {
    const now = Date.now()
    const recent = starts[route].filter((time) => time > now - 60000)
    if (active >= 3 || recent.length + count > limits[route].count) return false
    starts[route] = [...recent, ...Array<number>(count).fill(now)]
    active++
    return true
  }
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
    // A personal login is never shared with private proxies or forwarded clients.
    const forwarded = Object.keys(req.headers).some(
      (name) => name === 'forwarded' || name === 'x-real-ip' || name.startsWith('x-forwarded-'),
    )
    if (route === 'workspaces') {
      if (forwarded || !trusted(req)) return send(403, { error: 'Open the studio directly on localhost.' })
      if (!workspaces) return send(200, { disabled: true })
      try {
        if (req.method === 'GET') return send(200, await workspaces.list())
        if (req.method !== 'POST') return send(405, { error: 'Expected a workspace request.' })
        const input = await body(req, 101 * 1024 * 1024)
        return send(200, await workspaces.request(input as WorkspaceRequest))
      } catch (error) {
        if (error instanceof Failure) return send(error.status, { error: error.message })
        return send(500, { error: 'Could not access the workspace. Check the disk and folder permissions.' })
      }
    }
    const authorized = base.codex ? !forwarded && trusted(req) : trusted(req, base.privateOrigin)
    const keyAvailable = Boolean(base.apiKey.trim())
    const reason = !authorized
      ? 'Open MunkyLabs on localhost to connect to Codex.'
      : 'Live AI is disabled on this studio server.'
    if (route === 'status' && req.method === 'GET') {
      if (authorized && base.codex) {
        try {
          const available = await checkCodex()
          return send(200, {
            available: true,
            provider: 'codex',
            ...(available ? { catalog: available, model: available.model } : {}),
            ...(queue ? { background: true } : {}),
          })
        } catch (error) {
          return send(200, {
            available: false,
            provider: 'local',
            reason: error instanceof Failure ? error.message : 'Could not check the local Codex login.',
          })
        }
      }
      if (authorized && keyAvailable) return send(200, { available: true, provider: 'api', model: base.model })
      return send(200, { available: false, provider: 'local', reason })
    }
    if (route === 'jobs') {
      if (req.method !== 'POST') return send(405, { error: 'Expected POST.' })
      if (forwarded || !trusted(req))
        return send(403, { error: 'Background generation runs directly on localhost.' })
      if (!queue)
        return send(503, { error: 'Background generation needs the local Codex studio and project folders.' })
      try {
        const payload = await body(req, limits.cartridge.size)
        const { action, id } = payload || {}
        if (!isTicket(id)) throw new Failure(400, 'Invalid generation ticket.')
        if (action === 'status') return send(200, await queue.status(id))
        if (action === 'stop') return send(200, await queue.stop(id))
        if (action === 'forget') {
          await queue.forget(id)
          return send(200, { removed: true })
        }
        const { total, offset, ideas } = payload
        const input = action === 'start' && readCartridgeRequest(payload.request)
        if (!input || !validCount(total, offset) || (offset !== 0 && !input.previous))
          throw new Failure(400, 'Check the source, request and number of passes.')
        if (
          ideas !== undefined &&
          (!validIdeas(ideas, total) || !input.previous || input.kind !== 'game' || input.mission)
        )
          throw new Failure(400, 'Choose two or three different approaches for a saved game.')
        const backend = await forRequest(req)
        if (!reserve('cartridge', total - offset))
          throw new Failure(429, 'Too many passes requested. Wait a minute or choose fewer passes.')
        // The accepted run has its own lifetime. Closing an HTTP response
        // must not terminate it. Only stop or discard cancels the CLI.
        let started
        try {
          started = await queue.start(
            id,
            input,
            total,
            offset,
            () => {
              active--
            },
            backend,
            ideas,
          )
        } catch (e) {
          active--
          throw e
        }
        return send(202, started)
      } catch (e) {
        if (e instanceof Failure) return send(e.status, { error: e.message })
        return send(500, { error: 'Could not access the local preview cache. Check the workspace folder.' })
      }
    }
    if (
      route !== 'chat' &&
      route !== 'image' &&
      route !== 'cartridge' &&
      route !== 'playtest' &&
      route !== 'design' &&
      route !== 'feel' &&
      route !== 'onboarding' &&
      route !== 'editor' &&
      route !== 'ideas'
    )
      return send(404, { error: 'Unknown studio route.' })
    if (req.method !== 'POST') return send(405, { error: 'Expected POST.' })
    if (!authorized) return send(403, { error: 'Use this studio from its trusted origin.' })
    if (!base.codex && !keyAvailable) return send(503, { error: reason })
    if (!reserve(route)) {
      return send(429, { error: 'Studio request limit reached. Try again in a minute.' })
    }
    const controller = new AbortController()
    res.on('close', () => controller.abort())
    try {
      const payload = await body(req, limits[route].size)
      const backend = await forRequest(req)
      if (route === 'feel') return send(200, await proposeFeel(backend, payload, controller.signal))
      if (route === 'onboarding') return send(200, await planProject(backend, payload, controller.signal))
      if (route === 'editor') return send(200, await draftEditor(backend, payload, controller.signal))
      if (route === 'ideas') return send(200, await proposeIdeas(backend, payload, controller.signal))
      if (route === 'design') return send(200, await reviewDesign(backend, payload, controller.signal))
      if (route === 'playtest') return send(200, await proposeCheck(backend, payload, controller.signal))
      if (route === 'cartridge') {
        const input = readCartridgeRequest(payload)
        if (!input)
          throw new Failure(
            400,
            'Check the selected source, request length (1–6,000 characters) and image (PNG, JPEG or WebP under 5 MB).',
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

// Select once at server startup. A failed login must never fall through to a paid API request.
export function studioBackend(env: Record<string, string>, cloud: boolean): Backend {
  const apiKey = env.OPENAI_API_KEY?.trim() || ''
  const provider = env.MUNKYLABS_AI || (apiKey ? 'api' : 'codex')
  if (!['api', 'codex', 'local'].includes(provider))
    throw new Error('Choose codex, api, or local for MUNKYLABS_AI.')
  return {
    apiKey: provider === 'api' ? apiKey : '',
    codex: provider === 'codex' && !cloud ? localCodex() : undefined,
    model: env.OPENAI_CODEX_MODEL || 'gpt-5-codex',
    imageModel: env.OPENAI_IMAGE_MODEL || 'gpt-image-1',
    privateOrigin: env.MUNKYLABS_ORIGIN,
    fetch,
  }
}

export function studioAI(): Plugin {
  let api: ReturnType<typeof studioAPI>
  return {
    name: 'munkylabs-ai',
    apply: 'serve',
    configResolved(config) {
      const env = loadEnv(config.mode, config.root, ['OPENAI_', 'MUNKYLABS_'])
      if (config.mode === 'codex') env.MUNKYLABS_AI = 'codex'
      const location = resolve(env.MUNKYLABS_WORKSPACES || join(homedir(), 'MunkyLabs', 'Projects'))
      const inside = relative(config.root, location)
      const disabled = env.MUNKYLABS_WORKSPACES === 'off'
      if (!disabled && !isAbsolute(inside) && inside !== '..' && !inside.startsWith('..' + sep))
        throw Error('Choose a MUNKYLABS_WORKSPACES folder outside the studio source tree.')
      api = studioAPI(
        studioBackend(env, Boolean(process.env.CODEX_ENVIRONMENT_ID)),
        disabled ? undefined : new WorkspaceStore(location, config.publicDir),
      )
    },
    configureServer(server) {
      server.middlewares.use(api)
    },
    configurePreviewServer(server) {
      server.middlewares.use(api)
    },
  }
}
