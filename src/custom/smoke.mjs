// Run with a local dev or preview server. Mock generation only. The browser
// still exercises the real worker, frame captures, downloads and persistence.
import assert from 'node:assert/strict'
import { demoCartridge } from '../engine/cartridge/demo.ts'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { browserPath } from '../../scripts/browser.mjs'

const browser = await chromium.launch({
  executablePath: browserPath,
  args: ['--disable-dev-shm-usage'],
})
const page = await browser.newPage({ viewport: { width: 1180, height: 820 } })
try {
  page.setDefaultTimeout(10000)
  const shot = async (name) => {
    if (process.env.WORKSPACE_SHOTS)
      await page.screenshot({ path: process.env.WORKSPACE_SHOTS + '/' + name + '.png' })
  }
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const errors = []
  let starts = 0
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('request', (request) => {
    if (request.url().endsWith('/cartridge.js')) starts++
  })
  await page.route('**/api/studio/workspaces', (route) => route.fulfill({ json: { disabled: true } }))
  await page.route('**/api/studio/status', (route) => route.fulfill({ json: { available: true } }))
  const requests = []
  const chats = []
  await page.route('**/api/studio/chat', (route) => {
    chats.push(route.request().postDataJSON())
    return route.fulfill({
      json: { reply: 'Preview a change to your current game.', actions: [{ type: 'editGame' }] },
    })
  })
  await page.route('**/api/studio/cartridge', (route) => {
    const input = route.request().postDataJSON()
    requests.push(input)
    const { previous, kind } = input
    return route.fulfill({
      json: previous
        ? {
            ...previous,
            title: kind === 'game' ? 'Koi Crossing' : 'Revised tool',
            code: previous.code.replace('Tap the water', 'Tap the koi pond') + '\n// Updated by Codex',
          }
        : demoCartridge,
    })
  })
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000')
  await click('Open Windward demo')
  await click('Tool workshop')
  await button('New custom tool').waitFor()
  assert.equal(await button('Codex builds').count(), 0)
  assert.equal(await page.getByText('New 2D game', { exact: true }).count(), 0)
  await shot('workshop')
  for (const type of ['tool', 'game']) {
    const tool = type === 'tool'
    const initialStarts = starts
    if (tool) {
      await click('New custom tool')
      await click('Try example')
    } else {
      await click('Idea canvas')
      if (await button('Open Codex').isVisible()) await click('Open Codex')
      await page.getByLabel('Ask Codex').fill('Adapt this project to a koi pond in 2D')
      await click('Send message')
      await button('Preview edit').waitFor()
      assert.equal(requests.filter((r) => r.kind === 'game').length, 0)
      await click('Preview edit')
      await page.locator('.ct-review').waitFor()
      assert.match(requests.at(-1).context, /Windward/)
      assert.equal(requests.at(-1).previous, undefined)
      await shot('preview')
    }
    assert.equal(starts, initialStarts, 'Opening a draft must wait for explicit start')
    await click('Start ' + type)
    await page.locator('.ct-stage .ct-panelbar').waitFor()
    await click('Pause preview')
    await click('Resume preview')
    await click('Restart')
    await page.locator('.ct-slider input').first().press('ArrowLeft')
    await click('Save frame to storyboard')
    await page.getByText('Frame added to the storyboard').waitFor()
    await click('Add frame to idea canvas')
    await page.getByText('Frame added to the idea canvas').waitFor()
    const downloads = [['Save frame as PNG', '.png']]
    if (tool) downloads.push(['Export HTML', '.html'])
    for (const [label, suffix] of downloads) {
      const [file] = await Promise.all([page.waitForEvent('download'), click(label)])
      assert(file.suggestedFilename().endsWith(suffix))
    }
    const before = starts
    await click(tool ? 'Save to project' : 'Apply to game')
    if (!tool) await click('Apply linked changes')
    await page.locator('.ct-review').waitFor({ state: 'hidden' })
    await button('Start ' + type).waitFor()
    assert.equal(starts, before + 1, 'Applying a draft runs one isolated startup check')
    const revise = () => page.locator('.ct-prompt button[type="submit"]').click()
    await page.locator('#custom-brief').fill('Rename this scene')
    await revise()
    await click('Discard')
    await revise()
    assert.equal(starts, before + 1, 'Editing or discarding a revision must not start it')
    await click(tool ? 'Apply changes' : 'Apply to game')
    await page.locator('.ct-review').waitFor({ state: 'hidden' })
    await button('Start ' + type).waitFor()
    assert.equal(await page.locator('.ct-root h2').innerText(), tool ? 'Revised tool' : 'Koi Crossing')
    assert.equal(starts, before + 2, 'Applying the revision runs one more isolated startup check')
    if (tool) await click('Back to workshop')
    else {
      assert.equal(requests.at(-1).previous.code, demoCartridge.code)
      assert.equal(requests.at(-1).previous.controls[0].value, 200)
      await click('Back')
    }
    console.log(type + ' preview, tuning, capture, export and revision passed')
  }
  await page.getByText('Saved', { exact: true }).first().waitFor()
  await page.reload()
  await click('Playtest')
  await page.locator('.ct-root h2').filter({ hasText: 'Koi Crossing' }).waitFor()
  await click('Start game')
  await page.locator('.ct-hint').filter({ hasText: 'Tap the koi pond' }).waitFor()
  const canvas = page.locator('.ct-stage canvas')
  const bounds = await canvas.boundingBox()
  await canvas.click({ position: { x: (bounds.width * 625) / 960, y: (bounds.height * 206) / 540 } })
  await page.locator('.ct-stage .ct-panelbar').filter({ hasText: '1 / 7' }).waitFor()
  await shot('current-game')
  await click('Stop')
  await click('Export')
  const entry = page.locator('.export-list button').filter({ hasText: 'Playable game' })
  assert.match(await entry.innerText(), /Koi Crossing/)
  const [standalone] = await Promise.all([page.waitForEvent('download'), entry.click()])
  assert.match(await readFile(await standalone.path(), 'utf8'), /MunkyCartridge.start.*Koi Crossing/)
  await click('Export')
  const [backup] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.export-list button').filter({ hasText: 'Studio project' }).click(),
  ])
  const data = JSON.parse(await readFile(await backup.path(), 'utf8'))
  const games = data.cartridges.filter((c) => c.kind === 'game')
  assert.equal(games.length, 1)
  assert.equal(data.activeGameId, games[0].id)
  assert.equal(data.cartridges.filter((c) => c.kind === 'tool').length, 1)
  assert.equal(data.messages.at(-1).applied, true)
  assert.match(games[0].code, /Updated by Codex/)
  await click('Project history')
  assert.equal(await page.locator('.version-entry').filter({ hasText: 'Before game edit' }).count(), 2)
  await click('Close')
  if (await button('Open Codex').isVisible()) await click('Open Codex')
  await page.getByLabel('Ask Codex').fill('Make the koi smaller')
  await click('Send message')
  await click('Preview edit')
  await button('Discard').waitFor()
  assert.match(chats.at(-1).currentGame, /Koi Crossing/)
  assert.equal(requests.at(-1).previous.code, games[0].code)
  assert.equal(requests.at(-1).previous.id, data.activeGameId)
  await click('Discard')
  await click('Back')
  await click('Tool workshop')
  await page.setViewportSize({ width: 375, height: 760 })
  await page.locator('.ws-custom-list button').first().waitFor()
  assert.equal(await page.locator('.ws-custom-list button').count(), 1)
  assert.equal(await page.locator('.sidebar').getByText('Koi Crossing').count(), 0)
  assert(await page.locator('.ws-root').evaluate((el) => el.scrollWidth <= el.clientWidth))
  await shot('workshop-mobile')
  await page.locator('.ws-custom-list button').first().click()
  await button('Start tool').waitFor()
  assert(await page.locator('.ct-root').evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(errors, [])
  console.log('Active source, project history, chat revision, exports, custom tools and mobile layout passed')
} catch (error) {
  console.log((await page.locator('body').innerText()).slice(-1200))
  throw error
} finally {
  await browser.close()
}
