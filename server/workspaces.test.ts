import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { createProject } from '../src/model.ts'
import { demoCartridge } from '../src/engine/cartridge/demo.ts'
import type { Workspace } from '../src/workspaces/types.ts'
import { studioAPI, studioBackend } from './index.ts'
import { WorkspaceStore } from './workspaces.ts'

async function fixture(t: TestContext) {
  const temp = await mkdtemp(join(tmpdir(), 'ml-workspaces-'))
  t.after(() => rm(temp, { recursive: true, force: true }))
  await writeFile(join(temp, 'engine.js'), '// test runtime')
  const root = join(temp, 'library')
  const store = new WorkspaceStore(root, temp)
  const project = createProject('Valley / .. / Test', 'Collect quiet stars.', 'flight2d')
  const image = 'data:image/png;base64,iVBORw0KGgo='
  project.cover = image
  project.references = [{ id: 'ref', title: 'Sky', colors: [], image }]
  project.beats = [{ id: 'beat', title: 'First light', notes: 'Fly east', image, raw: image }]
  project.messages = [{ id: 'msg', role: 'user', text: 'What color?', image }]
  project.cartridges = [{ ...demoCartridge, kind: 'game' }]
  const save = async (revision: string | null, checkpoint?: string) =>
    (await store.request({
      action: 'save',
      id: project.id,
      project,
      revision,
      checkpoint,
    })) as Workspace
  return { store, project, save, root, temp, id: project.id }
}

test('workspace stores independent sources, linked Markdown, deduplicated images and immutable versions', async (t) => {
  const { store, project, save, root, temp, id } = await fixture(t)
  const first = await save(null, 'Draft')
  assert.equal((await readdir(join(first.folder, 'assets'))).length, 1)
  const manifest = await readFile(join(first.folder, 'project.json'), 'utf8')
  assert.doesNotMatch(manifest, /base64|function frame/)
  const source = first.files.find((f) => f.title === 'Pondlight')!
  assert.equal(await readFile(join(first.folder, source.path), 'utf8'), demoCartridge.code)
  const md = first.files.find((f) => f.path.endsWith('.md'))!
  assert.match(
    await readFile(join(first.folder, md.path), 'utf8'),
    /Collect quiet stars\.[\s\S]*First light[\s\S]*\.\.\/assets\/image-/,
  )
  const original = structuredClone(project)
  project.game.speed = 2
  project.cartridges![0].code += '\n// new version'
  const next = await save(first.revision)
  const restarted = new WorkspaceStore(root, temp)
  const current = await restarted.request({ action: 'load', id })
  assert.ok('project' in current)
  assert.deepEqual(current.project, project)
  const saved = await restarted.request({ action: 'load', id, version: next.versions[0].id })
  assert.ok('project' in saved)
  assert.deepEqual(saved.project, original)
  await store.request({ action: 'save', id: 'copy', project: { ...project, id: 'copy' }, revision: null })
  assert.equal((await store.list()).projects.length, 2)
  const archived = (await store.request({ action: 'archive', id, revision: next.revision })) as Workspace
  assert.equal(archived.archived, true)
  await store.request({ action: 'unarchive', id, revision: archived.revision })
  assert.equal((await store.list()).projects.find((w) => w.id === id)?.versions.length, 1)
})

test('stale writers, invalid backups, unknown paths and failed saves cannot replace a good workspace', async (t) => {
  const { store, save, id, project, temp } = await fixture(t)
  const initial = await save(null)
  await assert.rejects(save(null), { status: 409 })
  await assert.rejects(store.request({ action: 'load', id: '../demo' }), { status: 400 })
  await assert.rejects(
    store.request({ action: 'preview', id, revision: initial.revision, file: '../engine.js' }),
    { status: 422 },
  )
  await assert.rejects(
    store.request({
      action: 'save',
      id,
      project: { ...project, cover: 'http://example.org' },
      revision: initial.revision,
    }),
    { status: 400 },
  )
  const broken = new WorkspaceStore(store.root, join(temp, 'missing-runtime'))
  await assert.rejects(broken.request({ action: 'save', id, revision: initial.revision, project }))
  assert.equal((await store.list()).projects[0].revision, initial.revision)
  await Promise.allSettled([save(initial.revision), save(initial.revision)]).then((results) => {
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  })
  await assert.rejects(save(initial.revision), { status: 409 })
  const file = initial.files.find((f) => f.title === 'Pondlight')!
  await writeFile(join(initial.folder, file.path), 'changed')
  await assert.rejects(store.request({ action: 'load', id }), { status: 422 })
  await mkdir(join(store.root, 'game-broken'))
  await writeFile(join(store.root, 'game-broken', 'project.json'), '{')
  assert.equal((await store.list()).unreadable, 1)
})

test('restore saves the outgoing game and removing a version keeps shared files readable', async (t) => {
  const { store, save, id, project } = await fixture(t)
  const first = await save(null, 'Original')
  project.game.goal = 12
  project.sections[0].body = 'Updated goal'
  const next = await save(first.revision)
  const version = first.versions[0].id
  const restored = await store.request({ action: 'restore', id, revision: next.revision, version })
  assert.ok('workspace' in restored && restored.workspace && restored.project)
  assert.equal(restored.project.game.goal, 5)
  const protectedVersion = restored.workspace.versions.find((v) => v.label === 'Before restore')!
  const outgoing = await store.request({ action: 'load', id, version: protectedVersion.id })
  assert.ok('project' in outgoing)
  assert.deepEqual(outgoing.project, project)
  await store.request({ action: 'removeVersion', id, revision: restored.workspace.revision, version })
  await assert.rejects(store.request({ action: 'load', id, version }), { status: 404 })
  const current = await store.request({ action: 'load', id })
  assert.ok('project' in current)
  assert.deepEqual(current.project, restored.project)
})

test('workspace transport is loopback only even when AI is disabled or proxied', async (t) => {
  const { store } = await fixture(t)
  const api = studioAPI(studioBackend({ MUNKYLABS_AI: 'local' }, false), store)
  const server = createServer((req, res) => void api(req, res, () => res.end()))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
  })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const origin = 'http://127.0.0.1:' + address.port
  const url = origin + '/api/studio/workspaces'
  const headers = { 'X-MunkyLabs': 'studio' }
  assert.equal((await fetch(url)).status, 403)
  assert.equal((await fetch(url, { headers: { ...headers, 'X-Forwarded-For': 'localhost' } })).status, 403)
  assert.equal((await fetch(url, { headers: { ...headers, Origin: 'https://other.invalid' } })).status, 403)
  assert.equal((await fetch(url, { method: 'POST', headers })).status, 403)
  assert.deepEqual(await (await fetch(url, { headers })).json(), { projects: [], unreadable: 0 })
})
