import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile, readFile, unlink, access } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConcept, gamePatch } from '../src/model.ts'
import type { Workspace, FileReport, Loaded } from '../src/workspaces/types.ts'
import { farm } from '../tests/fixtures/systems.ts'
import { WorkspaceStore } from './workspaces.ts'
import { playerFiles } from './workspaceHealth.ts'

const picture =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), 'ml-health-'))
  t.after(() => rm(root, { recursive: true, force: true, maxRetries: 3 }))
  await writeFile(join(root, 'cartridge.js'), '// synthetic runtime')
  const store = new WorkspaceStore(join(root, 'games'), root)
  const start = createConcept('Orchard', 'Bring in the harvest.')
  const project = {
    ...start,
    ...gamePatch(start, {
      ...farm,
      modules: [{ name: 'helper.js', code: 'const reward=5' }],
      assets: [{ key: 'art1', title: 'Apple', image: picture }],
    }),
  }
  const id = project.id
  const saved = (await store.request({
    action: 'save',
    id,
    revision: null,
    project,
    checkpoint: 'First',
  })) as Workspace
  const { revision, folder } = saved
  const inspect = (source?: typeof project) =>
    store.request({ action: 'checkFiles', source, id, revision }) as Promise<FileReport>
  const repair = (paths: string[], source?: typeof project) =>
    store.request({ action: 'repairFiles', source, id, revision, paths }) as Promise<FileReport>
  const file = (prefix: string) => saved.files.find((f) => f.path.startsWith(prefix))!.path
  return { inspect, repair, folder, id, store, saved, project, file }
}
test('a verified saved player supplies missing source, modules, editor data and artwork without rewriting the head or history', async (t) => {
  const { inspect, repair, folder, id, store, saved, file } = await fixture(t)
  const original = (await store.request({ action: 'load', id })) as Loaded
  assert.deepEqual((await inspect()).issues, [])
  const index = await readFile(join(folder, 'project.json'))
  const paths = ['src/game-', 'src/module-', 'src/data-crops-', 'assets/image-'].map(file)
  const before = await Promise.all(paths.map((p) => readFile(join(folder, p))))
  for (const p of paths) await unlink(join(folder, p))
  await assert.rejects(store.request({ action: 'load', id }), { status: 422 })
  const result = await inspect()
  assert.equal(result.readable, false)
  assert.equal(result.issues.length, paths.length)
  assert.ok(result.issues.every((f) => f.problem === 'missing' && f.match === 'Saved player'))
  for (const p of paths) await assert.rejects(access(join(folder, p)))
  const fixed = await repair(paths)
  assert.equal(fixed.repaired, 4)
  assert.deepEqual(fixed.issues, [])
  assert.ok(fixed.readable)
  assert.deepEqual(await readFile(join(folder, 'project.json')), index)
  assert.deepEqual(await Promise.all(paths.map((p) => readFile(join(folder, p)))), before)
  assert.deepEqual(await store.request({ action: 'load', id }), original)
  assert.deepEqual(
    ((await store.request({ action: 'load', id, version: saved.versions[0].id })) as Loaded).project,
    original.project,
  )
  assert.equal((await store.list()).projects.length, 1)
})
test('an external change or stale review can never be overwritten with a cached version', async (t) => {
  const { inspect, repair, folder, id, store, saved, file, project } = await fixture(t)
  const source = file('src/game-'),
    player = file('src/play-')
  await unlink(join(folder, source))
  await unlink(join(folder, player))
  assert.ok((await inspect()).issues.every((f) => !f.match))
  assert.ok((await inspect(project)).issues.every((f) => f.match === 'Open project'))
  await assert.rejects(inspect({ ...project, id: 'different' }), { status: 400 })
  await assert.rejects(repair([source, '../project.json'], project), { status: 409 })
  await assert.rejects(access(join(folder, source)))
  const other = { ...project, cartridges: project.cartridges!.map((c) => ({ ...c, code: c.code + '\n// later' })) }
  await assert.rejects(repair([source], other), { status: 409 })
  await writeFile(join(folder, source), 'Manual changes')
  await assert.rejects(repair([source, player], project), { status: 409 })
  const report = await repair([player], project)
  assert.equal(report.issues.length, 1)
  assert.equal(report.issues[0].problem, 'changed')
  assert.equal(report.readable, false)
  assert.equal(await readFile(join(folder, source), 'utf8'), 'Manual changes')
  await store.request({ action: 'archive', id, revision: saved.revision })
  await assert.rejects(inspect(), { status: 409 })
  await assert.rejects(repair([source], project), { status: 409 })
})
test('a generated document can be restored only when the project serializes to the same content', async (t) => {
  const { inspect, repair, folder, file } = await fixture(t)
  const path = file('docs/design-')
  const text = await readFile(join(folder, path))
  await unlink(join(folder, path))
  const report = await inspect()
  assert.equal(report.readable, true)
  assert.equal(report.issues[0].match, 'Project files')
  assert.deepEqual((await repair([path])).issues, [])
  assert.deepEqual(await readFile(join(folder, path)), text)
})
test('the recovery reader treats player scripts as inert text and requires a matching game', () => {
  let offered = 0
  for (const text of ['alert(42)', JSON.stringify({ ...farm, id: 'other' }), 'null', 'function(){}'])
    playerFiles(
      Buffer.from('<script>MunkyCartridge.start(' + text + ')</script></html>'),
      farm.id,
      () => offered++,
    )
  assert.equal(offered, 0)
})
