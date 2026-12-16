import { randomUUID } from 'node:crypto'
import { mkdir, readdir, lstat, readFile, writeFile, rename, unlink } from 'node:fs/promises'
import { join } from 'node:path'
import { isTicket, lifetime, validCount, type PassStatus } from '../src/ai/passes.ts'
import { readCartridgeSource, type CartridgeRequest } from '../src/ai/cartridge.ts'
import type { Cartridge } from '../src/engine/cartridge/guide.ts'
import { makeCartridge } from './cartridge.ts'
import { Failure, type Backend } from './openai.ts'

const missing = () =>
  new Failure(404, 'This run is no longer on this studio server. Your saved project has not changed.')
type Entry = {
  started: number
  total: number
  offset: number
  steps: Cartridge[]
  status: PassStatus['status']
  error?: string
}
type Active = { controller: AbortController; entry: Entry; done: Promise<void> }
const absent = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'

// An opaque ticket held by this browser is required for each read, stop and
// discard. The journal contains only checked source, timings and short status.
// There is no list endpoint, no persistence of prompts or login data, and no
// automatic resubmission of an interrupted model call.
export class Generations {
  readonly folder: string
  private backend: Backend
  private active = new Map<string, Active>()
  constructor(root: string, backend: Backend) {
    this.folder = join(root, '.preview-jobs')
    this.backend = backend
  }
  private file(id: string) {
    if (!isTicket(id)) throw new Failure(400, 'Invalid generation ticket.')
    return join(this.folder, id + '.json')
  }
  private async directory(create = false) {
    if (create) await mkdir(this.folder, { recursive: true, mode: 0o700 })
    const stat = await lstat(this.folder)
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new Failure(409, 'The preview cache folder is unavailable.')
  }
  private async cleanup() {
    const files = await readdir(this.folder, { withFileTypes: true })
    for (const file of files) {
      if (!file.isFile() || !file.name.endsWith('.json')) continue
      const id = file.name.slice(0, -5)
      if (!isTicket(id) || this.active.has(id)) continue
      const path = this.file(id)
      const stat = await lstat(path).catch(() => undefined)
      if (stat?.isFile() && stat.mtimeMs < Date.now() - lifetime) await unlink(path).catch(() => {})
    }
  }
  private async save(id: string, entry: Entry) {
    await this.directory()
    const temp = join(this.folder, '.' + randomUUID() + '.tmp')
    try {
      await writeFile(temp, JSON.stringify(entry), { flag: 'wx', mode: 0o600, flush: true })
      await rename(temp, this.file(id))
    } finally {
      await unlink(temp).catch(() => {})
    }
  }
  private async read(id: string): Promise<Entry> {
    const path = this.file(id)
    try {
      await this.directory()
      const stat = await lstat(path)
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 4_000_000 || stat.mtimeMs < Date.now() - lifetime)
        throw missing()
      const data = JSON.parse(await readFile(path, 'utf8'))
      if (
        !validCount(data?.total, data?.offset) ||
        !Array.isArray(data.steps) ||
        data.steps.length + data.offset > data.total ||
        !['running', 'failed', 'ready', 'stopped'].includes(data.status) ||
        (data.status === 'ready' && data.steps.length + data.offset !== data.total)
      )
        throw missing()
      const steps = data.steps.map((item: unknown) => {
        const result = readCartridgeSource(item)
        if (!result) throw missing()
        return result
      })
      return {
        started: data.started,
        total: data.total,
        offset: data.offset,
        steps,
        status: data.status === 'running' ? 'interrupted' : data.status,
        error: typeof data.error === 'string' ? data.error.slice(0, 320) : undefined,
      }
    } catch (e) {
      if (absent(e) || e instanceof SyntaxError) throw missing()
      throw e
    }
  }
  private view(entry: Entry): PassStatus {
    const { total, offset, status, steps, error } = entry
    return {
      status,
      total,
      completed: offset + steps.length,
      ...(status === 'running' ? {} : { steps: [...steps] }),
      ...(error ? { error } : {}),
    }
  }
  async status(id: string) {
    const running = this.active.get(id)
    if (!running) return this.view(await this.read(id))
    // A caller may restart the studio as soon as we report completion.
    // Wait for the final atomic write, including the failure and stop cases.
    if (running.entry.status !== 'running') await running.done
    return this.view(running.entry)
  }
  async stop(id: string) {
    const run = this.active.get(id)
    if (run) {
      run.controller.abort()
      await run.done
      return this.view(run.entry)
    }
    return this.status(id)
  }
  async forget(id: string) {
    const file = this.file(id)
    if (this.active.has(id)) await this.stop(id)
    try {
      await this.directory()
      const stat = await lstat(file)
      if (stat.isFile() && !stat.isSymbolicLink()) await unlink(file)
    } catch (e) {
      if (!absent(e)) throw e
    }
  }
  async start(
    id: string,
    input: CartridgeRequest,
    total: number,
    offset: number,
    release: () => void,
    ideas?: string[],
  ) {
    const file = this.file(id)
    if (!validCount(total, offset) || (offset && !input.previous))
      throw new Failure(400, 'Choose between one and three passes.')
    await this.directory(true)
    await this.cleanup()
    const entry: Entry = { started: Date.now(), total, offset, steps: [], status: 'running' }
    try {
      await writeFile(file, JSON.stringify(entry), { flag: 'wx', mode: 0o600, flush: true })
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST')
        throw new Failure(409, 'This run has already started. Reopen its progress.')
      throw e
    }
    const run: Active = { entry, controller: new AbortController(), done: Promise.resolve() }
    this.active.set(id, run)
    run.done = this.execute(id, input, run, ideas).finally(() => {
      release()
      this.active.delete(id)
    })
    return this.view(entry)
  }
  private async execute(id: string, input: CartridgeRequest, run: Active, ideas?: string[]) {
    const {
      entry,
      controller: { signal },
    } = run
    try {
      let previous = input.previous
      for (let pass = entry.offset; pass < entry.total; pass++) {
        signal.throwIfAborted()
        // Alternative ideas are independent edits of the exact same saved game.
        // Serial requests keep cancellation and rate limits predictable.
        const result = ideas
          ? await makeCartridge(this.backend, input, signal, 0, ideas[pass])
          : await makeCartridge(this.backend, { ...input, previous }, signal, pass)
        signal.throwIfAborted()
        if (!ideas && pass && previous) {
          // A refinement cannot silently discard an editor, a tuned value or a
          // control introduced in the original build.
          if (
            JSON.stringify(previous.systems) !== JSON.stringify(result.systems) ||
            previous.controls.some((c) => !result.controls.some((n) => n.key === c.key && n.value === c.value))
          )
            throw new Failure(
              422,
              'The refinement changed game data or removed a control. Review the last completed pass.',
            )
        }
        entry.steps.push(result)
        previous = result
        if (pass + 1 === entry.total) entry.status = 'ready'
        await this.save(id, entry)
      }
    } catch (e) {
      entry.status = signal.aborted ? 'stopped' : 'failed'
      if (!signal.aborted)
        entry.error =
          e instanceof Failure
            ? e.message.slice(0, 320)
            : 'The pass could not finish. The saved project is unchanged.'
      await this.save(id, entry).catch(() => {})
    }
  }
}
