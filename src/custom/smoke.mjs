// Run with a local dev or preview server. Mock generation only. The browser
// still exercises the real worker, frame captures, downloads and persistence.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium',
  args: ['--disable-dev-shm-usage'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1180, height: 820 } })
  page.setDefaultTimeout(25000)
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
  await page.route('**/api/studio/cartridge', (route) => {
    const { previous } = route.request().postDataJSON()
    return route.fulfill({ json: { ...previous, title: 'Revised scene' } })
  })
  await page.goto(process.env.STUDIO_URL || 'http://127.0.0.1:3000')
  await click('Codex builds')
  for (const type of ['tool', 'game']) {
    await page.getByText(type === 'tool' ? 'New visual tool' : 'New 2D game', { exact: true }).click()
    await click('Try example')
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
    const downloads = [
      ['Save frame as PNG', '.png'],
      ['Export HTML', '.html'],
    ]
    for (const [label, suffix] of downloads) {
      const [file] = await Promise.all([page.waitForEvent('download'), click(label)])
      assert(file.suggestedFilename().endsWith(suffix))
    }
    const before = starts
    await click('Save to project')
    await button('Start ' + type).waitFor()
    await page.locator('#custom-brief').fill('Rename this scene')
    await click('Revise')
    await click('Discard')
    await click('Revise')
    await click('Apply changes')
    await button('Start ' + type).waitFor()
    assert.equal(await page.locator('.ct-root h2').innerText(), 'Revised scene')
    assert.equal(before, starts, 'New builds should not execute automatically')
    await click('All builds')
    console.log(type + ' preview, tuning, capture, export and revision passed')
  }
  await page.getByText('Saved', { exact: true }).first().waitFor()
  await page.reload()
  await click('Codex builds')
  await page.setViewportSize({ width: 375, height: 760 })
  await page.locator('.ct-list button').first().waitFor()
  assert.equal(await page.locator('.ct-list button').count(), 2)
  assert(await page.locator('.ct-root').evaluate((el) => el.scrollWidth <= el.clientWidth))
  assert.deepEqual(errors, [])
  console.log('Build library persistence and mobile layout passed')
} finally {
  await browser.close()
}
