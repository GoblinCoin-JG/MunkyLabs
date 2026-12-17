import { spawn } from 'node:child_process'
import { mkdtemp, rmdir } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import type { CodexCatalog } from '../src/ai/codexModels.ts'
import { readCatalog } from './codexModels.ts'
import { Failure } from './openai.ts'

export type CodexTask = {
  instructions: string
  text: string
  image?: string
  generateImage?: boolean
  model?: string
  effort?: string
  timeout: number
}

export type LocalCodex = {
  check(): Promise<CodexCatalog | void>
  run(task: CodexTask, signal: AbortSignal): Promise<string>
}

function unavailable() {
  return new Failure(
    503,
    'Could not start Codex. Run npm ci and check npx codex login status in the project folder.',
  )
}

function signIn() {
  return new Failure(
    503,
    'Run npx codex login in the project folder, sign in with ChatGPT, then check the connection again.',
  )
}

function turnFailure(code: unknown) {
  if (code === 'unauthorized') return signIn()
  if (code === 'usageLimitExceeded' || code === 'rateLimitExceeded' || code === 'sessionBudgetExceeded') {
    return new Failure(429, 'Your Codex usage limit was reached. Check your plan or try again later.')
  }
  return new Failure(
    502,
    'Codex could not finish this request. Check your connection and Codex access, then try again.',
  )
}

// This server needs the CLI's login and model, never its development tools.
// Start in an empty directory and disable integrations before creating any thread.
function options(images: boolean) {
  const disabled = [
    'shell_tool',
    'shell_snapshot',
    'unified_exec',
    'view_image',
    'multi_agent',
    'apps',
    'plugins',
    'hooks',
    'browser_use',
    'computer_use',
    'memories',
    'goals',
    'omit_app_server_notification_media',
    'code_mode',
  ]
  return [
    'app-server',
    '--stdio',
    ...[
      ...disabled.map((name) => 'features.' + name + '=false'),
      'features.skip_host_skill_discovery=true',
      'features.image_generation=' + images,
      'model_provider="openai"',
      'web_search="disabled"',
      'project_doc_max_bytes=0',
      'notify=[]',
      'check_for_update_on_startup=false',
    ].flatMap((value) => ['-c', value]),
  ]
}

function cliEnvironment() {
  // Let Codex deal with its own credential store. Don't pass the API key, custom
  // request endpoints, or other project secrets through the subprocess environment.
  const allowed =
    /^(HOME|USER|PATH|TMP|TEMP|TMPDIR|LANG|LC_ALL|CODEX_HOME|USERPROFILE|LOCALAPPDATA|APPDATA|SYSTEMROOT|HOMEDRIVE|HOMEPATH|PROGRAMDATA|XDG_CONFIG_HOME|XDG_RUNTIME_DIR|DBUS_SESSION_BUS_ADDRESS|HTTPS?_PROXY|NO_PROXY|SSL_CERT_FILE|SSL_CERT_DIR)$/i
  return Object.fromEntries(Object.entries(process.env).filter(([name]) => allowed.test(name)))
}

/** One private stdio connection per request. No shared conversations or browser-facing CLI transport. */
function session(cli: string): Promise<CodexCatalog>
function session(cli: string, task: CodexTask, signal: AbortSignal): Promise<string>
async function session(cli: string, task?: CodexTask, signal?: AbortSignal): Promise<CodexCatalog | string> {
  signal?.throwIfAborted()
  const cwd = await mkdtemp(join(tmpdir(), 'munkylabs-'))
  const timeout = AbortSignal.timeout(task?.timeout ?? 18000)
  const stop = signal ? AbortSignal.any([signal, timeout]) : timeout
  const child = spawn(process.execPath, [cli, ...options(!!task?.generateImage)], {
    cwd,
    env: cliEnvironment(),
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  })
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    lines.close()
    child.stdin.end()
    child.kill()
  }
  child.on('error', close)
  child.stdin.on('error', close)
  stop.addEventListener('abort', close, { once: true })
  let bytes = 0
  child.stdout.on('data', (chunk: Buffer) => {
    bytes += chunk.length
    if (bytes > 32000000) close()
  })
  const lines = createInterface({ input: child.stdout, crlfDelay: Infinity })
  const messages = lines[Symbol.asyncIterator]()
  let sequence = 0
  function send(method: string, params?: object, id?: number) {
    stop.throwIfAborted()
    child.stdin.write(JSON.stringify({ method, id, params }) + '\n')
  }
  async function receive() {
    const { value, done } = await messages.next()
    if (done || closed) throw unavailable()
    const message = JSON.parse(value)
    // Fail closed on approval requests and other server-initiated calls. Never
    // return raw CLI errors, reasoning, account metadata, or paths to the browser.
    if (message.method && message.id != null) throw turnFailure(null)
    if (message.error) throw turnFailure(message.error.data?.codexErrorInfo)
    return message
  }
  async function call(method: string, params: object) {
    const id = ++sequence
    send(method, params, id)
    for (;;) {
      const message = await receive()
      if (message.id === id) return message.result
    }
  }

  try {
    await call('initialize', {
      clientInfo: { name: 'munkylabs', title: 'MunkyLabs', version: '0.1.0' },
      capabilities: { experimentalApi: true, requestAttestation: false },
    })
    send('initialized')
    const { account } = await call('account/read', { refreshToken: false })
    if (account?.type !== 'chatgpt') throw signIn()
    // Config maps merge by name. An empty map alone would leave user MCPs enabled.
    const { config } = await call('config/read', { includeLayers: false, cwd })
    if (!task) {
      try {
        return await readCatalog(config, call)
      } catch (error) {
        if (stop.aborted || closed) throw error
        // A CLI without model discovery can still use its configured defaults.
        return readCatalog(config, async () => undefined)
      }
    }
    const servers = Object.keys(config.mcp_servers ?? {})
    const thread = await call('thread/start', {
      ephemeral: true,
      cwd,
      environments: [],
      approvalPolicy: 'never',
      sandbox: 'read-only',
      modelProvider: 'openai',
      ...(task.model ? { model: task.model } : {}),
      baseInstructions: task.instructions,
      developerInstructions: task.generateImage
        ? 'Use only the image generation tool. Do not read, edit or run files.'
        : 'Answer directly, without tools or progress updates. Do not read, edit or run files.',
      config: { mcp_servers: Object.fromEntries(servers.map((name) => [name, { enabled: false }])) },
    })
    const threadId = thread.thread?.id
    if (
      !threadId ||
      !thread.thread.ephemeral ||
      thread.modelProvider !== 'openai' ||
      thread.sandbox?.type !== 'readOnly' ||
      thread.sandbox.networkAccess ||
      thread.approvalPolicy !== 'never'
    ) {
      throw unavailable()
    }
    if (task.model && thread.model !== task.model)
      throw new Failure(
        422,
        'Codex could not start the selected model. Check your connection and choose an available model.',
      )
    send(
      'turn/start',
      {
        threadId,
        ...(task.effort ? { effort: task.effort } : {}),
        environments: [],
        input: [
          { type: 'text', text: task.text, text_elements: [] },
          ...(task.image ? [{ type: 'image', url: task.image }] : []),
        ],
      },
      ++sequence,
    )

    const allowed = new Set(['userMessage', 'agentMessage', 'reasoning', 'plan', 'contextCompaction'])
    if (task.generateImage) allowed.add('imageGeneration')
    let text = ''
    let image: string | undefined
    let imageId: string | undefined
    for (;;) {
      const { method, params } = await receive()
      if (params?.threadId !== threadId) continue
      if ((method === 'item/started' || method === 'item/completed') && !allowed.has(params.item?.type)) {
        throw turnFailure(null)
      }
      if (method === 'item/completed') {
        const { item } = params
        if (item.type === 'agentMessage' && (!item.phase || item.phase === 'final_answer')) text = item.text
        if (item.type === 'imageGeneration' && item.status === 'completed' && !item.failure) {
          image = item.result
          imageId = item.id
        }
      }
      if (method !== 'turn/completed') continue
      const { turn } = params
      if (turn.status !== 'completed') throw turnFailure(turn.error?.codexErrorInfo)
      if (!task.generateImage && typeof text === 'string') return text
      if (image) return image
      if (imageId) {
        // Some CLI versions defer image bytes. Ask for this item only. Never
        // read an arbitrary savedPath or follow a URL from generated output.
        const result = await call('thread/images/read', { threadId, turnId: turn.id, itemId: imageId, index: 0 })
        return result.result ?? result.url
      }
      throw new Failure(
        502,
        'Codex returned no concept image. Check image access on your plan or try a different brief.',
      )
    }
  } catch (error) {
    signal?.throwIfAborted()
    if (timeout.aborted) throw new Failure(504, 'Codex did not finish in time. Try a smaller request.')
    if (error instanceof Failure) throw error
    throw unavailable()
  } finally {
    stop.removeEventListener('abort', close)
    close()
    await rmdir(cwd).catch(() => {})
  }
}

export function localCodex(
  cli = createRequire(import.meta.url).resolve('@openai/codex/bin/codex.js'),
): LocalCodex {
  let pending: Promise<CodexCatalog> | undefined
  return {
    check() {
      pending ??= session(cli).finally(() => {
        pending = undefined
      })
      return pending
    },
    run: (task, signal) => session(cli, task, signal),
  }
}
