import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, board, visual, crops, weather } from './fixtures/systems.ts'

await exercise(
  'guide',
  { ...farm, systems: [...farm.systems, board] },
  async (h) => {
    const { page, click, button, shot, nav, game } = h
    const dialog = page.getByRole('dialog', { name: 'Help & shortcuts' })
    const input = dialog.getByRole('searchbox', { name: 'Search help' })
    const first = dialog.locator('.studio-help details').first()
    const open = async () => {
      await click('Help & shortcuts')
      await dialog.waitFor()
    }
    await nav('Art direction')
    await open()
    assert.ok(await first.evaluate((e) => e.open))
    assert.match(await first.locator('summary').innerText(), /Bring in art/)
    await input.fill('bar chart')
    await dialog.getByText('Edits Crop catalog', { exact: true }).waitFor()
    await dialog.getByText('Reads Festival rules', { exact: true }).waitFor()
    await shot('tool')
    await click('Go to Market bar chart', dialog)
    await dialog.waitFor({ state: 'hidden' })
    await open()
    await click('Return to Market bar chart', dialog)
    await open()
    await input.fill('sALe price')
    await button('Go to Crop catalog', dialog).waitFor()
    await shot('fields')
    await click('Go to Crop catalog', dialog)
    const price = page.getByLabel('Sale price row 1')
    await price.fill('17')
    await open()
    await dialog.locator('.gh-match').getByText('Crop catalog', { exact: true }).waitFor()
    await shot('context')
    await click('Return to Crop catalog', dialog)
    assert.equal(await price.inputValue(), '17')
    assert.equal((await game()).systems[0].value[0].price, 4)
    await open()
    await input.fill('tile map')
    await button('Go to Mosaic painter', dialog).waitFor()
    await click('Go to Mosaic painter', dialog)
    await nav('Crop catalog')
    assert.equal(await price.inputValue(), '17')
    await open()
    await input.fill('restore missing')
    await dialog.getByText(/can restore a missing file/).waitFor()
    assert.equal(await dialog.locator('details').count(), 1)
    await input.fill('UnmatchedOrchardText')
    await dialog.getByRole('status').filter({ hasText: 'No matching help' }).waitFor()
    await click('Clear help search', dialog)
    assert.equal(await dialog.locator('.studio-help details').count(), 9)
    await input.fill('Codex queue')
    await dialog.getByText('Review a feature', { exact: true }).waitFor()
    await input.fill('keyboard')
    assert.ok(await first.evaluate((e) => e.open))
    await input.fill('Market route')
    await page.setViewportSize({ width: 320, height: 780 })
    await button('Go to Market route', dialog).waitFor()
    assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await shot('phone')
    await click('Go to Market route', dialog)
    await dialog.waitFor({ state: 'hidden' })
    assert.equal((await game()).systems[0].value[0].price, 4)
    console.log(
      'Help followed art and the active table. Field and editor search reached a table, route and tile map, narrowed to a matching recovery paragraph and retained an unfinished edit through navigation.',
    )
  },
  {
    setup: (p) => p.cartridges.push({ ...visual, editor: { gameId: farm.id, system: crops, inputs: [weather] } }),
  },
)
