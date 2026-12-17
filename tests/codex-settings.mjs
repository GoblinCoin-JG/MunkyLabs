// Isolated studio and browser settings. Only the localhost model boundary is simulated.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { preview } from 'vite'
import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'

process.env.MUNKYLABS_AI = 'local'
process.env.MUNKYLABS_WORKSPACES = 'off'
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
const primary = {
  id: 'primary',
  name: 'Primary',
  efforts: ['low', 'medium', 'high', 'xhigh'],
  defaultEffort: 'medium',
}
const other = { id: 'other', name: 'Other', efforts: ['medium', 'high'], defaultEffort: 'medium' }
const catalog = { model: 'primary', effort: 'xhigh', models: [primary, other] }
const url = server.resolvedUrls.local[0]
const requests = [],
  errors = []
let page, browser
const button = (name, tab = page) => tab.getByRole('button', { name, exact: true })
const click = (name, tab) => button(name, tab).click()
const model = (tab = page) => tab.locator('.codex-fields select:visible').first()
const effort = (tab = page) => tab.locator('.codex-fields select:visible').last()
const shot = async (label) => {
  if (process.env.WORKSPACE_SHOTS)
    await page.screenshot({
      animations: 'disabled',
      path: join(process.env.WORKSPACE_SHOTS, 'codex-settings-' + label + '.png'),
    })
}
const fits = async () =>
  assert.ok(
    await page
      .locator('dialog')
      .evaluate((d) => d.scrollWidth <= d.clientWidth + 1 && d.getBoundingClientRect().right <= innerWidth),
  )
const verify = (endpoint, model, effort) => {
  const req = requests.at(-1)
  assert.ok(req.url().endsWith('/' + endpoint))
  assert.equal(req.headers()['x-munkylabs-model'], model)
  assert.equal(req.headers()['x-munkylabs-effort'], effort)
  assert.doesNotMatch(req.postData(), /X-MunkyLabs-|munkylabs\/codex-settings/)
}
try {
  browser = await chromium.launch({ executablePath: browserPath })
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } })
  context.setDefaultTimeout(10000)
  await context.route('**/api/studio/status', (route) =>
    route.fulfill({
      json: { available: true, provider: 'codex', catalog, model: catalog.model, background: true },
    }),
  )
  await context.route('**/api/studio/{chat,onboarding,jobs}', (route) => {
    const req = route.request()
    requests.push(req)
    if (req.url().endsWith('/chat')) return route.fulfill({ json: { reply: 'Request received.', actions: [] } })
    if (req.url().endsWith('/jobs'))
      return route.fulfill({ status: 400, json: { error: 'Stopped by local fixture.' } })
    return route.fulfill({
      json: ['A', 'B', 'C'].map((k) => ({ name: 'Pitch ' + k, premise: 'Try ' + k + '.', scene: 'city' })),
    })
  })
  page = await context.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url)
  await page.getByText('Codex connected', { exact: true }).waitFor()
  await click('Codex connection')
  await page.getByText('Extra high', { exact: true }).filter({ visible: true }).first().waitFor()
  assert.equal(await model().inputValue(), '')
  assert.equal(await effort().inputValue(), '')
  await page.setViewportSize({ width: 390, height: 844 })
  await fits()
  await shot('phone')
  await effort().selectOption('xhigh')
  await model().selectOption('other')
  await page.getByText(/Switched to automatic/).waitFor()
  assert.equal(await effort().inputValue(), '')
  assert.deepEqual(await effort().locator('option').allTextContents(), ['Automatic by task', 'Medium', 'High'])
  await effort().selectOption('high')
  await fits()
  await click('Close')
  await page.reload()
  await click('New project')
  await page.locator('.codex-options summary').filter({ hasText: 'Other · High' }).click()
  assert.equal(await effort().inputValue(), 'high')
  await fits()
  await shot('new-phone')
  const second = await context.newPage()
  await second.goto(url)
  await second.getByText('Codex connected', { exact: true }).waitFor()
  await click('Codex connection', second)
  await effort(second).selectOption('medium')
  await page.locator('.codex-options summary').filter({ hasText: 'Other · Medium' }).waitFor()
  await second.close()
  await page.setViewportSize({ width: 1366, height: 768 })
  await click('Help me find an idea')
  await click('Explore with Codex')
  await page.locator('.np-ideas').waitFor()
  verify('onboarding', 'other', 'medium')
  await page.locator('.np-ideas button').first().click()
  await click('Create project')
  await page.locator('.chat-model').filter({ hasText: 'Other · Medium' }).click()
  await model().selectOption('primary')
  await effort().selectOption('high')
  await click('Close')
  await page.getByRole('textbox', { name: 'Ask Codex', exact: true }).fill('Which color would fit?')
  await click('Review chat context')
  await page.locator('.rq-scope').filter({ hasText: 'Primary · High' }).waitFor()
  await click('Cancel')
  await click('Send message')
  await page.getByText('Request received.', { exact: true }).waitFor()
  verify('chat', 'primary', 'high')
  await page.locator('.chat-model').click()
  await click('Restore defaults')
  await click('Close')
  await page.locator('.chat-model').filter({ hasText: 'Primary · Extra high' }).waitFor()
  await click('Build game')
  await click('Review game context')
  await page.locator('.rq-scope').filter({ hasText: 'Primary · Low' }).waitFor()
  await click('Cancel')
  await page.locator('.ct-prompt .codex-options summary').filter({ hasText: 'Primary · Low' }).click()
  await model().selectOption('other')
  await effort().selectOption('high')
  await page.getByLabel('Generation mode').selectOption('1')
  await shot('build')
  await page.locator('.ct-prompt .codex-options summary').click()
  await Promise.all([page.waitForRequest('**/api/studio/jobs'), click('Generate preview')])
  verify('jobs', 'other', 'high')
  await click('Open Codex')
  await page.locator('.chat-model').click()
  catalog.models = [primary]
  await click('Check connection')
  await page
    .getByRole('dialog', { name: 'Codex connection' })
    .getByText(/Your saved choice is unavailable/)
    .waitFor()
  await click('Restore defaults')
  assert.equal(await model().inputValue(), '')
  assert.equal(await effort().inputValue(), '')
  await click('Close')
  assert.deepEqual(errors, [])
  console.log(
    'Model and effort discovery, phone, tab sync, reload, unsupported choices, brainstorm, chat, request review, job headers and reset passed.',
  )
} catch (error) {
  if (page) {
    console.log(errors, (await page.locator('body').innerText()).slice(-500))
    await shot('failure')
  }
  throw error
} finally {
  await browser?.close()
  await server.close()
}
