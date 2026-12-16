import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, visual } from './fixtures/systems.ts'

const market = {
  ...farm,
  controls: [{ key: 'count', label: 'Bundle size', min: 1, max: 9, step: 1, value: 2 }],
  code: farm.code.replace('price=crop.price', 'price=i.settings.count*crop.price'),
}
const tool = { ...visual, editor: { gameId: market.id, system: market.systems[0], inputs: [market.systems[2]] } }
await exercise(
  'adjustments',
  market,
  async (h) => {
    const { page, nav, click, button, game, save, shot, store } = h
    const size = page.getByRole('slider', { name: 'Bundle size' })
    const hint = (text) => page.locator('.ct-hint').filter({ hasText: text }).waitFor()
    const versions = async () => (await store.list()).projects[0].versions.length
    await nav('Crop catalog')
    await click('Current game')
    await button('Back').waitFor()
    assert.equal(await button('Stop').count(), 0)
    await size.press('ArrowRight')
    await click('Start game')
    await hint('12 coins')
    await click('Stop')
    await button('Start game').waitFor()
    assert.equal(await size.inputValue(), '3')
    await click('Back')
    await button('Balance values').waitFor()
    await click('Playtest')
    assert.equal(await size.inputValue(), '2')
    await click('Start game')
    await hint('8 coins')
    await click('Stop')
    await button('Balance values').waitFor()
    assert.equal(await versions(), 0)
    await page.reload()
    await click('Current game')
    await button('Resume adjustments').waitFor()
    await shot('settings')
    await click('Resume adjustments')
    assert.equal(await size.inputValue(), '3')
    await save('Save settings')
    assert.equal((await game()).controls[0].value, 3)
    assert.equal(await versions(), 1)
    await nav(visual.title)
    const canvas = page.locator('.ct-stage canvas')
    async function raise() {
      const b = await canvas.boundingBox()
      await canvas.click({ position: { x: b.width * 0.25, y: b.height * 0.62 } })
    }
    await click('Start tool')
    await hint('Price 4')
    await raise()
    await hint('Price 5')
    await click('Playtest')
    await button('Start game').waitFor()
    await click('Back')
    await button('Start tool').waitFor()
    await button('Resume adjustments').waitFor()
    await page.reload()
    await nav(visual.title)
    await shot('tool')
    await click('Resume adjustments')
    await click('Start tool')
    await hint('Price 5')
    await raise()
    await hint('Price 6')
    await click('Test in game')
    await page
      .getByRole('dialog')
      .getByText(/Mint · 18 coins/)
      .waitFor()
    await click('Review changes', page.getByRole('dialog'))
    await save('Apply to game', page.getByRole('dialog'))
    assert.equal((await game()).systems[0].value[0].price, 6)
    assert.equal(await versions(), 2)
    await page.reload()
    await nav(visual.title)
    await button('Start tool').waitFor()
    assert.equal(await button('Resume adjustments').count(), 0)
    await click('Current game')
    await size.press('ArrowRight')
    await nav('Crop catalog')
    await click('Current game')
    await click('Discard adjustments')
    await nav('Idea canvas')
    await click('Current game')
    assert.equal(await size.inputValue(), '3')
    assert.equal(await button('Resume adjustments').count(), 0)
    assert.equal(await versions(), 2)
    console.log(
      'Start and Stop remained in the current editor. Playtest returned to both source and visual editors. Tuned settings and tool data resumed in isolation and only saved after review.',
    )
  },
  {
    setup(project) {
      project.cartridges.push(tool)
    },
  },
)
