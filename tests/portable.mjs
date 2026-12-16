import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { readBackup } from '../src/workspaces/archive.ts'
import assert from 'node:assert/strict'
import { createConcept, gamePatch } from '../src/model.ts'
import { harbor } from './fixtures/layout.ts'

const browser = await chromium.launch({ executablePath: browserPath, args: ['--enable-unsafe-swiftshader'] })
try {
  const errors = []
  async function open() {
    const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(18000)
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (/^https?:/.test(r.url()) || r.url().includes('/api/studio/')) errors.push('unexpected network request')
    })
    await page.goto(pathToFileURL('offline/MunkyLabs.html').href)
    return page
  }
  let page = await open()
  const click = (name) => page.getByRole('button', { name, exact: true }).click()
  const concept = createConcept('Portable pier', 'Find the arch')
  const project = { ...concept, ...gamePatch(concept, harbor) }
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('Import project')])
  await chooser.setFiles({
    name: 'game.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await page.locator('.project-pick').filter({ hasText: project.name }).waitFor()
  await click('Project files')
  await page.getByText(/Projects are stored in this browser/).waitFor()
  await click('Close')
  await click('Project history')
  await page.getByLabel('Version name').fill('Before sailing')
  await click('Save version')
  await click('Close')
  await click('Harbor layout')
  await page.getByLabel('Selected object').selectOption('beacon')
  assert.equal(await page.getByLabel('Object name').inputValue(), 'Lighthouse')
  await click('Current game')
  await click('Playtest checks')
  await click('Run check')
  await page.locator('.pc-pass').waitFor()
  await click('Save check')
  await page.getByText('Saved with this game.').waitFor()
  await click('Close')
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  await page.reload()
  await click('Project history')
  await page.locator('.version-entry').filter({ hasText: 'Before sailing' }).waitFor()
  await click('Close')
  await click('Current game')
  await click('Playtest checks')
  assert.equal(await page.getByLabel('Saved checks').locator('option').count(), 2)
  await click('Close')
  await click('Export')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.export-list button').filter({ hasText: 'Full backup' }).click(),
  ])
  const buffer = await readFile(await download.path())
  const backup = await readBackup(buffer.toString())
  assert.equal(backup.versions.length, 1)
  assert.equal(backup.versions[0].label, 'Before sailing')
  assert.equal(backup.project.playtests.length, 1)
  assert.equal(backup.versions[0].project.playtests?.length || 0, 0)
  await page.close()
  page = await open()
  const [file] = await Promise.all([page.waitForEvent('filechooser'), click('Import project')])
  await file.setFiles({ name: download.suggestedFilename(), mimeType: 'application/json', buffer })
  await page.getByText(/Verified backup/).waitFor()
  await page.getByRole('dialog', { name: 'Review import' }).getByRole('button', { name: 'Import project' }).click()
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  await page.reload()
  await click('Project history')
  await click('Compare')
  await click('Play saved version')
  const frame = page.frameLocator('iframe[title="Saved game preview"]')
  await frame.locator('#score').filter({ hasText: '0 / 3' }).waitFor()
  await frame.locator('canvas').click()
  await frame.locator('#score').filter({ hasText: '1 / 3' }).waitFor()
  await click('Back to history')
  await click('Close')
  await click('Current game')
  await click('Playtest checks')
  assert.equal(await page.getByLabel('Saved checks').locator('option').count(), 2)
  console.log(
    'Round-tripped the full history between offline browser profiles and played the earlier version inside the portable studio.',
  )
  assert.deepEqual(errors, [])
  console.log(
    'Portable HTML imported a game with model and audio, ran a 3D check and kept the version and check across reload with networking disabled.',
  )
} finally {
  await browser.close()
}
