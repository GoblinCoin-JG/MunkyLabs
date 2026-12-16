import assert from 'node:assert/strict'
import { setTimeout as sleep } from 'node:timers/promises'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/harbor.ts'

await exercise(
  'handoff',
  null,
  async ({ page, click, nav, button, requests, load, save, shot }) => {
    const prompt = page.locator('.ct-prompt')
    const routes = page.getByText(/Save 2 tested routes/)
    const preview = async (background = false) => {
      await page.locator('#custom-brief').fill('Keep both paths and add a lighthouse.')
      await page.getByLabel('Generation mode').selectOption(background ? '1' : '0')
      await click('Preview edit', prompt)
    }
    const memory = () => page.evaluate(() => JSON.parse(sessionStorage.getItem('ml-studio-previews-v1') || '[]'))
    await nav('Idea canvas')
    await click('Canvas paths')
    await click('Preview as game')
    await routes.waitFor()
    const [original] = await memory()
    assert.ok(original.canvas && original.paths.length === 2)

    await preview()
    await click('Cancel', prompt)
    await routes.waitFor()
    assert.deepEqual(await memory(), [original])
    const n = requests.length

    await page.evaluate(() => {
      const put = IDBObjectStore.prototype.put
      IDBObjectStore.prototype.put = function (...args) {
        if (this.transaction.db.name === 'ml-studio-generations-v1') {
          window.during = JSON.parse(sessionStorage.getItem('ml-studio-previews-v1'))
          throw new DOMException('Quota', 'QuotaExceededError')
        }
        return put.apply(this, args)
      }
    })
    await preview(true)
    await page.getByText(/No request was sent/).waitFor()
    const [{ handoff, ...data }] = await page.evaluate(() => window.during)
    assert.ok(handoff)
    assert.deepEqual(data, original)
    assert.deepEqual(await memory(), [{ ...original, broken: false }])
    assert.equal(requests.length, n)
    await page.reload()
    await nav('Build game')
    await routes.waitFor()
    await preview(true)
    await page.locator('.cg-progress').filter({ hasText: 'You can close this tab' }).waitFor()
    assert.deepEqual(await memory(), [])
    await click('Stop run')
    await page.getByText(/Stopped by you/).waitFor()
    await routes.waitFor()
    assert.equal(requests.length, n + 1)
    await page.reload()
    await nav('Build game')
    await routes.waitFor()
    await button('Apply to game').waitFor()
    await shot('recovered')
    await save('Apply to game')
    const project = await load()
    assert.ok(project.storyBuild)
    assert.equal(project.playtests.length, 2)
    assert.equal(project.cartridges.length, 1)
    assert.equal(requests.length, n + 1)
    console.log(
      'A foreground cancellation, failed background save, stopped background run and reload preserved both tested paths. No request repeated.',
    )
  },
  {
    brief: { name: 'Last ferry' },
    setup(p) {
      Object.assign(p, harbor(), { id: 'coast' })
    },
    codex: async (_, n, signal) => {
      await sleep(30000, undefined, { signal })
      throw Error('Expected cancellation')
    },
  },
)
