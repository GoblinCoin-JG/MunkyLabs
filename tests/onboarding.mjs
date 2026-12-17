// Test the production UI and real persistence in a disposable library. No live AI or personal games.
import assert from 'node:assert/strict'
import { mkdtemp, rm, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { browserPath } from '../scripts/browser.mjs'
import { WorkspaceStore } from '../server/workspaces.ts'
import { starter } from '../src/workshop/plannerModel.ts'

const preferences = 'Peaceful travel, no timers'
const ideas = [
  { name: 'Moon market', premise: 'Sell herbs from a night train.', scene: 'city' },
  { name: 'Cloud captain', premise: 'Sail the sky for new seeds.', scene: 'hills' },
  { name: 'Drift gardens', premise: 'Plant a star garden.', scene: 'orbit' },
]
const plan = {
  ...ideas[0],
  loop: 'Buy seeds, tend plants and trade bundles.',
  feel: 'Set your own pace.',
  art: 'Soft lantern light.',
  first: {
    title: 'First trade',
    details: 'Grow one plant and trade it.',
    goal: 'One customer leaves with a new plant.',
  },
  question: 'What grows in the first pot?',
  options: ['Mint', 'Basil'],
  editors: [
    { ...starter('table'), title: 'Herb market' },
    { ...starter('path'), title: 'Rail line' },
  ],
}
const mint = { ...plan, loop: 'Grow mint for passengers.' }
const root = await mkdtemp(join(tmpdir(), 'ml-onboarding-'))
process.env.MUNKYLABS_AI = 'local'
process.env.MUNKYLABS_WORKSPACES = root
const store = new WorkspaceStore(root, join(process.cwd(), 'public'))
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const calls = [],
  errors = [],
  builds = []
let browser, page
const { promise: delayed, resolve: release } = Promise.withResolvers()
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const open = async () => {
  await page.locator('.project-pick').click()
  await click('New project')
}
const close = () => page.locator('dialog').getByRole('button', { name: 'Close', exact: true }).click()
const saved = async () => {
  const [res] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/api/studio/workspaces') && r.request().postDataJSON()?.action === 'save',
    ),
    click('Create project'),
  ])
  assert.equal(res.status(), 200)
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
}
const shot = async (label) => {
  if (process.env.WORKSPACE_SHOTS)
    await page.screenshot({
      animations: 'disabled',
      path: join(process.env.WORKSPACE_SHOTS, 'onboarding-' + label + '.png'),
    })
}
const fit = async () => {
  const fits = await page.locator('dialog').evaluate((d) => {
    const body = d.querySelector('.np-body')
    return (
      body.scrollWidth <= body.clientWidth + 1 &&
      d.scrollWidth <= d.clientWidth + 1 &&
      d.querySelector('.np-footer').getBoundingClientRect().bottom <= innerHeight + 1
    )
  })
  assert.ok(fits)
}
try {
  browser = await chromium.launch({ executablePath: browserPath })
  page = await browser.newPage({ viewport: { width: 1366, height: 768 } })
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/api/studio/status', (r) => r.fulfill({ json: { available: true, provider: 'codex' } }))
  await page.route('**/api/studio/cartridge', (r) => {
    builds.push(r.request().postDataJSON())
    return r.abort()
  })
  await page.route('**/api/studio/onboarding', async (r) => {
    const req = r.request().postDataJSON()
    calls.push(req)
    if (req.brief === 'Cancel me') await delayed
    if (req.brief === 'Bad response') return r.fulfill({ json: { code: 'invalid' } })
    await r.fulfill({ json: req.action === 'explore' ? ideas : req.feedback ? mint : plan }).catch(() => {})
  })
  await page.goto(server.resolvedUrls.local[0])
  await click('New project')
  await button('I have an idea').waitFor()
  await shot('start')
  await click('I have an idea')
  const brief = page.locator('dialog textarea')
  assert.equal(await page.getByLabel('Starting game').count(), 0)
  await brief.fill('Cancel me')
  const sent = page.waitForRequest('**/api/studio/onboarding')
  await click('Develop with Codex')
  await sent
  await click('Stop')
  release()
  await brief.fill('Bad response')
  await click('Develop with Codex')
  await page.getByText(/workspace was incomplete/).waitFor()
  assert.equal(await brief.inputValue(), 'Bad response')
  await close()
  assert.equal((await store.list()).projects.length, 0)
  await click('New project')
  await click('Discard')
  await click('Help me find an idea')
  await brief.fill(preferences)
  await click('Explore with Codex')
  await page.getByRole('button', { name: /Moon market/ }).click()
  assert.deepEqual(calls.at(-1), { action: 'explore', preferences, avoid: [] })
  await click('Develop with Codex')
  await click('Refine with Codex')
  assert.deepEqual(calls.at(-1), { action: 'develop', brief: plan.premise, name: plan.name, preferences })
  assert.ok(await page.getByLabel('Revision notes').evaluate((el) => el === document.activeElement))
  await click('Mint')
  await click('Revise with Codex')
  await page.getByText(mint.loop, { exact: false }).first().waitFor()
  assert.deepEqual(calls.at(-1).prior, plan)
  assert.equal(calls.at(-1).preferences, preferences)
  assert.equal(calls.at(-1).feedback, 'Mint')
  await click('Undo last revision')
  await page.getByText(plan.loop, { exact: false }).first().waitFor()
  await page.getByLabel('Include Rail line').uncheck()
  await page.locator('.np-data summary').first().click()
  await page.locator('.np-data').getByText(/Amber/).waitFor()
  await fit()
  await shot('review')
  await page.setViewportSize({ width: 390, height: 844 })
  await fit()
  await shot('phone')
  await page.setViewportSize({ width: 1366, height: 768 })
  await close()
  await page.reload()
  await click('New project')
  await click('Give me a blank workspace')
  await saved()
  const [blank] = (await store.list()).projects
  assert.equal(blank.name, 'Untitled project')
  const empty = (await store.request({ action: 'load', id: blank.id })).project
  assert.ok(empty.concept && !empty.cards.length && !empty.sections.length && !empty.editorPlans)
  await open()
  await page.getByText('Resume draft').click()
  assert.equal(await page.getByLabel('Include Rail line').isChecked(), false)
  await click('Back')
  await page.locator('dialog input[type=text],dialog input:not([type])').first().press('Enter')
  await click('Back')
  await page.getByRole('button', { name: /Moon market · Return to draft/ }).click()
  await click('Return to review')
  assert.equal(await page.getByLabel('Include Rail line').isChecked(), false)
  assert.equal(calls.length, 5)
  await saved()
  const list = (await store.list()).projects
  assert.equal(list.length, 2)
  const work = list.find((p) => p.name === plan.name)
  const p = (await store.request({ action: 'load', id: work.id })).project
  assert.ok(p.concept && !p.activeGameId)
  const src = await readdir(join(work.folder, 'src'))
  assert.equal(src.length, 1)
  assert.match(src[0], /^editor-plans-[a-f0-9]{64}\.json$/)
  assert.equal(p.cards.length, 4)
  assert.equal(p.tasks[0].goal, plan.first.goal)
  assert.ok(p.sections.some((s) => s.body === preferences))
  assert.deepEqual(p.editorPlans, [plan.editors[0]])
  await page.reload()
  await page.locator('.nav-buttons').getByRole('button', { name: 'Herb market', exact: true }).click()
  await page.getByRole('dialog', { name: /Plan an editor ·/ }).waitFor()
  await click('Cancel')
  await click('Prepare first prototype')
  assert.match(await page.locator('#custom-brief').inputValue(), /First trade/)
  assert.ok(await page.getByLabel('Include Herb market').isChecked())
  await shot('brief')
  await open()
  assert.equal(await page.getByText('Resume draft').count(), 0)
  await click('I have an idea')
  await brief.fill('Manual concept')
  await page.getByPlaceholder('Untitled project 2').fill('moon MARKET')
  assert.ok(await button('Create project').isDisabled())
  await click('Use moon MARKET 2')
  await saved()
  assert.equal((await store.list()).projects.length, 3)
  assert.equal(calls.length, 5)
  assert.deepEqual(builds, [])
  assert.deepEqual(errors, [])
  console.log(
    'Verified three starts, cancellation, invalid response recovery, creative preferences, review, undo, tab resume, blank isolation, names, disk persistence and first prototype handoff.',
  )
} catch (e) {
  if (page) {
    await shot('failure')
    console.log(errors, (await page.locator('body').innerText()).slice(-470))
  }
  throw e
} finally {
  release?.()
  await browser?.close()
  await server.close()
  await rm(root, { recursive: true, force: true, maxRetries: 3 })
}
