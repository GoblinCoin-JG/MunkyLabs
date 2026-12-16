import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
import { encodeSound, soundRate } from '../src/engine/cartridge/media.ts'
const sounds = [220, 330].map((hz, i) => ({
  key: 'sound' + (i + 1),
  title: 'Bell ' + (i + 1),
  gain: 0.25,
  audio: encodeSound(
    Float32Array.from({ length: 24 * soundRate }, (_, j) => Math.sin((j * hz * Math.PI * 2) / soundRate) * 0.1),
  ),
}))
const pixel = {
  name: 'eye.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
    'base64',
  ),
}
const key = 'ml-studio-previews-v1'
const source = { ...farm, sounds }
assert.ok(JSON.stringify(source).length * 2 > 5 * 1024 * 1024)
await exercise(
  'large',
  source,
  async ({ page, click, button, saved, save, context, url, requests, game, store, shot }) => {
    page.setDefaultTimeout(25000)
    const warn = page.getByText(/Apply it to keep your changes/)
    const saving = page.getByText(/Saving a recovery copy/)
    const available = async () => {
      await button('Apply to game').waitFor()
      await saving.waitFor({ state: 'hidden' })
      assert.equal(await warn.count(), 0)
    }
    const records = () =>
      page.evaluate(async () => {
        const open = indexedDB.open('ml-preview-media-v1')
        const db = await new Promise((yes, no) => {
          open.onsuccess = () => yes(open.result)
          open.onerror = () => no(open.error)
        })
        try {
          const q = db.transaction('drafts').objectStore('drafts').getAll()
          const list = await new Promise((yes, no) => {
            q.onsuccess = () => yes(q.result)
            q.onerror = () => no(q.error)
          })
          return list.map((d) => ({
            hasImage: !!(d.image || d.retry || d.assets || d.media || d.abort),
            sounds: d.draft?.sounds?.length,
            bytes: d.base?.length || 0,
            projectId: d.projectId,
          }))
        } finally {
          db.close()
        }
      })
    const prompt = async (text) => {
      await page.locator('#custom-brief').fill(text)
      await click('Preview edit', page.locator('.ct-prompt'))
    }
    await click('Current game')
    const [reference] = await Promise.all([page.waitForEvent('filechooser'), click('Attach reference')])
    await reference.setFiles(pixel)
    await page.locator('.ct-attached img').waitFor()
    await prompt('A weekend market.')
    await available()
    const small = await page.evaluate((k) => sessionStorage.getItem(k), key)
    assert.ok(small.length < 400)
    const pointer = JSON.parse(small)[0]
    assert.match(pointer.ref, /^\d+\//)
    const [stored] = await records()
    assert.equal(stored.hasImage, false)
    assert.equal(stored.sounds, 2)
    assert.equal(stored.projectId, pointer.projectId)
    assert.ok(stored.bytes > 2600000)
    assert.ok(requests[0].image)
    assert.ok(!JSON.stringify(requests).includes('data:audio'))
    const other = await context.newPage()
    await other.goto(url)
    await button('Current game', other).waitFor()
    await click('Current game', other)
    await button('Start game', other).waitFor()
    assert.equal(await button('Apply to game', other).count(), 0)
    await other.close()
    await page.reload()
    await saved()
    await click('Current game')
    await available()
    assert.equal(await page.locator('.ct-attached img').count(), 0)
    await button('Start game').waitFor()
    assert.equal(requests.length, 1)
    await click('Discard')
    await button('Apply to game').waitFor({ state: 'hidden' })
    assert.deepEqual(await records(), [])
    await page.reload()
    await click('Current game')
    await button('Start game').waitFor()
    assert.equal(await button('Apply to game').count(), 0)
    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        if (this.transaction.db.name === 'ml-preview-media-v1')
          throw new DOMException('Quota', 'QuotaExceededError')
        return put.apply(this, args)
      }
    })
    await prompt('Try a new menu.')
    await warn.waitFor()
    await shot('warning')
    assert.deepEqual(await records(), [])
    assert.equal(await page.evaluate((k) => sessionStorage.getItem(k), key), null)
    assert.equal((await game()).description, farm.description)
    await click('Discard')
    await page.reload()
    await click('Current game')
    await prompt('Try the weekend again.')
    await available()
    await page.reload()
    await click('Current game')
    await available()
    await save('Apply to game')
    const updated = await game()
    assert.deepEqual(updated.sounds, sounds)
    assert.equal(updated.description, 'The weekend market is open.')
    assert.deepEqual(await records(), [])
    assert.equal(requests.length, 3)
    assert.equal((await store.list()).projects[0].versions.length, 1)
    console.log(
      'Recovered a 6 MB foreground proposal with two original sounds, no reference, no replay and no second-tab leak. Simulated storage failure and release after apply or discard passed.',
    )
  },
  { model: () => ({ ...farm, description: 'The weekend market is open.' }) },
)
