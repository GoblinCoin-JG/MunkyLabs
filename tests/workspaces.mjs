// Run after npm run build. Everything lives in a disposable local library.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { preview } from 'vite'
import { WorkspaceStore } from '../server/workspaces.ts'
import { createProject, windward } from '../src/model.ts'
import { demoCartridge } from '../src/engine/cartridge/demo.ts'

const root = await mkdtemp(join(tmpdir(), 'munky-browser-'))
process.env.MUNKYLABS_AI = 'local'
process.env.MUNKYLABS_WORKSPACES = root
const start = () => preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const browser = await chromium.launch({
  executablePath: browserPath,
  args: ['--enable-unsafe-swiftshader'],
})
let server, page
const errors = []
const open = async () => {
  const current = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  current.setDefaultTimeout(10000)
  current.on('pageerror', (e) => errors.push(e.message))
  return current
}
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const saved = async () => {
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
}
const shot = async (name) => {
  if (process.env.WORKSPACE_SHOTS)
    await page.screenshot({ path: join(process.env.WORKSPACE_SHOTS, name + '.png') })
}
async function seedCache(page, studio) {
  await page.evaluate(async (data) => {
    const db = await new Promise((ok, fail) => {
      const req = indexedDB.open('keyval-store')
      req.onsuccess = () => ok(req.result)
      req.onerror = () => fail(req.error)
    })
    const tx = db.transaction('keyval', 'readwrite')
    tx.objectStore('keyval').put(data, 'ml-studio-v1')
    await new Promise((ok, fail) => {
      tx.oncomplete = ok
      tx.onerror = () => fail(tx.error)
    })
    db.close()
  }, studio)
  await page.reload()
}
const cache = (project) => ({ projects: [project], id: project.id, profile: { name: 'Test', initials: 'T' } })
async function note(title) {
  await click('Add sticky note (N)')
  await page.getByLabel('Title', { exact: true }).fill(title)
  await click('Save')
  await page.getByText(title, { exact: true }).first().waitFor()
}
async function version(name) {
  await click('Project history')
  await page.getByLabel('Version name').fill(name)
  await click('Save version')
  await click('Close')
  await saved()
}
try {
  server = await start()
  page = await open()
  await page.goto(server.resolvedUrls.local[0])
  await button('Open Windward demo').waitFor()
  await shot('library-start')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('library-mobile')
  await click('Studio guide')
  await page.getByText('Keyboard shortcuts').click()
  await page.getByText('Search this project').waitFor()
  await click('Close')
  await click('Codex connection')
  await page.getByRole('dialog', { name: 'Codex connection' }).waitFor()
  await click('Close')
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('New project')
  await click('Cancel')
  await page.reload()
  await button('New project').waitFor()
  assert.deepEqual(await readdir(root), [])
  await seedCache(page, cache(windward()))
  await button('Open Windward demo').waitFor()
  assert.deepEqual(await readdir(root), [])
  console.log('Empty library, canceled creation and an old untouched sample wrote no folders')
  // Simulate an existing IndexedDB-only installation on the same origin.
  await page.route('**/api/studio/workspaces', (r) => r.fulfill({ json: { disabled: true } }))
  await page.goto(server.resolvedUrls.local[0])
  for (const title of ['New garden', 'Imported garden']) {
    if (title === 'New garden') {
      await click('New project')
      await click('Give me a blank workspace')
      await page.getByPlaceholder('Untitled project').fill(title)
      await click('Create project')
    } else {
      const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('Import project')])
      await chooser.setFiles({
        name: 'garden.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(createProject(title, '', 'puzzle'))),
      })
    }
    await saved()
    await page.reload()
    await page.locator('.project-pick').filter({ hasText: title }).waitFor()
    await saved()
    await click('Studio settings')
    await click('Delete')
    await click('Delete project')
    await button('Import project').waitFor()
  }
  assert.deepEqual(await readdir(root), [])
  console.log('Created and imported projects directly from the browser-only chooser')
  await click('Open Windward demo')
  await note('Old browser note')
  await version('From browser')
  await page.unroute('**/api/studio/workspaces')
  await page.reload()
  await saved()
  await click('Studio settings')
  await click('Archive')
  await click('Archive project')
  await button('New project').waitFor()
  await page.reload()
  await button('Open Windward demo').waitFor()
  assert.deepEqual(await readdir(root), ['game-windward'])
  const store = new WorkspaceStore(root, join(process.cwd(), 'public'))
  const { project: demo } = await store.request({ action: 'load', id: 'windward' })
  const oldName = 'Windward · Browser copy · Browser copy'
  const stale = { ...demo, id: 'old-copy', name: oldName, game: { ...demo.game, title: oldName } }
  stale.cover = 'data:image/webp;base64,' + (await readFile('public/art/isles.webp')).toString('base64')
  await seedCache(page, { ...cache(stale), projects: [windward(), stale] })
  await button('Open Windward demo').waitFor()
  assert.deepEqual(await readdir(root), ['game-windward'])
  assert.equal((await store.list()).projects[0].archived, true)
  await click('Open Windward demo')
  await page.getByText('Old browser note', { exact: true }).waitFor()
  await saved()
  assert.deepEqual(await readdir(root), ['game-windward'])
  console.log('Last archive stayed empty, explicit demo selection reused the saved project')
  await click('Project files')
  await page.getByText('Local workspace').waitFor()
  const folder = await page.locator('.wf-folder code').innerText()
  assert.equal(folder, join(root, 'game-windward'))
  await page.locator('.wf-row').filter({ hasText: 'Game setup' }).click()
  assert.match(await page.locator('.wf pre').innerText(), /MunkyGame.start/)
  await click('All files')
  await page.locator('.wf-row').filter({ hasText: 'Project cover' }).click()
  await page.locator('.wf img').evaluate((el) => el.decode())
  await click('All files')
  await page.locator('.wf-row').filter({ hasText: 'Game design document' }).click()
  assert.match(await page.locator('.wf pre').innerText(), /Old browser note/)
  await click('Close')
  await click('Current game')
  await click('Edit with Codex')
  await page.getByLabel('Ask Codex', { exact: true }).fill('Try a sunset sky')
  await click('Send message')
  await click('Apply')
  await saved()
  const disk = async () => JSON.parse(await readFile(join(folder, 'project.json'), 'utf8'))
  const changed = await disk()
  assert.equal(changed.kind, 'flight3d')
  assert.equal(changed.current.data.activeGameId, undefined)
  assert.match(await readFile(join(folder, changed.current.entry), 'utf8'), /sunset/)
  await page.route('**/api/studio/status', (r) => r.fulfill({ json: { available: true, provider: 'codex' } }))
  await page.route('**/api/studio/cartridge', (r) => r.fulfill({ json: demoCartridge }))
  await page.reload()
  await click('Current game')
  await page.locator('.ct-world canvas').waitFor()
  await shot('builtin-current')
  await click('Adapt to custom game')
  await page.locator('#custom-brief').fill('Adapt my game for a koi pond.')
  await page.locator('.ct-root').getByText('Preview adaptation').click()
  await click('Apply to game')
  await page.getByRole('dialog', { name: 'Review linked changes' }).waitFor()
  assert.equal((await disk()).current.data.activeGameId, undefined)
  await click('Apply linked changes')
  await button('Start game').waitFor()
  await click('Back')
  await saved()
  await version('With game')
  await note('Later change')
  await saved()
  const head = await disk()
  assert.deepEqual(
    head.versions.map((v) => v.label),
    ['With game', 'Before game edit', 'Before Codex edit', 'From browser'],
  )
  assert.equal(head.current.data.activeGameId, head.current.data.cartridges[0].id)
  assert.equal((await readdir(join(folder, 'assets'))).length, 3)
  assert.ok(
    (await readFile(join(folder, head.current.data.cartridges[0].code), 'utf8')).includes('function frame'),
  )
  const filePage = await open()
  await filePage.goto(
    pathToFileURL(join(folder, head.current.files.find((f) => f.path.endsWith('.html')).path)).href,
  )
  await filePage.locator('#title').filter({ hasText: 'Pondlight' }).waitFor()
  await filePage.locator('#score').filter({ hasText: '0 / 7' }).waitFor()
  await filePage.close()
  console.log('Migrated existing project, verified actual source, assets, Markdown, versions and offline launcher')
  await page.close()
  await server.close()
  server = await start()
  page = await open()
  await page.goto(server.resolvedUrls.local[0])
  // Another browser's explicit demo choice must not force a new browser into it.
  await button('Open Windward demo').waitFor()
  assert.equal((await disk()).revision, head.revision)
  await click('Open Windward demo')
  await page.getByText('Later change', { exact: true }).waitFor()
  await saved()
  await click('Project files')
  await shot('files')
  await page.locator('.wf-row').filter({ hasText: 'Pondlight' }).click()
  assert.match(await page.locator('.wf pre').innerText(), /function frame/)
  await shot('source')
  await click('All files')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('files-mobile')
  assert.ok(await page.locator('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('Close')
  await click('Playtest')
  await click('Start game')
  await page.locator('.ct-stage .ct-panelbar').waitFor()
  await click('Stop')
  await click('Project history')
  page.once('dialog', (d) => d.accept())
  await page.locator('.version-entry').filter({ hasText: 'From browser' }).getByText('Restore').click()
  await page.getByText('Later change', { exact: true }).waitFor({ state: 'hidden' })
  await saved()
  assert.equal((await disk()).versions[0].label, 'Before restore')
  await click('Project history')
  await shot('history')
  await page.locator('.version-entry').filter({ hasText: 'With game' }).getByText('Open copy').click()
  await page.locator('.project-pick').filter({ hasText: 'With game' }).waitFor()
  await saved()
  assert.equal((await readdir(root)).length, 2)
  await click('Studio settings')
  await click('Archive')
  await click('Archive project')
  await saved()
  await page.locator('.project-pick').click()
  await page.getByText('Restore project and versions').click()
  await page.locator('.project-pick').filter({ hasText: 'With game' }).waitFor()
  await saved()
  console.log(
    'Fresh browser and restarted server, build playback, restore, independent copy, archive and recovery passed',
  )
  const oldPage = page
  page = await open()
  await page.goto(server.resolvedUrls.local[0])
  await saved()
  await page.locator('.project-pick').filter({ hasText: 'With game' }).waitFor()
  await note('First writer')
  await saved()
  await page.close()
  page = oldPage
  await note('Second writer')
  await page.getByText('Disk save failed', { exact: true }).waitFor()
  await click('Project files')
  await click('Keep both copies')
  await saved()
  await page.locator('.project-pick').filter({ hasText: 'Browser copy' }).waitFor()
  assert.equal((await readdir(root)).length, 3)
  assert.deepEqual(errors, [])
  console.log('Conflicting edit preserved as separate project')
  await page.reload()
  await saved()
  await page.getByText('Second writer', { exact: true }).waitFor()
  await page.locator('.project-pick').click()
  await page.getByLabel('Project order').selectOption('name')
  await page.getByRole('searchbox', { name: 'Find a project' }).fill('With game')
  await shot('library-switcher')
  await page
    .locator('.project-list button')
    .filter({ hasText: 'With game' })
    .filter({ hasNotText: 'Browser copy' })
    .click()
  await page.getByText('First writer', { exact: true }).waitFor()
  assert.equal(await page.getByText('Second writer', { exact: true }).count(), 0)
  await saved()
  await page.locator('.project-pick').click()
  await click('New project')
  await click('Give me a blank workspace')
  await page.getByPlaceholder('Untitled project').fill('Rain Garden')
  await click('Create project')
  await saved()
  await click('Project files')
  await page.getByText('Local workspace').waitFor()
  const created = await page.locator('.wf-folder code').innerText()
  assert.notEqual(created, folder)
  assert.equal((await readdir(join(created, 'assets'))).length, 0)
  assert.equal((await readdir(join(created, 'versions'))).length, 0)
  assert.equal((await readdir(root)).length, 4)
  assert.deepEqual(errors, [])
  console.log('On-demand project switching, both edits and empty project isolation passed')
  await click('Close')
  const id = JSON.parse(await readFile(join(created, 'project.json'), 'utf8')).current.data.id
  const { project, workspace } = await store.request({ action: 'load', id })
  const reordered = Object.fromEntries(Object.entries(project).reverse())
  await seedCache(page, cache(reordered))
  await saved()
  assert.equal((await store.request({ action: 'load', id })).workspace.revision, workspace.revision)
  assert.equal((await readdir(root)).length, 4)
  const pending = { ...project, description: 'One field changed' }
  await seedCache(page, { ...cache(pending), basedOn: { [id]: workspace.revision } })
  await saved()
  assert.equal((await store.request({ action: 'load', id })).project.description, pending.description)
  assert.equal((await readdir(root)).length, 4)
  const conflict = { ...project, description: 'Another edit from the old revision' }
  for (let i = 0; i < 2; i++) {
    await seedCache(page, { ...cache(conflict), basedOn: { [id]: workspace.revision } })
    await saved()
    const matches = (await store.list()).projects.filter((w) => w.name === 'Rain Garden · Browser copy')
    assert.equal(matches.length, 1)
    const recovered = await store.request({ action: 'load', id: matches[0].id })
    assert.equal(recovered.project.description, conflict.description)
    assert.equal((await store.request({ action: 'load', id })).project.description, pending.description)
    assert.equal((await readdir(root)).length, 5)
  }
  assert.deepEqual(errors, [])
  console.log('Replayed stale caches, saved a one-field edit, and preserved a real conflict exactly once')
} catch (error) {
  if (page && !page.isClosed()) {
    console.error((await page.locator('body').innerText()).slice(-1800), errors)
    await shot('workspace-failure')
  }
  throw error
} finally {
  await browser.close()
  await server?.close()
  await rm(root, { recursive: true, force: true })
}
