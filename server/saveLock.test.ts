import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { fork } from 'node:child_process'
import { mkdtemp, rm, readdir, readFile, mkdir, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { trySaveLock } from './saveLock.ts'
import { createConcept } from '../src/model.ts'
import { WorkspaceStore } from './workspaces.ts'
import type { Loaded, Workspace } from '../src/workspaces/types.ts'

async function temporary(t: TestContext) {
  const folder = await mkdtemp(join(tmpdir(), 'ml-lock-'))
  t.after(() => rm(folder, { recursive: true, force: true, maxRetries: 4 }))
  return folder
}
async function crashedWriter(t: TestContext, folder: string) {
  const child = fork(new URL('../tests/fixtures/save-holder.mjs', import.meta.url), [folder], {
    execArgv: ['--experimental-strip-types'],
    windowsHide: true,
  })
  const ended = new Promise<number | null>((resolve) => child.once('exit', resolve))
  t.after(async () => {
    if (child.connected) child.send('exit')
    await ended
  })
  await new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.once('message', (message) =>
      message === 'acquired' ? resolve() : reject(Error('Child could not acquire the workspace')),
    )
    ended.then(() => reject(Error('Writer stopped before acquiring the workspace')))
  })
  assert.equal(await trySaveLock(folder), undefined)
  child.send('exit')
  assert.equal(await ended, 37)
}

test('a stopped writer is recovered once and parallel writers never share ownership', async (t) => {
  const folder = await temporary(t)
  await crashedWriter(t, folder)
  const owners = await Promise.all(Array.from({ length: 12 }, () => trySaveLock(folder)))
  const acquired = owners.filter((o) => !!o)
  assert.equal(acquired.length, 1)
  assert.equal((await readdir(join(folder, '.saving'))).length, 1)
  await acquired[0]!()
  assert.deepEqual(await readdir(folder), [])
})

test('unrecognized locks, legacy markers and foreign files are never deleted', async (t) => {
  const folder = await temporary(t)
  const target = join(folder, '.saving')
  await writeFile(target, 'old')
  assert.equal(await trySaveLock(folder), undefined)
  assert.equal(await readFile(target, 'utf8'), 'old')
  const separate = await temporary(t)
  const guard = join(separate, '.saving')
  await mkdir(guard)
  await writeFile(join(guard, 'unrecognized.txt'), 'keep')
  assert.equal(await trySaveLock(separate), undefined)
  assert.equal(await readFile(join(guard, 'unrecognized.txt'), 'utf8'), 'keep')
  const released = await temporary(t)
  await mkdir(join(released, '.saving'))
  const release = await trySaveLock(released)
  assert.ok(release)
  await release()
  assert.deepEqual(await readdir(released), [])
})

test('after a crash the previous revision is intact, only one retry publishes and old checkpoints still load', async (t) => {
  const folder = await temporary(t)
  const store = new WorkspaceStore(folder, folder)
  const original = createConcept('Birch orchard', 'First')
  const id = original.id
  const first = (await store.request({
    action: 'save',
    project: original,
    id,
    revision: null,
    checkpoint: 'First',
  })) as Workspace
  await crashedWriter(t, first.folder)
  assert.equal(((await store.request({ action: 'load', id })) as Loaded).project.description, 'First')
  const save = (description: string) =>
    store.request({ action: 'save', project: { ...original, description }, id, revision: first.revision })
  const results = await Promise.allSettled([save('A'), save('B'), save('C')])
  assert.equal(results.filter((s) => s.status === 'fulfilled').length, 1)
  for (const result of results) if (result.status === 'rejected') assert.equal(result.reason.status, 409)
  const after = (await store.request({ action: 'load', id })) as Loaded
  assert.equal(after.project.description, ['A', 'B', 'C'][results.findIndex((s) => s.status === 'fulfilled')])
  assert.equal((await store.list()).projects.length, 1)
  assert.equal(
    ((await store.request({ action: 'load', id, version: first.versions[0].id })) as Loaded).project.description,
    'First',
  )
})
