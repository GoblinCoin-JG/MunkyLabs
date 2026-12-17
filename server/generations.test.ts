import assert from 'node:assert/strict'
import test, { type TestContext } from 'node:test'
import { once } from 'node:events'
import { mkdtemp, rm, readFile, writeFile, readdir } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { setTimeout as sleep } from 'node:timers/promises'
import { studioAPI } from './index.ts'
import { WorkspaceStore } from './workspaces.ts'
import type { LocalCodex } from './codex.ts'
import type { PassStatus } from '../src/ai/passes.ts'

const build = (number: number) =>
  (number === 1
    ? JSON.stringify({ mode: 'replace', title: 'Orchard', description: 'Pick fruit.', controls: [] })
    : '{"mode":"patch"}') +
  '\n---SOURCE---\nfunction frame(i){return {score:' +
  number +
  ',commands:[]}}'
const privateMessage = 'Synthetic private brief'
const input = { kind: 'game', message: privateMessage, context: '{"private":"context"}' }
async function studio(t: TestContext, run: LocalCodex['run']) {
  const folder = await mkdtemp(join(tmpdir(), 'ml-generations-'))
  const store = new WorkspaceStore(folder, folder)
  const backend = {
    codex: {
      check: async () => ({
        model: 'fixture',
        effort: 'low',
        models: [
          { id: 'fixture', name: 'Fixture', efforts: ['low', 'medium', 'high'] },
          { id: 'other', name: 'Other', efforts: ['medium', 'high'], defaultEffort: 'medium' },
        ],
      }),
      run,
    },
    apiKey: '',
    model: 'test',
    imageModel: 'test',
    fetch: async () => {
      throw Error('No API calls')
    },
  }
  let api = studioAPI(backend, store)
  const server = createServer((req, res) => void api(req, res, () => res.end()))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + (server.address() as AddressInfo).port
  const send = (data?: unknown, headers = {}) =>
    fetch(origin + '/api/studio/' + (data ? 'jobs' : 'status'), {
      method: data ? 'POST' : 'GET',
      headers: { Origin: origin, 'Content-Type': 'application/json', 'X-MunkyLabs': 'studio', ...headers },
      body: data ? JSON.stringify(data) : undefined,
    })
  const result = async (id: string) => {
    for (let i = 0; i < 120; i++) {
      const res = await send({ id, action: 'status' })
      assert.equal(res.status, 200)
      const task = (await res.json()) as PassStatus
      if (task.status !== 'running') return task
      await sleep(15)
    }
    throw Error('Timed out')
  }
  t.after(async () => {
    server.close()
    assert.equal(dirname(folder), tmpdir())
    await rm(folder, { recursive: true, force: true })
  })
  return {
    send,
    result,
    folder: join(folder, '.preview-jobs'),
    restart() {
      api = studioAPI(backend, store)
    },
  }
}
const task = (id: string, total = 1) => ({ action: 'start', id, request: input, offset: 0, total })
test('Background generation requires the direct studio and a unique ticket, with a bounded call budget', async (t) => {
  let calls = 0
  const { send, result } = await studio(t, async () => {
    calls++
    return build(1)
  })
  const id = randomUUID()
  assert.equal((await (await send()).json()).background, true)
  assert.equal((await send(task(id), { Origin: 'https://example.org' })).status, 403)
  assert.equal((await send(task(id), { 'x-forwarded-for': '127.0.0.1' })).status, 403)
  assert.equal((await send(task('../bad'))).status, 400)
  assert.equal((await send(task(id, 4))).status, 400)
  assert.equal((await send({ ...task(id), offset: 1 })).status, 400)
  assert.equal((await send({ action: 'list', id })).status, 400)
  assert.equal(calls, 0)
  assert.equal((await send(task(id))).status, 202)
  assert.equal((await send(task(id))).status, 409)
  assert.equal((await result(id)).status, 'ready')
  assert.equal((await send(task(randomUUID(), 2))).status, 429)
  assert.equal(calls, 1)
})
test('Three passes use the last checked patch, survive server restart and forget without persisting the request', async (t) => {
  let calls = 0
  const { send, result, folder, restart } = await studio(t, async (request) => {
    calls++
    if (calls > 1) {
      assert.match(request.instructions, /bounded sequence/)
      assert.match(JSON.parse(request.text).previous.code, new RegExp('score:' + (calls - 1)))
    }
    return build(calls)
  })
  const id = randomUUID()
  assert.equal((await send(task(id, 3))).status, 202)
  const completed = await result(id)
  assert.equal(completed.status, 'ready')
  assert.equal(completed.steps?.length, 3)
  assert.equal(new Set(completed.steps?.map((s) => s.id)).size, 1)
  assert.equal(calls, 3)
  const path = join(folder, id + '.json')
  const text = await readFile(path, 'utf8')
  assert.doesNotMatch(text, /Synthetic private|context|message/)
  restart()
  assert.deepEqual(await result(id), completed)
  await writeFile(
    path,
    JSON.stringify({ ...JSON.parse(text), status: 'running', steps: completed.steps?.slice(0, 1) }),
  )
  assert.equal((await result(id)).status, 'interrupted')
  assert.equal(calls, 3)
  assert.equal((await send({ action: 'forget', id })).status, 200)
  assert.equal((await send({ action: 'status', id })).status, 404)
  assert.deepEqual(await readdir(folder), [])
})
test('Stopping a later pass retains the first source and aborts only that job', async (t) => {
  let calls = 0,
    stopped = false
  const { send, result } = await studio(t, async (_, signal) => {
    if (!calls++) return build(1)
    await sleep(5000, undefined, { signal }).catch(() => {
      stopped = signal.aborted
    })
    return build(2)
  })
  const id = randomUUID()
  assert.equal((await send(task(id, 3))).status, 202)
  for (let i = 0; i < 100 && calls < 2; i++) await sleep(10)
  const live = await (await send({ action: 'status', id })).json()
  assert.equal(live.completed, 1)
  assert.equal(live.steps, undefined)
  await send({ action: 'stop', id })
  const state = await result(id)
  assert.equal(state.status, 'stopped')
  assert.equal(state.steps?.length, 1)
  assert.equal(stopped, true)
  assert.equal(calls, 2)
})
test('A failed source check keeps the earlier draft and can be explicitly resumed without redoing pass one', async (t) => {
  let calls = 0
  const { send, result } = await studio(t, async () =>
    ++calls === 2 ? '{"mode":"patch"}\n---SOURCE---\nfunction frame({' : build(calls),
  )
  const id = randomUUID()
  await send(task(id, 2))
  const state = await result(id)
  assert.equal(state.status, 'failed')
  assert.match(state.error!, /syntax/)
  assert.equal(state.steps?.length, 1)
  const retry = randomUUID()
  const resume = { ...task(retry, 2), offset: 1, request: { ...input, previous: state.steps?.[0] } }
  assert.equal((await send(resume)).status, 202)
  const done = await result(retry)
  assert.equal(done.status, 'ready')
  assert.equal(done.completed, 2)
  assert.equal(done.steps?.length, 1)
  assert.match(done.steps![0].code, /score:3/)
  assert.equal(calls, 3)
})

test('each prototype is an independent patch of the saved game, including a resumed final idea', async (t) => {
  const requests: { approach: string; previous: { code: string } }[] = []
  const { send, result } = await studio(t, async (task) => {
    requests.push(JSON.parse(task.text))
    return build(1 + requests.length)
  })
  const previous = {
    id: 'pier',
    title: 'Tide',
    description: 'Jump over puddles',
    code: 'function frame(i){return {score:0,commands:[]}}',
    controls: [],
  }
  const first = {
    action: 'start',
    id: randomUUID(),
    request: { ...input, previous },
    total: 2,
    offset: 0,
    ideas: ['Quick', 'Slow'],
  }
  for (const ideas of [['Quick'], ['x', ' X '], ['', 'abc'], ['Long', 'x'.repeat(241)]])
    assert.equal((await send({ ...first, ideas })).status, 400)
  assert.equal((await send({ ...first, request: input })).status, 400)
  assert.equal((await send({ ...first, request: { ...input, previous, kind: 'tool' } })).status, 400)
  assert.equal((await send(first)).status, 202)
  const output = await result(first.id)
  assert.equal(output.status, 'ready')
  assert.equal(output.steps?.length, 2)
  const next = { ...first, id: randomUUID(), total: 3, ideas: [...first.ideas, 'Fluid'], offset: 2 }
  assert.equal((await send(next)).status, 202)
  assert.equal((await result(next.id)).steps?.length, 1)
  assert.deepEqual(
    requests.map((r) => r.approach),
    next.ideas,
  )
  for (const r of requests) assert.equal(r.previous.code, previous.code)
})

test('concurrent background runs pin their own model and effort across every pass', async (t) => {
  const received: { model?: string; effort?: string; previous: boolean }[] = []
  const { send, result } = await studio(t, async (request) => {
    const previous = !!JSON.parse(request.text).previous
    received.push({ model: request.model, effort: request.effort, previous })
    if (!previous) await sleep(40)
    return build(previous ? 2 : 1)
  })
  const a = randomUUID(),
    b = randomUUID()
  const first = { 'X-MunkyLabs-Model': 'other', 'X-MunkyLabs-Effort': 'high' }
  assert.equal((await send(task(a, 2), first)).status, 202)
  assert.equal((await send(task(b), { 'X-MunkyLabs-Effort': 'low' })).status, 202)
  assert.equal((await result(a)).status, 'ready')
  assert.equal((await result(b)).status, 'ready')
  assert.deepEqual(
    received.filter((r) => r.model === 'other'),
    [
      { model: 'other', effort: 'high', previous: false },
      { model: 'other', effort: 'high', previous: true },
    ],
  )
  assert.deepEqual(
    received.filter((r) => r.model === 'fixture'),
    [{ model: 'fixture', effort: 'low', previous: false }],
  )
})
