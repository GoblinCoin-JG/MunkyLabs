// Run after npm run build. Everything lives in a disposable local library.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const root = await mkdtemp(join(tmpdir(), 'munky-browser-'))
process.env.MUNKYLABS_AI = 'local'
process.env.MUNKYLABS_WORKSPACES = root
const start = () => preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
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
  // Simulate an existing IndexedDB-only installation on the same origin.
  await page.route('**/api/studio/workspaces', (r) => r.fulfill({ json: { disabled: true } }))
  await page.goto(server.resolvedUrls.local[0])
  await note('Old browser note')
  await version('From browser')
  await page.unroute('**/api/studio/workspaces')
  await page.reload()
  await saved()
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
  await click('Codex builds')
  await page.getByText('New 2D game', { exact: true }).click()
  await click('Try example')
  await click('Save to project')
  await button('Start game').waitFor()
  await click('Canvas')
  await saved()
  await version('With game')
  await note('Later change')
  await saved()
  const disk = async () => JSON.parse(await readFile(join(folder, 'project.json'), 'utf8'))
  const head = await disk()
  assert.deepEqual(
    head.versions.map((v) => v.label),
    ['With game', 'From browser'],
  )
  assert.equal((await readdir(join(folder, 'assets'))).length, 3)
  assert.ok(
    (await readFile(join(folder, head.current.data.cartridges[0].code), 'utf8')).includes('function frame'),
  )
  const filePage = await open()
  await filePage.goto(
    pathToFileURL(join(folder, head.current.files.find((f) => f.path.endsWith('.html')).path)).href,
  )
  await filePage.locator('#score').filter({ hasText: 'Windward' }).waitFor()
  await filePage.close()
  console.log('Migrated existing project, verified actual source, assets, Markdown, versions and offline launcher')
  await page.close()
  await server.close()
  server = await start()
  page = await open()
  await page.goto(server.resolvedUrls.local[0])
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
  await click('Pondlight')
  await click('Start game')
  await page.locator('.ct-stage .ct-panelbar').waitFor()
  await click('Canvas')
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
  await page.getByPlaceholder('Untitled project').fill('Rain Garden')
  await page.locator('#guided').uncheck()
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
