import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'

const market = structuredClone(farm)
market.systems[0].value[1].color = market.systems[0].value[0].color.toUpperCase()
await exercise('palette', market, async (h) => {
  const { page, nav, click, save, shot, button, load, game } = h
  const before = await game()
  await nav('Art direction')
  await page.getByLabel('Show sample art').check()
  await click('Use in game palette')
  const modal = page.getByRole('dialog', { name: 'Game palette' })
  const hex = (name) => modal.getByLabel(name + ' hex', { exact: true })
  const bg = await hex('Background').inputValue()
  await click('Swap Background')
  await click('Swap Surface')
  assert.equal(await hex('Surface').inputValue(), bg)
  await hex('Accent').fill('abc')
  assert.ok(await button('Save game palette').isDisabled())
  assert.ok(await button('Map to game').isDisabled())
  await hex('Accent').fill('#ee3685')
  await hex('Text').fill(bg)
  await modal.getByText(/Low text contrast/).waitFor()
  await hex('Background').fill('#101b32')
  await hex('Surface').fill('#334064')
  await hex('Text').fill('#ecf3fd')
  await hex('Highlight').fill('#ffd553')
  await shot('study')
  await save('Save game palette')
  const saved = await load()
  assert.equal(saved.gamePalette.accent, '#ee3685')
  assert.equal(saved.accent, h.project.accent)
  assert.equal(saved.cards.length, h.project.cards.length)
  assert.deepEqual(await game(), before)
  await click('Map to game')
  await modal.getByLabel('Replace Mint · Color + 1 more').selectOption('accent')
  await modal.getByLabel('Edit matches individually').check()
  const plum = modal.getByLabel('Replace Plum · Color')
  assert.equal(await plum.inputValue(), 'accent')
  await plum.selectOption('highlight')
  await shot('map')
  await click('Test in game', modal)
  const test = page.getByRole('dialog', { name: 'Test in Juniper Market' })
  await test.getByText(/Mint · 4 coins/).waitFor()
  const pixel = await test
    .locator('canvas')
    .evaluate((el) => Array.from(el.getContext('2d').getImageData(247, 467, 1, 1).data))
  assert.deepEqual(pixel, [238, 54, 133, 255])
  assert.deepEqual(await game(), before)
  await click('Review changes', test)
  const review = page.getByRole('dialog', { name: 'Review Crop catalog' })
  await review.getByText(/#ee3685/).waitFor()
  await save('Apply to game', review)
  await modal.getByText(/Colors applied/).waitFor()
  const after = await game()
  assert.equal(after.systems[0].value[0].color, '#ee3685')
  assert.equal(after.systems[0].value[1].color, '#ffd553')
  assert.deepEqual(after.systems[0].value[2], before.systems[0].value[2])
  assert.equal(after.code, before.code)
  const entry = (await h.store.list()).projects[0]
  assert.equal(entry.versions.length, 2)
  assert.deepEqual(await game(entry.versions[0].id), before)
  await h.sample('palette', after)
  await page.reload()
  await h.saved()
  await page.keyboard.press('Control+k')
  const finder = page.getByRole('combobox', { name: 'Search this project' })
  await finder.fill('Game palette')
  await page.locator('#mf-items').getByRole('option', { selected: true }).first().waitFor()
  await finder.press('Enter')
  assert.equal(await hex('Accent').inputValue(), '#ee3685')
  await page.setViewportSize({ width: 320, height: 700 })
  await shot('phone')
  assert.ok(await modal.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  await click('Map to game')
  await modal.getByLabel('Game colors to edit').selectOption('rules')
  await modal.getByLabel('Replace Banner').selectOption('highlight')
  await shot('map-phone')
  assert.ok(await modal.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
  await click('Prepare palette request')
  const prompt = await page.locator('#custom-brief').inputValue()
  assert.match(prompt, /accent \(Accent\) = #ee3685/)
  assert.deepEqual(await game(), after)
  console.log(
    'Sampled palette saved independently. Group and individual mapping changed two game colors after a pixel check. Reload, narrow layout and game brief passed.',
  )
})

await exercise(
  'palette-starter',
  null,
  async (h) => {
    const { page, click, save, nav, load } = h
    await nav('Art direction')
    await click('Game palette')
    await page.getByLabel('Background hex').fill('#2236ca')
    await click('Map to game')
    await page.getByLabel('Replace Sky').selectOption('background')
    await click('Test in game')
    await page.getByLabel('Playable preview').waitFor()
    await save('Apply to game')
    const result = await load()
    assert.equal(result.game.sky, '#2236ca')
    assert.equal(result.game.accent, h.project.game.accent)
    assert.equal(result.gamePalette, undefined)
    console.log('Starter preview and scoped sky update passed.')
  },
  {
    setup(project) {
      delete project.concept
    },
  },
)
