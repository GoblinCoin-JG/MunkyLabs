import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
import { readBackup } from '../src/workspaces/archive.ts'

await exercise('failedview', farm, async (h) => {
  const { page, click, nav, shot, load, store } = h
  const saved = await load()
  const revision = (await store.list()).projects[0].revision
  // Only this isolated tab loses the response. Leave the actual build intact.
  const missing = async (name) => {
    const pattern = '**/assets/' + name + '-*.js'
    await page.route(pattern, (r) => r.abort('failed'))
    return () => page.unroute(pattern)
  }
  // Hold the guide on its first open. Closing while the module is in
  // flight must restore the trigger without opening the dialog again.
  const guideFile = '**/assets/Guide-*.js'
  const guide = h.button('Help & shortcuts')
  const requests = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name))
  assert.ok(
    !requests.some((url) => /\/assets\/(Guide|Find|PlayerSetup|WorkInProgress|MergeReview)-[^/]+\.js/.test(url)),
  )
  let resume
  const paused = new Promise((done) => {
    resume = done
  })
  await page.route(guideFile, async (r) => {
    await paused
    await r.continue()
  })
  try {
    await guide.focus()
    await Promise.all([page.waitForRequest(guideFile), page.keyboard.press('Enter')])
    const loading = page.getByRole('dialog', { name: 'Opening Help & shortcuts', exact: true })
    await loading.waitFor()
    await page.keyboard.press('Escape')
    await loading.waitFor({ state: 'hidden' })
    assert.ok(await guide.evaluate((b) => b === document.activeElement))
    const arriving = page.waitForResponse(guideFile)
    resume()
    await (await arriving).finished()
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    assert.equal(await page.getByRole('dialog').count(), 0)
    await page.keyboard.press('Enter')
    await page.getByRole('dialog', { name: 'Help & shortcuts', exact: true }).waitFor()
    await page.keyboard.press('Escape')
    assert.ok(await guide.evaluate((b) => b === document.activeElement))
  } finally {
    resume()
    await page.unroute(guideFile)
  }
  const search = await missing('Find')
  await page.keyboard.press('Control+k')
  const lost = page.getByRole('dialog', { name: 'Project search could not open' })
  await lost.getByText(/A studio file did not load/).waitFor()
  await shot('search')
  await click('Back to project', lost)
  await search()
  await click('Work in progress')
  await page.getByRole('dialog', { name: 'Work in progress', exact: true }).waitFor()
  await page.keyboard.press('Escape')
  assert.deepEqual(await load(), saved)
  console.log(
    'Pending help returned focus and stayed closed after loading. A missing search file left other dialogs and the project available.',
  )
  const restore = await missing('Art')
  await nav('Art direction')
  const alert = page.locator('.pf-message').filter({ hasText: 'A studio file did not load' })
  await alert.waitFor()
  const [file] = await Promise.all([page.waitForEvent('download'), click('Download project', alert)])
  const backup = await readBackup(await readFile(await file.path(), 'utf8'))
  assert.deepEqual(backup.project, saved)
  await shot('art')
  await page.setViewportSize({ width: 320, height: 730 })
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
  await shot('phone')
  await click('Back to idea canvas')
  await alert.waitFor({ state: 'hidden' })
  await page.setViewportSize({ width: 1440, height: 900 })
  await nav('Crop catalog')
  assert.equal(await page.getByLabel('Sale price row 1').inputValue(), '4')
  await restore()
  const files = await missing('FilePreview')
  await click('Project files')
  await page.getByRole('searchbox', { name: 'Find project files' }).fill('data-crops')
  await page.locator('.wf-row').first().click()
  await click('All project files', alert)
  await click('Close')
  await files()
  const checks = await missing('ExportCheck')
  await click('Export')
  await click('Check saved game')
  await alert.waitFor()
  await shot('export')
  await click('Back to export')
  await click('Close')
  await checks()
  await page.reload()
  await nav('Art direction')
  await page.locator('.ml-art-empty').waitFor()
  assert.deepEqual(await load(), saved)
  assert.equal((await store.list()).projects[0].revision, revision)
  console.log(
    'Lost three editor responses in an isolated tab. Downloaded the exact project, returned to the canvas, edited elsewhere and reopened the art editor after reload without touching the disk revision.',
  )
})
