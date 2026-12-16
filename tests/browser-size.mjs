import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { encodeSound, soundRate } from '../src/engine/cartridge/media.ts'
import { readBackup, archiveProject } from '../src/workspaces/archive.ts'
import { createConcept, gamePatch, currentGame, note } from '../src/model.ts'
import { farm } from './fixtures/systems.ts'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
// Simulate a full disk after all the new chunks have been queued but before
// their index can be published. A separate window must read the old data.
async function blockPublication(tab) {
  await tab.evaluate(() => {
    const put = IDBObjectStore.prototype.put
    window.written = 0
    IDBObjectStore.prototype.put = function (value, key) {
      if (Array.isArray(key) && key[1] === 'ml-studio-v1') window.written++
      if (key === 'ml-studio-v1') throw new DOMException('Storage full.', 'QuotaExceededError')
      return put.apply(this, arguments)
    }
    window.resumeWrites = () => {
      IDBObjectStore.prototype.put = put
      return window.written
    }
  })
}
async function chunkKeys(tab) {
  return tab.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('keyval-store')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const db = open.result
          const all = db.transaction('keyval').objectStore('keyval').getAllKeys()
          all.onerror = () => reject(all.error)
          all.onsuccess = () => resolve(all.result.filter((k) => Array.isArray(k) && k[1] === 'ml-studio-v1'))
          db.close()
        }
      }),
  )
}
const sounds = [220, 330, 440].map((hz, i) => ({
  key: 'sound' + (i + 1),
  title: 'Bell ' + (i + 1),
  gain: 0.1,
  audio: encodeSound(
    Float32Array.from({ length: 24 * soundRate }, (_, j) => Math.sin((j * hz * 2 * Math.PI) / soundRate) * 0.1),
  ),
}))
const concept = createConcept('Market garden', 'Sell the produce.')
const base = { ...concept, ...gamePatch(concept, { ...farm, sounds }) }
base.cards.push(
  ...Array.from({ length: 25 }, (_, i) =>
    note('Design ' + (i + 1), 'Review sale ' + (i + 1), (i % 5) * 315, (Math.floor(i / 5) + 1) * 285),
  ),
)
const count = 32
const versions = Array.from({ length: count }, (_, i) => ({
  label: 'Phase ' + (i + 1),
  time: Date.now() - i * 1000,
}))
const json = await archiveProject(base, versions, async (v) => ({
  ...base,
  description: 'Market planning ' + v.label,
}))
console.log(
  'Archive size ' +
    (Buffer.byteLength(json) / 1048576).toFixed(2) +
    ' MiB for ' +
    count +
    ' versions and ' +
    ((Buffer.byteLength(JSON.stringify(base)) * (count + 1)) / 1048576).toFixed(2) +
    ' MiB of project JSON.',
)
const br = await chromium.launch({ executablePath: browserPath })
let page
try {
  const errors = []
  const ctx = await br.newContext({ offline: true, viewport: { width: 1280, height: 720 } })
  page = await ctx.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror', (e) => errors.push(e.message))
  const click = (name, host = page) => host.getByRole('button', { name, exact: true }).click()
  const saved = () => page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  const duration = (msg, t) => console.log(msg, Math.round(performance.now() - t) + 'ms')
  let t = performance.now()
  const url = pathToFileURL(process.argv[2] || 'offline/MunkyLabs.html').href
  await page.goto(url)
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), click('Import project')])
  t = performance.now()
  await picker.setFiles({
    name: 'Markets.munky.history.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  })
  await page.getByText(/Verified backup/).waitFor()
  duration('Reading archive and verifying', t)
  t = performance.now()
  await click('Import project', page.getByRole('dialog', { name: 'Review import' }))
  await saved()
  duration('Import and save', t)
  t = performance.now()
  await page.reload()
  await saved()
  duration('Cold page reload and startup save', t)
  assert.equal((await chunkKeys(page)).length, 2)
  for (let i = 0; i < 4; i++) {
    await click('Studio settings')
    const dialog = page.getByRole('dialog', { name: 'Studio settings' })
    await dialog.getByLabel('Game concept').fill('Keep the market open for ' + (i + 1) + ' hours')
    if (i === 3) await blockPublication(page)
    await click('Save changes', dialog)
    await dialog.waitFor({ state: 'hidden' })
    if (i === 3) {
      await page.getByRole('button', { name: 'Review save' }).waitFor()
      const written = await page.evaluate(() => window.resumeWrites())
      assert.equal(written, 2)
      const observer = await ctx.newPage()
      observer.on('pageerror', (e) => errors.push(e.message))
      await observer.goto(url)
      await observer.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
      await click('Studio settings', observer)
      assert.equal(await observer.getByLabel('Game concept').inputValue(), 'Keep the market open for 3 hours')
      await observer.close()
      await click('Review save')
      await click('Retry save')
      await saved()
      await click('Close')
      t = performance.now()
    }
    await saved()
  }

  await page.reload()
  await saved()
  await click('Project history')
  assert.equal(await page.locator('.version-entry').count(), count)
  await click('Close')
  await click('Export')
  t = performance.now()
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.export-list button').filter({ hasText: 'Full backup' }).click(),
  ])
  const buf = await readFile(await file.path())
  duration('Re-export entire history', t)
  const check = await readBackup(buf.toString())
  assert.equal(check.project.description, 'Keep the market open for 4 hours')
  assert.equal(check.versions.length, count)
  for (const { project, label } of check.versions) {
    assert.equal(project.description, 'Market planning ' + label)
    const g = currentGame(project)
    assert.equal(g.code, farm.code)
    assert.equal(g.sounds.length, sounds.length)
    sounds.forEach((s, i) => assert.ok(g.sounds[i].audio === s.audio))
    assert.equal(project.cards.length, 26)
  }
  await page.keyboard.press('Escape')
  await click('Studio settings')
  await click('Delete')
  await click('Delete project')
  await page.getByRole('button', { name: 'Import project', exact: true }).waitFor()
  assert.deepEqual(await chunkKeys(page), [])
  assert.deepEqual(errors, [])
  console.log(
    'Verified all ' +
      count +
      ' named snapshots, their 26 cards, all sounds, original scripts and most recent edits. The failed write rolled back and deletion released all chunks.',
  )
} catch (error) {
  if (page) console.log((await page.locator('body').innerText()).slice(-450))
  throw error
} finally {
  await br.close()
}
