import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { bakery } from './fixtures/behavior.ts'

const earlier = structuredClone(bakery)
earlier.code = bakery.code.replace('All sold', 'All sold for today')
earlier.systems[0].value[1].price = 8
earlier.systems[0].value[2].price = 3

await exercise(
  'combine',
  bakery,
  async ({ page, button, nav, click, save, load, game, store, shot, requests, offline }) => {
    const editor = page.locator('.bh-editor')
    const combine = page.getByRole('dialog', { name: 'Combine game edits' })
    const action = 'Preview combined game'
    await click('Current game')
    await page
      .locator('#custom-brief')
      .fill('Give the shop a new closing message, raise the morning price to eight and the sale price to three.')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    assert.equal(await button('Combine game edits').count(), 0)
    await nav('Bakery hours')
    const change = async (name, v) => {
      const input = editor.getByLabel(name)
      await input.fill(v)
      await input.blur()
    }
    await change('Timer seconds', '1')
    await click('Open for sale', editor.locator('.bh-states'))
    await change('Bun price', '6')
    await page.getByRole('button', { name: /Review changes/ }).click()
    await save('Apply to game', page.getByRole('dialog', { name: 'Review Bakery hours' }))
    const interim = await game()
    assert.equal(interim.systems[0].value[1].price, 6)
    const loadDraft = async () => {
      await page.reload()
      await click('View generation')
      await button('Combine game edits').waitFor()
      assert.ok(await button('Apply to game').isDisabled())
      await click('Combine game edits')
      await combine.waitFor()
      assert.equal(await combine.getByRole('group', { name: /Bun price/ }).count(), 1)
      assert.match(await combine.innerText(), /Bun price/)
      assert.ok(await button(action).isDisabled())
    }
    await loadDraft()
    await shot('resolve')
    await page.setViewportSize({ width: 320, height: 700 })
    assert.ok(await combine.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await combine.getByRole('radio', { name: /Draft.*8/ }).check()
    await shot('mobile')
    await click(action)
    await button('Back to original draft').waitFor()
    assert.equal(await page.locator('#custom-brief').count(), 0)
    await click('Back to original draft')
    assert.ok(await button('Apply to game').isDisabled())
    assert.deepEqual(await game(), interim)
    await page.setViewportSize({ width: 1440, height: 900 })
    await loadDraft()
    await combine.getByRole('radio', { name: /Saved.*6/ }).check()
    await button(action).waitFor()
    assert.match(await combine.innerText(), /Edited main.js/)
    await shot('chosen')
    await click(action)
    await button('Back to original draft').waitFor()
    await click('Start game')
    await page.getByText('Preview loaded', { exact: true }).waitFor()
    await shot('review')
    assert.deepEqual(await game(), interim)
    await save('Apply to game')
    const final = await game()
    assert.equal(final.id, bakery.id)
    assert.equal(final.code, earlier.code)
    const states = final.systems[0].value
    assert.deepEqual([states[0].seconds, states[1].price, states[2].price], [1, 6, 3])
    assert.equal((await load()).cartridges.length, 1)
    const versions = (await store.list()).projects[0].versions
    assert.equal(versions.length, 2)
    assert.deepEqual(await game(versions[0].id), interim)
    await page.reload()
    await click('Current game')
    assert.equal(await button('View generation').count(), 0)
    assert.equal(requests.length, 1)
    const tab = await offline()
    await tab.evaluate(() => window.advanceTime(1050))
    for (let i = 1; i <= 2; i++) {
      await tab.keyboard.down('Space')
      await tab.evaluate(() => window.advanceTime(50))
      await tab.keyboard.up('Space')
      await tab.evaluate(() => window.advanceTime(50))
    }
    const report = await tab.evaluate(() => JSON.parse(window.render_game_to_text()))
    assert.equal(report.score, 12)
    assert.equal(report.hint, 'All sold for today')
    console.log(
      'Recovered a stale draft twice, kept the saved timer and selected price alongside a new sale price and code. Checked the previous version and won the exported game with one request.',
    )
  },
  { model: () => earlier },
)
