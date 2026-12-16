import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { createConcept } from '../src/model.ts'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ executablePath: browserPath })
try {
  const ctx = await browser.newContext({ offline: true, viewport: { width: 1280, height: 780 } })
  const errors = []
  ctx.setDefaultTimeout(11000)
  const open = async (newProject = false) => {
    const tab = await ctx.newPage()
    tab.on('pageerror', (e) => errors.push(e.message))
    await tab.goto(pathToFileURL(process.argv[2] || 'offline/MunkyLabs.html').href)
    if (newProject) {
      const p = createConcept('Sky orchards', 'Restore the greenhouses.')
      const [pick] = await Promise.all([tab.waitForEvent('filechooser'), click(tab, 'Import project')])
      await pick.setFiles({
        name: 'garden.munky.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(p)),
      })
    }
    await saved(tab)
    return tab
  }
  const button = (t, name) => t.getByRole('button', { name, exact: true })
  const click = (t, name) => button(t, name).click()
  const saved = (t) => t.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  const add = async (t, name) => {
    await click(t, 'Add sticky note (N)')
    await t.getByLabel('Title', { exact: true }).fill(name)
    await click(t, 'Save')
    await t.getByText(name, { exact: true }).first().waitFor()
  }
  const read = async (t) =>
    t.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const req = indexedDB.open('keyval-store')
          req.onsuccess = () => {
            const db = req.result
            const get = db.transaction('keyval').objectStore('keyval').get('ml-studio-v1')
            get.onsuccess = () => {
              resolve(get.result)
              db.close()
            }
            get.onerror = () => reject(get.error)
          }
          req.onerror = () => reject(req.error)
        }),
    )
  const block = (t) =>
    t.evaluate(() => {
      const saved = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        if (args[1] === 'ml-studio-v1') throw new DOMException('Storage full.', 'QuotaExceededError')
        return saved.apply(this, args)
      }
      window.unblock = () => {
        IDBObjectStore.prototype.put = saved
      }
    })
  const shot = async (p, label) => {
    if (process.env.WORKSPACE_SHOTS)
      await p.screenshot({ path: process.env.WORKSPACE_SHOTS + '/browser-' + label + '.png' })
  }
  const version = async (tab, name) => {
    await click(tab, 'Project history')
    await tab.getByLabel('Version name').fill(name)
    await click(tab, 'Save version')
    await tab.locator('.version-entry').filter({ hasText: name }).waitFor()
    await click(tab, 'Close')
    await saved(tab)
  }
  const review = async (tab) => {
    await click(tab, 'Review save')
    await click(tab, 'Combine edits')
    await button(tab, 'Save combined project').waitFor()
  }
  const noteNames = async (t) => (await read(t)).projects[0].cards.map((c) => c.title)
  const a = await open(true)
  const b = await open()
  await version(a, 'Before winter')
  await add(a, 'Rebuild the greenhouse')
  await saved(a)
  await add(b, 'Invite a beekeeper')

  await button(b, 'Review save').waitFor()
  assert.deepEqual(await noteNames(b), ['The idea', 'Rebuild the greenhouse'])
  await b.reload()
  await button(b, 'Review save').waitFor()
  await b.getByText('Invite a beekeeper', { exact: true }).first().waitFor()
  await review(b)
  const dialog = b.getByRole('dialog', { name: 'Combine workspace edits' })
  await dialog.locator('.wm-independent button').first().click()
  await dialog.getByText('In browser', { exact: true }).first().waitFor()
  const spread = dialog.getByLabel('Separate new notes in the same spot')
  assert(await spread.isChecked())
  await spread.uncheck()
  await dialog.getByText('The notes will stay on top of each other.').waitFor()
  await spread.check()
  await shot(b, 'compare')
  await add(a, 'A late change to irrigation')
  await saved(a)
  await click(b, 'Save combined project')
  await dialog
    .getByRole('alert')
    .filter({ hasText: /Refresh the comparison/ })
    .waitFor()
  assert.deepEqual(await noteNames(b), ['The idea', 'Rebuild the greenhouse', 'A late change to irrigation'])
  await click(b, 'Refresh comparison')
  await click(b, 'Save combined project')
  await dialog.waitFor({ state: 'hidden' })
  await saved(b)
  assert.deepEqual(
    (await noteNames(b)).sort(),
    ['The idea', 'Rebuild the greenhouse', 'Invite a beekeeper', 'A late change to irrigation'].sort(),
  )
  assert.equal((await read(b)).projects.length, 1)
  const cards = (await read(b)).projects[0].cards
  assert.equal(new Set(cards.map((c) => c.x + ',' + c.y)).size, cards.length)
  await b.evaluate(() => document.fonts.ready)
  const heading = b.getByRole('group', { name: 'Rebuild the greenhouse', exact: true }).locator('strong')
  assert(
    await heading.evaluate((el) => {
      const line = parseFloat(getComputedStyle(el).lineHeight)
      return (
        Math.round(el.clientHeight / line) === 2 &&
        Math.round(el.scrollHeight / line) === 2 &&
        el.scrollWidth <= el.clientWidth
      )
    }),
  )
  assert.equal(await b.locator('.bc-read').count(), 0)
  const status = await b
    .locator('.toast')
    .boundingBox({ timeout: 1300 })
    .catch(() => null)
  const tools = await b.locator('.board-tools').boundingBox()
  assert(!status || status.y + status.height <= tools.y)
  await shot(b, 'spread')
  const labels = ['Before winter', 'This tab before combining', 'Browser before combining']
  assert.deepEqual((await read(b)).versions.map((v) => v.label).sort(), [...labels].sort())
  await b.reload()
  await saved(b)
  assert.equal(await b.evaluate(() => sessionStorage.getItem('ml-tab-save-review-v1')), null)
  await click(b, 'Project history')
  for (const label of labels) await b.locator('.version-entry').filter({ hasText: label }).waitFor()
  await shot(b, 'versions')
  await click(b, 'Close')
  await block(b)
  await add(b, 'Collect honey')
  await button(b, 'Review save').waitFor()
  assert(!(await noteNames(b)).includes('Collect honey'))
  await b.evaluate(() => window.unblock())
  await click(b, 'Review save')
  await click(b, 'Retry save')
  await saved(b)
  assert((await noteNames(b)).includes('Collect honey'))
  await click(b, 'Close')
  await b.reload()
  await saved(b)
  await b.getByText('Collect honey', { exact: true }).first().waitFor()
  console.log(
    'Two offline windows kept four notes, history and one project after conflict reload and a stale review. Browser quota failure recovered on Retry save.',
  )
  await add(a, 'Save seed samples')
  await button(a, 'Review save').waitFor()
  await a.close()
  await click(b, 'Project files')
  await click(b, 'Keep in history')
  await b.locator('.version-entry').filter({ hasText: 'Recovered browser edits' }).waitFor()
  await click(b, 'Close')
  const all = await read(b)
  assert.equal(all.versions.length, 4)
  const recovered = all.versions.find((v) => v.label === 'Recovered browser edits')
  assert.ok(recovered.project.cards.some((c) => c.title === 'Save seed samples'))
  assert.ok(!all.projects[0].cards.some((c) => c.title === 'Save seed samples'))
  assert.equal(all.projects.length, 1)
  assert.deepEqual(errors, [])
  console.log('Recovered a closed offline tab into history without replacing the open project.')

  // A stale window must not remove a changed project or a newer version.
  const remove = async (tab) => {
    await click(tab, 'Studio settings')
    await click(tab, 'Delete')
    await click(tab, 'Delete project')
  }
  const stale = await open()
  await version(b, 'Autumn gates')
  await remove(stale)
  await stale.getByText(/This project was kept/).waitFor()
  assert.equal((await read(b)).versions.length, 5)
  await stale.close()

  // Independent games and their versions must survive writes by a tab
  // which has never seen the second project.
  const other = await open()
  await other.locator('.project-pick').click()
  const [picker] = await Promise.all([other.waitForEvent('filechooser'), click(other, 'Import')])
  const winter = createConcept('Winter lights', 'Fill the night sky.')
  await picker.setFiles({
    name: 'lights.munky.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(winter)),
  })
  await button(other, 'Switch project · Winter lights').waitFor()
  await saved(other)
  await add(other, 'Light the square')
  await saved(other)
  await version(other, 'First lights')
  await add(b, 'Plant daffodils')
  await saved(b)
  const isolated = await read(b)
  assert.equal(isolated.projects.length, 2)
  assert.equal(isolated.versions.length, 6)
  assert(
    isolated.projects.find((p) => p.name === 'Winter lights').cards.some((c) => c.title === 'Light the square'),
  )
  assert((await noteNames(b)).includes('Plant daffodils'))
  await other.close()
  await b.reload()
  await saved(b)
  const old = await open()
  await remove(b)
  await button(b, 'Switch project · Winter lights').waitFor()
  await saved(b)
  assert.equal((await read(b)).projects.length, 1)
  assert.equal((await read(b)).versions.length, 1)
  await add(old, 'Repair the greenhouse roof')
  await button(old, 'Review save').waitFor()
  assert.equal((await read(b)).projects.length, 1)
  await old.reload()
  await click(old, 'Review save')
  await click(old, 'Save in browser again')
  await saved(old)
  const back = await read(old)
  assert.equal(back.projects.length, 2)
  assert.equal(back.versions.length, 6)
  assert(
    back.projects
      .find((p) => p.name === 'Sky orchards')
      .cards.some((c) => c.title === 'Repair the greenhouse roof'),
  )
  assert.deepEqual(errors, [])
  console.log(
    'Independent games survived a stale save. Newer history blocked a stale delete. A removed project stayed removed until its author explicitly restored it with all five versions.',
  )
} finally {
  await browser.close()
}
