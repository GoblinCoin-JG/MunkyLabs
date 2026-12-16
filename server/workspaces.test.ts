import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { createConcept, createProject, currentGame, gamePatch, applyPlan, windward } from '../src/model.ts'
import { parseProject } from '../src/ai/backup.ts'
import { designMarkdown, gameFields, liveValues, toolDetails } from '../src/book/model.ts'
import { systemVersion, preserveReadings } from '../src/book/watch.ts'
import { checkLink } from '../src/book/results.ts'
import { demoCartridge } from '../src/engine/cartridge/demo.ts'
import { copyName, sameRecovery, untouchedDemo } from '../src/workspaces/recovery.ts'
import type { Workspace, WorkspaceRequest } from '../src/workspaces/types.ts'
import { studioAPI, studioBackend } from './index.ts'
import { WorkspaceStore } from './workspaces.ts'

test('only the unmodified automatic demo can be skipped during migration', async () => {
  const p = windward()
  assert.equal(await untouchedDemo(p), true)
  assert.equal(await untouchedDemo({ ...p, id: 'my-import' }), false)
  assert.equal(await untouchedDemo({ ...p, game: { ...p.game, seed: p.game.seed + 1 } }), false)
  p.cards[0].x++
  assert.equal(await untouchedDemo(p), false)
})

test('recovery ignores repeated automatic suffixes but keeps distinct projects and edits', async () => {
  const p = createProject('Garden', 'Water lilies', 'puzzle')
  const name = 'Garden · Browser copy · Browser copy'
  const copy = { ...p, id: 'older', name, game: { ...p.game, title: name } }
  assert.equal(copyName(name), 'Garden · Browser copy')
  assert.equal(await sameRecovery(p, copy), true)
  assert.equal(await sameRecovery(p, { ...p, id: 'separate' }), false)
  assert.equal(await sameRecovery(p, { ...copy, description: 'Different' }), false)
})

async function fixture(t: TestContext) {
  const temp = await mkdtemp(join(tmpdir(), 'ml-workspaces-'))
  t.after(() => rm(temp, { recursive: true, force: true }))
  await writeFile(join(temp, 'engine.js'), '// test runtime')
  await writeFile(join(temp, 'cartridge.js'), '// test sandbox')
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

test('concepts persist a brief and references without creating a playable template', async (t) => {
  const { store, root, temp } = await fixture(t)
  const idea = createConcept('Rooftop Harvest', 'Grow herbs and sell them at a market.')
  const { id } = idea
  idea.artNotes = 'Sunlit terracotta'
  idea.sections[0].locked = true
  idea.cover = 'data:image/png;base64,iVBORw0KGgo='
  // A blank idea must even save before any player bundle is installed.
  const blank = new WorkspaceStore(root, join(temp, 'without-players'))
  const saved = (await blank.request({
    action: 'save',
    id,
    project: idea,
    revision: null,
    checkpoint: 'Brief',
  })) as Workspace
  assert.ok(saved.concept)
  assert.ok((await store.list()).projects[0].concept)
  assert.deepEqual(await readdir(join(saved.folder, 'src')), [])
  assert.deepEqual(gameFields(idea), [])
  const md = saved.files.find((file) => file.path.endsWith('.md'))!
  const doc = await readFile(join(saved.folder, md.path), 'utf8')
  assert.match(doc, /Concept brief/)
  assert.match(doc, /Locked[\s\S]*Grow herbs/)
  assert.match(doc, /Sunlit terracotta/)
  assert.match(doc, /\.\.\/assets\/image-/)
  assert.doesNotMatch(doc, /Current game|Flight|Speed|Boost|Player|Template/)
  const opened = await store.request({ action: 'load', id })
  assert.ok('project' in opened)
  assert.deepEqual(opened.project, idea)
  const game = { ...idea, ...gamePatch(idea, { ...demoCartridge, kind: 'game' }) }
  assert.throws(() => parseProject(JSON.stringify({ ...game, concept: true })), /activeGameId/)
  const built = (await store.request({ action: 'save', id, project: game, revision: saved.revision })) as Workspace
  assert.ok(!built.concept && built.custom)
  assert.ok(built.files.some((file) => file.title === 'Launch current game'))
  assert.ok(!built.files.some((file) => file.path.includes('flight')))
  const restored = await store.request({
    action: 'restore',
    id,
    revision: built.revision,
    version: saved.versions[0].id,
  })
  assert.ok('workspace' in restored && restored.workspace?.concept)
  assert.deepEqual(restored.project, idea)
  assert.deepEqual(restored.workspace.files, saved.files)
  const prior = await store.request({ action: 'load', id, version: restored.workspace.versions[0].id })
  assert.ok('project' in prior && prior.project)
  assert.equal(currentGame(prior.project)?.code, demoCartridge.code)
})

test('one revision publishes the outgoing brief and the first game, including the exact old files', async (t) => {
  const { store } = await fixture(t)
  const idea = createConcept('Garden', 'Grow herbs.')
  const { id } = idea
  const start = (await store.request({ action: 'save', id, revision: null, project: idea })) as Workspace
  const game = { ...idea, ...gamePatch(idea, { ...demoCartridge, kind: 'game' }) }
  const previous = { label: 'Before first game', time: Date.now() }
  const request = { action: 'save' as const, id, revision: start.revision, project: game, previous }
  const applied = (await store.request(request)) as Workspace
  assert.notEqual(applied.revision, start.revision)
  assert.ok(applied.custom)
  assert.deepEqual(applied.versions, [{ ...previous, id: applied.versions[0].id }])
  const version = applied.versions[0].id
  const snapshot = await store.request({ action: 'load', id, version })
  assert.ok('project' in snapshot)
  assert.deepEqual(snapshot.project, idea)
  const head = await store.request({ action: 'load', id })
  assert.ok('project' in head && head.project)
  assert.equal(currentGame(head.project)?.id, demoCartridge.id)
  await assert.rejects(store.request(request), { status: 409 })
  const restored = await store.request({ action: 'restore', id, revision: applied.revision, version })
  assert.ok('workspace' in restored && restored.workspace)
  assert.deepEqual(restored.workspace.files, start.files)
  assert.equal(restored.workspace.versions.length, 2)
})

test('invalid, failed, or competing checkpoint saves cannot leave partial history', async (t) => {
  const { store, project, id, save, temp } = await fixture(t)
  const previous = { label: 'Before adjustment', time: Date.now() }
  await assert.rejects(store.request({ action: 'save', id, revision: null, project, previous }), { status: 400 })
  assert.deepEqual(await store.list(), { projects: [], unreadable: 0 })
  const start = await save(null)
  const request = { action: 'save' as const, id, revision: start.revision, project, previous }
  for (const invalid of [
    null,
    {},
    { ...previous, time: -1 },
    { ...previous, time: 1.1 },
    { ...previous, time: Number.MAX_SAFE_INTEGER },
    { ...previous, label: ' ' },
    { ...previous, label: 'x'.repeat(81) },
  ]) {
    await assert.rejects(store.request({ ...request, previous: invalid } as WorkspaceRequest), { status: 400 })
  }
  await assert.rejects(store.request({ ...request, checkpoint: 'Also save new head' }), { status: 400 })
  const unavailable = new WorkspaceStore(store.root, join(temp, 'missing-player'))
  await assert.rejects(unavailable.request(request))
  const original = (await store.list()).projects[0]
  assert.equal(original.revision, start.revision)
  assert.deepEqual(original.versions, [])
  const results = await Promise.allSettled(
    ['A', 'B'].map((name) =>
      store.request({
        ...request,
        project: { ...project, name },
        previous: { ...previous, label: name },
      }),
    ),
  )
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  const loaded = await store.request({ action: 'load', id })
  assert.ok('project' in loaded && loaded.project && loaded.workspace)
  assert.equal(loaded.workspace.versions.length, 1)
  assert.equal(loaded.workspace.versions[0].label, loaded.project.name)
  const before = await store.request({ action: 'load', id, version: loaded.workspace.versions[0].id })
  assert.ok('project' in before)
  assert.deepEqual(before.project, project)
})

test('custom projects with a legacy template entry reopen and migrate without dropping the template settings', async (t) => {
  const { store, save, project, id } = await fixture(t)
  const saved = await save(null)
  // Legacy custom projects referenced inactive built-in settings in a separate
  // script. Recreate that metadata shape using a generated built-in entry.
  const file = join(saved.folder, 'project.json')
  const manifest = JSON.parse(await readFile(file, 'utf8'))
  manifest.current.data.activeGameId = demoCartridge.id
  await writeFile(file, JSON.stringify(manifest))
  const opened = await store.request({ action: 'load', id })
  assert.ok('project' in opened && opened.project)
  assert.deepEqual(opened.project, { ...project, activeGameId: demoCartridge.id })
  await store.request({ action: 'save', id, project: opened.project, revision: saved.revision })
  const current = JSON.parse(await readFile(file, 'utf8')).current
  assert.equal(current.entry, undefined)
  assert.deepEqual(current.template, project.game)
  const reopened = await store.request({ action: 'load', id })
  assert.ok('project' in reopened)
  assert.deepEqual(reopened.project, opened.project)
})

test('a source revision stores only changed modules and preserves the previous launcher and files', async (t) => {
  const { store, save, id, project } = await fixture(t)
  project.activeGameId = demoCartridge.id
  const source = currentGame(project)!
  source.modules = [
    { name: 'garden.js', code: 'const harvestDays = 8' },
    { name: 'market.js', code: 'const herbPrice = 15' },
  ]
  const before = await save(null, 'Starting economy')
  const file = (workspace: Workspace, name: string) => workspace.files.find((f) => f.title.endsWith(name))!.path
  const launcher = (workspace: Workspace) =>
    readFile(join(workspace.folder, file(workspace, 'Launch current game')), 'utf8')
  const manifest = await readFile(join(before.folder, 'project.json'), 'utf8')
  assert.doesNotMatch(manifest, /herbPrice|harvestDays/)
  assert.match(await launcher(before), /herbPrice = 15/)
  source.modules[1].code = 'const herbPrice = 18'
  const after = await save(before.revision)
  assert.equal(file(before, 'Pondlight'), file(after, 'Pondlight'))
  assert.equal(file(before, 'garden.js'), file(after, 'garden.js'))
  assert.notEqual(file(before, 'market.js'), file(after, 'market.js'))
  const preview = await store.request({
    action: 'preview',
    id,
    revision: after.revision,
    file: file(after, 'market.js'),
  })
  assert.ok('text' in preview)
  assert.equal(preview.text, source.modules[1].code)
  assert.match(await launcher(after), /herbPrice = 18/)
  const saved = await store.request({ action: 'load', id })
  assert.ok('project' in saved)
  assert.deepEqual(saved.project, project)
  const restored = await store.request({
    action: 'restore',
    id,
    revision: after.revision,
    version: before.versions[0].id,
  })
  assert.ok('project' in restored && restored.project && restored.workspace)
  assert.match(currentGame(restored.project)!.modules![1].code, /herbPrice = 15/)
  assert.equal(await launcher(restored.workspace), await launcher(before))
  await writeFile(join(before.folder, file(before, 'garden.js')), 'corrupt')
  await assert.rejects(store.request({ action: 'load', id }), { status: 422 })
})

// Static one-pixel PNGs that can also be decoded by the offline player.
const red =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
const green =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgaGAAAAEEAIFw9selAAAAAElFTkSuQmCC'

test('sprite artwork is shared on disk, portable in backups and launchers, and versioned with the game', async (t) => {
  const { store, save, project, id } = await fixture(t)
  project.activeGameId = demoCartridge.id
  const game = currentGame(project)!
  game.assets = [{ key: 'art1', title: 'Flame <red>', image: red }]
  game.code = "function frame(){ return {commands:[['sprite','art1',480,270,32,32]]} }"
  project.references![0].image = red
  project.cartridges!.push({
    ...demoCartridge,
    kind: 'tool',
    id: 'picker',
    assets: [{ key: 'art4', title: 'Swatch', image: red }],
  })
  const backup = parseProject(JSON.stringify(project))
  assert.deepEqual(backup, project)
  const { markdown, missing } = await designMarkdown(backup)
  assert.equal(missing, 0)
  assert.match(markdown, /Game artwork[\s\S]*Flame &lt;red&gt;\*\* · art1/)
  assert.match(markdown, /Tool artwork[\s\S]*Swatch\*\* · art4/)
  assert.equal(markdown.split(red).length, 2)

  const first = await save(null, 'Red sprite')
  const version = first.versions[0].id
  const files = first.files.filter((f) => f.path.startsWith('assets/'))
  assert.equal(files.length, 2) // Original fixture art and one red PNG shared by three references.
  const path = files.find((f) => f.title === 'Sky')!.path
  const read = (suffix: string) =>
    readFile(join(first.folder, first.files.find((f) => f.path.endsWith(suffix))!.path), 'utf8')
  assert.doesNotMatch(await readFile(join(first.folder, 'project.json'), 'utf8'), /base64/)
  const doc = await read('.md')
  assert.equal(doc.split('../' + path).length, 2)
  assert.doesNotMatch(doc, /base64/)
  const launcher = await read('.html')
  assert.ok(launcher.includes(red))
  assert.ok(!launcher.includes(path))
  const preview = await store.request({ action: 'preview', id, revision: first.revision, file: path })
  assert.deepEqual(preview, { text: red, truncated: false })

  game.assets[0].image = green
  const next = await save(first.revision)
  const greenFile = next.files.find((f) => f.title.includes('(art1)'))!
  assert.equal((await readdir(join(next.folder, 'assets'))).length, 3)
  const loaded = await store.request({ action: 'load', id })
  assert.ok('project' in loaded)
  assert.deepEqual(loaded.project, project)
  await assert.rejects(store.request({ action: 'preview', id, revision: first.revision, file: path }), {
    status: 409,
  })
  await writeFile(join(next.folder, greenFile.path), Buffer.from(red.split(',')[1], 'base64'))
  await assert.rejects(store.request({ action: 'load', id }), { status: 422 })
  await assert.rejects(store.request({ action: 'preview', id, revision: next.revision, file: greenFile.path }), {
    status: 422,
  })
  const restored = await store.request({ action: 'restore', id, revision: next.revision, version })
  assert.ok('project' in restored && restored.workspace)
  assert.deepEqual(restored.project, backup)
  assert.deepEqual(restored.workspace.files, first.files)
})

test('gallery covers can share their file with an inline sprite without making it depend on the gallery', async (t) => {
  const { store, save, project, id, temp } = await fixture(t)
  const bytes = await readFile(new URL('../public/art/sky.webp', import.meta.url))
  await mkdir(join(temp, 'art'))
  await writeFile(join(temp, 'art', 'sky.webp'), bytes)
  project.cover = '/art/sky.webp'
  project.activeGameId = demoCartridge.id
  currentGame(project)!.assets = [
    { key: 'art8', title: 'Sky', image: 'data:image/webp;base64,' + bytes.toString('base64') },
  ]
  const saved = await save(null)
  assert.equal(saved.files.filter((f) => f.path.endsWith('.webp')).length, 1)
  const loaded = await store.request({ action: 'load', id })
  assert.ok('project' in loaded)
  assert.deepEqual(loaded.project, project)
})

test('invalid sprite backups cannot replace the current revision', async (t) => {
  const { store, save, project } = await fixture(t)
  project.activeGameId = demoCartridge.id
  const saved = await save(null)
  const asset = { key: 'art1', title: 'Color', image: red }
  for (const assets of [
    [{ ...asset, key: '../art1' }],
    [asset, asset],
    [{ ...asset, image: '/art/sky.webp' }],
    [{ ...asset, image: 'https://example.org/image.png' }],
    [{ ...asset, image: red.replace('png', 'svg+xml') }],
    [{ ...asset, image: project.cover }],
  ]) {
    currentGame(project)!.assets = assets
    assert.throws(() => parseProject(JSON.stringify(project)), /cartridges/)
    await assert.rejects(save(saved.revision), { status: 400 })
  }
  assert.equal((await store.list()).projects[0].revision, saved.revision)
})

test('tool links survive backups and follow live controls without guessing after a revision', async (t) => {
  const { project, store, save, id } = await fixture(t)
  const tool = { ...demoCartridge, id: 'tuner', kind: 'tool' as const, title: 'Swim lab' }
  project.cartridges!.push(tool)
  project.activeGameId = demoCartridge.id
  const link = { toolId: tool.id, control: 'pace', gameId: demoCartridge.id, setting: 'pace' }
  project.toolBindings = [link]
  await save(null)
  const opened = await store.request({ action: 'load', id })
  assert.ok('project' in opened && opened.project)
  assert.deepEqual(opened.project.toolBindings, [link])
  const game = currentGame(opened.project)!
  const section = opened.project.sections[0]
  section.factKeys = ['Swim speed']
  const [field] = liveValues(section, gameFields(opened.project))
  assert.equal(field.value, '210')
  section.factKeys = [field.id]
  game.controls[0].value = 300
  game.controls[0].label = 'Koi speed'
  const [updated] = liveValues(section, gameFields(opened.project))
  assert.equal(updated.value, '300')
  assert.equal(updated.label, 'Koi speed')
  const { markdown } = await designMarkdown(opened.project)
  assert.equal(toolDetails(opened.project)[0].tool.controls[0].value, 300)
  assert.equal(opened.project.cartridges?.[1].controls[0].value, 210)
  assert.match(markdown, /Swim speed → Koi speed · 300 in Pondlight/)
  assert.match(markdown, /\*\*Koi speed\*\* 300/)
  game.controls.shift()
  const revised = parseProject(JSON.stringify(opened.project))
  assert.deepEqual(liveValues(revised.sections[0], gameFields(revised)), [])
  assert.deepEqual(revised.toolBindings, [link])
  assert.match(toolDetails(revised)[0].connections[0], /Inactive/)
  for (const toolBindings of [
    [link, link],
    [link, { ...link, control: 'pads' }],
    [{ ...link, gameId: '../other' }],
    [{ ...link, setting: 'constructor' }],
    [{ ...link, control: '' }],
  ]) {
    assert.throws(() => parseProject(JSON.stringify({ ...project, toolBindings })), /toolBindings/)
  }
})

test('workspace stores independent sources, linked Markdown, deduplicated images and immutable versions', async (t) => {
  const { store, project, save, root, temp, id } = await fixture(t)
  const first = await save(null, 'Draft')
  assert.equal((await readdir(join(first.folder, 'assets'))).length, 1)
  const manifest = await readFile(join(first.folder, 'project.json'), 'utf8')
  assert.doesNotMatch(manifest, /base64|function frame/)
  const source = first.files.find((f) => f.title.endsWith('Pondlight'))!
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
  const file = initial.files.find((f) => f.title.endsWith('Pondlight'))!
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

test('revisions change one playable source while preserving tools, past games and the previous version', async (t) => {
  const { store, save, project, id } = await fixture(t)
  const tool = { ...demoCartridge, id: 'tool', kind: 'tool' as const, title: 'Light editor' }
  project.cartridges!.push(tool)
  assert.equal(currentGame(project), undefined)
  assert.throws(() => gamePatch(project, tool))
  for (const activeGameId of ['tool', 'missing']) {
    assert.throws(() => parseProject(JSON.stringify({ ...project, activeGameId })), /activeGameId/)
  }
  Object.assign(
    project,
    gamePatch(project, { ...demoCartridge, kind: 'game', id: 'active', title: 'Lantern Bay' }),
  )
  const first = await save(null, 'Before')
  const original = currentGame(project)!
  assert.throws(() => applyPlan(project, [{ type: 'game', settings: { speed: 2 } }]))
  Object.assign(
    project,
    gamePatch(project, { ...original, id: 'other', code: original.code + '\n// v2', title: 'Lantern Bay 2' }),
  )
  const next = await save(first.revision)
  const reopened = await store.request({ action: 'load', id })
  assert.ok('project' in reopened && reopened.project)
  assert.equal(reopened.project.cartridges?.length, 3)
  assert.equal(reopened.project.cartridges?.[1].code, tool.code)
  assert.equal(reopened.project.activeGameId, 'active')
  assert.match(currentGame(reopened.project)!.code, /v2$/)
  const html = next.files.find((f) => f.path.endsWith('.html'))!
  assert.match(await readFile(join(next.folder, html.path), 'utf8'), /MunkyCartridge.start.*Lantern Bay 2/)
  assert.ok(next.custom)
  const restore = await store.request({
    action: 'restore',
    id,
    revision: next.revision,
    version: first.versions[0].id,
  })
  assert.ok('project' in restore && restore.project)
  assert.deepEqual(currentGame(restore.project), original)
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

test('workspace Markdown evaluates image and recorded playtest changes using the same content as the document', async (t) => {
  const { save, project } = await fixture(t)
  project.activeGameId = demoCartridge.id
  const game = currentGame(project)!
  game.assets = [{ key: 'art1', title: 'Flame', image: red }]
  const check = {
    id: 'artwork',
    gameId: game.id,
    name: 'Wait for light',
    expect: { kind: 'render' as const },
    steps: [{ frames: 6 }],
  }
  project.playtests = [check]
  project.cards = [{ id: 'flame', image: red, x: 0, y: 0, w: 40, h: 40, kind: 'image', title: 'The flame' }]
  project.sections = [
    {
      id: 'visibility',
      title: 'See the light',
      body: 'Lit on entry.',
      status: 'Verified',
      locked: true,
      factKeys: ['art/' + game.id + '/art1', checkLink(check)],
      cardIds: ['flame'],
    },
  ]
  project.readings = preserveReadings(project, project, gameFields)
  project.checkResults = [
    {
      id: check.id,
      gameId: game.id,
      check: systemVersion(check),
      game: systemVersion(game),
      time: 1,
      passed: true,
      detail: 'Startup OK',
    },
  ]
  const document = (w: Workspace) =>
    readFile(join(w.folder, w.files.find((f) => f.path.endsWith('.md'))!.path), 'utf8')
  const first = await save(null)
  const before = await document(first)
  assert.doesNotMatch(before, /Needs review|Game changed|base64/)
  assert.match(before, /Recorded playtest · Wait for light · Passed/)
  assert.match(before, /\.\.\/assets\/image-/)
  project.cartridges = [{ ...game, assets: [{ ...game.assets[0], image: green }] }]
  const next = await document(await save(first.revision))
  assert.match(next, /Needs review/)
  assert.match(next, /Game changed/)
})
