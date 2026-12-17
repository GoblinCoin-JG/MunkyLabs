// Build first. Local storage and the player are real. A manually released
// model response makes it deterministic to switch tabs and projects mid-build.
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { preview } from 'vite'
import { WorkspaceStore } from '../server/workspaces.ts'

const title = 'Glasshouse'
const brief = 'Tap a prism twice to light the room.'
const other = 'Harbor'
const otherBrief = 'Gather shells along a quiet beach.'
const draft = (attempt) => ({
  id: 'prism-' + attempt,
  title: attempt === 1 ? 'Sun Catcher' : 'Golden Prism',
  description: brief,
  controls: [{ key: 'power', label: 'Brightness', value: 2, min: 1, max: 5, step: 1 }],
  code: [
    'let taps=0',
    'function frame(i){',
    'if(i.pointer.tap)taps++',
    'return {score:taps,goal:2,won:taps>=2,hint:"Tap the prism",commands:[',
    '["gradient","#225668","#14223f"],["circle",480,270,125,"#fcdf85"],',
    '["poly",[480,168,580,348,380,348],"#fff2b9"]]}',
    '}',
  ].join('\n'),
})

const root = await mkdtemp(join(tmpdir(), 'ml-jobs-'))
process.env.MUNKYLABS_AI = 'local'
process.env.MUNKYLABS_WORKSPACES = root
const store = new WorkspaceStore(root, resolve('public'))
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const url = server.resolvedUrls.local[0]
const requests = []
const errors = []
const { promise: gate, resolve: release } = Promise.withResolvers()
const late = Promise.withResolvers()
let browser, page
const button = (name, tab = page) => tab.getByRole('button', { name, exact: true })
const click = (name, tab = page) => button(name, tab).click()
const saved = (tab = page) => tab.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
const review = (tab = page) => tab.getByText('Review your first game', { exact: true })
async function commit(name) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) =>
        r.url().endsWith('/api/studio/workspaces') &&
        r.request().method() === 'POST' &&
        r.request().postDataJSON()?.action === 'save',
    ),
    click(name),
  ])
  assert.equal(response.status(), 200)
  await saved()
}
async function create(name, text) {
  await click('New project')
  await click('I have an idea')
  await page.getByPlaceholder('Untitled project').fill(name)
  await page.locator('dialog textarea').fill(text)
  assert.equal(await page.getByLabel('Starting game').count(), 0)
  await commit('Create project')
  return (await store.list()).projects.find((p) => p.name === name)
}
async function choose(name) {
  await page.locator('.project-pick').click()
  await page.locator('.project-list button').filter({ hasText: name }).click()
  await page.locator('.project-pick').filter({ hasText: name }).waitFor()
  await saved()
}
async function unchanged(workspace) {
  const { project, workspace: disk } = await store.request({ action: 'load', id: workspace.id })
  assert.equal(disk.revision, workspace.revision)
  assert.equal(project.concept, true)
  assert.equal(project.activeGameId, undefined)
  assert.equal(project.cartridges?.length || 0, 0)
  assert.deepEqual(disk.versions, [])
}
async function noJob(text, tab = page) {
  await button('Build game', tab).waitFor()
  assert.equal(await button('View generation', tab).count(), 0)
  await click('Build game', tab)
  await button('Generate preview', tab).waitFor()
  assert.equal(await tab.locator('#custom-brief').inputValue(), text)
  assert.equal(await review(tab).count(), 0)
  assert.doesNotMatch(await tab.locator('body').innerText(), /Sun Catcher|Golden Prism/)
}
async function play(attempt) {
  await review().waitFor()
  await page.getByRole('heading', { name: draft(attempt).title, exact: true }).waitFor()
  await click('Start game')
  await page.locator('.ct-hint').filter({ hasText: 'Tap the prism' }).waitFor()
  const canvas = page.locator('.ct-stage canvas')
  await canvas.click()
  await page.locator('.ct-stage .ct-panelbar').filter({ hasText: '1 / 2' }).waitFor()
  await canvas.click()
  await page.locator('.ct-won').filter({ hasText: 'Play again' }).waitFor()
}

try {
  browser = await chromium.launch({ executablePath: browserPath })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  context.setDefaultTimeout(10000)
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)))
  await context.route('**/api/studio/status', (r) => r.fulfill({ json: { available: true, provider: 'codex' } }))
  await context.route('**/api/studio/cartridge', async (route) => {
    const attempt = requests.push(route.request().postDataJSON())
    if (attempt === 1) await gate
    await route.fulfill({
      json:
        attempt === 3
          ? { ...requests[2].previous, code: 'function frame(){throw Error("Bad preview")}' }
          : draft(attempt),
    })
  })
  await context.route('**/api/studio/chat', async (route) => {
    await late.promise
    await route.fulfill({
      json: { reply: 'Late response', actions: [{ type: 'note', title: 'Late note', text: 'Sunlit' }] },
    })
  })
  page = await context.newPage()
  await page.goto(url)
  const second = await create(other, otherBrief)
  await page.locator('.project-pick').click()
  const first = await create(title, brief)
  await click('Build game')
  await Promise.all([page.waitForRequest('**/api/studio/cartridge'), click('Generate preview')])
  await click('Idea canvas')
  await click('View generation')
  await page.locator('.ct-prompt').getByText('Cancel', { exact: true }).waitFor()
  await click('Design doc')
  await button('View generation').waitFor()
  assert.equal(requests.length, 1)

  // Share cookies and IndexedDB with the original tab. The model task and
  // its draft belong only to the tab and project that requested them.
  const another = await context.newPage()
  await another.goto(url)
  await another.locator('.project-pick').filter({ hasText: title }).waitFor()
  await noJob(brief, another)
  await choose(other)
  await noJob(otherBrief)
  const response = page.waitForResponse('**/api/studio/cartridge')
  release()
  const complete = await response
  assert.equal(complete.status(), 200)
  await complete.finished()
  await click('Design doc')
  assert.equal(await button('View generation').count(), 0)
  await unchanged(second)
  await choose(title)
  await click('View generation')
  await review().waitFor()
  await unchanged(first)
  await another.reload()
  await another.locator('.project-pick').filter({ hasText: title }).waitFor()
  await noJob(brief, another)
  await another.close()
  console.log('Pending and completed generation stayed in the originating project and tab')

  await page.reload()
  await button('Build game').waitFor()
  if (!(await review().isVisible())) await click('Build game')
  await play(1)
  assert.equal(requests.length, 1)
  await click('Discard')
  await button('Generate preview').waitFor()
  await page.reload()
  await noJob(brief)
  await unchanged(first)
  console.log('Recovered the same playable draft after reload and discarded it without changing the concept')

  await click('Generate preview')
  await play(2)
  await commit('Apply to game')
  await page.reload()
  await click('Current game')
  await page.getByRole('heading', { name: draft(2).title, exact: true }).waitFor()
  assert.equal(await review().count(), 0)
  await click('Idea canvas')
  assert.equal(await button('View generation').count(), 0)
  assert.equal(requests.length, 2)
  for (const req of requests) {
    assert.equal(req.kind, 'game')
    assert.equal(req.previous, undefined)
    assert.equal(JSON.parse(req.context).project, title)
  }
  const { project, workspace } = await store.request({ action: 'load', id: first.id })
  assert.equal(project.cartridges.length, 1)
  assert.equal(project.cartridges[0].id, project.activeGameId)
  assert.equal(project.cartridges[0].title, draft(2).title)
  assert.deepEqual(
    workspace.versions.map((v) => v.label),
    ['Before first game'],
  )
  await unchanged(second)
  assert.equal((await store.list()).projects.length, 2)
  assert.deepEqual(errors, [])
  console.log('Retry applied only the second draft, preserved the original brief, and cleared the job')
  await click('Current game')
  await page.locator('#custom-brief').fill('Test an invalid draft')
  await page.locator('.ct-prompt').getByRole('button', { name: 'Preview edit' }).click()
  await button('Discard').waitFor()
  await click('Start game')
  await button('Try again').waitFor()
  assert.ok(await button('Apply to game').isDisabled())
  await click('Idea canvas')
  await click('Playtest')
  await page.getByRole('slider', { name: 'Brightness' }).press('ArrowRight')
  assert.equal(await button('Save settings').count(), 0)
  await button('View generation').waitFor()
  await page.reload()
  await click('View generation')
  await button('Discard').waitFor()
  assert.ok(await button('Apply to game').isDisabled())
  await click('Discard')
  console.log('A failed preview stays blocked after navigation, tuning and reload')
  await click('Idea canvas')
  if (!(await page.locator('.mode-button').isVisible())) await click('Open Codex')
  await page.locator('.mode-button').click()
  await page.getByRole('button', { name: /^Executor/ }).click()
  await page.locator('.chat-pane textarea').fill('Add this note')
  const [inFlight] = await Promise.all([page.waitForRequest('**/api/studio/chat'), commit('Send message')])
  await click('Project history')
  page.once('dialog', (d) => d.accept())
  await page
    .locator('.version-entry')
    .filter({ hasText: 'Before first game' })
    .getByText('Restore', { exact: true })
    .click()
  await button('Build game').waitFor()
  await saved()
  // Restoring can abort the browser request. Some response paths can still
  // complete. Neither case may write to the restored conversation or game.
  late.resolve()
  const reply = await inFlight.response()
  if (reply) {
    assert.ok(reply.ok())
    await reply.finished()
  } else assert.match(inFlight.failure()?.errorText || '', /ABORTED|CANCEL/i)
  await button('Send message').waitFor()
  assert.doesNotMatch(await page.locator('body').innerText(), /Late response|Late note|Add this note/)
  const restored = (await store.request({ action: 'load', id: first.id })).project
  assert.ok(restored.concept)
  assert.deepEqual(restored.messages, [])
  assert.deepEqual(errors, [])
  console.log('Restoring mid-request prevented a late Executor reply from overwriting the restored project')
} catch (error) {
  if (page && !page.isClosed()) console.error((await page.locator('body').innerText()).slice(-1350), errors)
  throw error
} finally {
  late.resolve()
  release()
  await browser?.close()
  await server.close()
  assert.equal(dirname(resolve(root)), resolve(tmpdir()))
  await rm(root, { recursive: true, force: true })
}
