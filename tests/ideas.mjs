import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, puzzle } from './fixtures/systems.ts'
const ideas = [
  {
    type: 'tool',
    title: 'Festival forecast',
    system: 'crops',
    inputs: ['rules'],
    purpose: 'Compare the proceeds from selling mint and plums with the festival bonus.',
    brief: 'Calculate 30 days of sales. Plot earnings by crop and let me select a bar to change the sale price.',
  },
  {
    type: 'editor',
    title: 'Market clock',
    kind: 'fields',
    purpose: 'Set the number of sales before closing.',
    brief: 'Add a closing time and an editable customer limit.',
  },
]
await exercise(
  'ideas',
  farm,
  async (h) => {
    const { click, button, requests, nav, page, save, load, shot } = h
    await nav('Tool workshop')
    await click('Find tool ideas')
    const dialog = page.getByRole('dialog', { name: 'Find tool ideas' })
    await dialog.getByRole('heading', { name: 'Crop catalog · Balance chart' }).waitFor()
    assert.match(await dialog.innerText(), /Sale price/)
    assert.equal(requests.length, 0)
    const q = 'What if festival bonuses distort the price of mint?'
    await dialog.getByRole('textbox').fill(q)
    await click('Ask Codex for ideas')
    await dialog.locator('article h3').filter({ hasText: 'Festival forecast' }).waitFor()
    assert.equal(requests[0].game.code, farm.code)
    assert.equal(requests[0].focus, q)
    await dialog.locator('summary').click()
    await shot('forecast')
    await save('Save idea to canvas', dialog)
    const card = (await load()).cards.at(-1)
    assert.equal(card.title, 'Festival forecast')
    assert.match(card.text, /Edits Crop catalog · Reads Festival rules/)
    assert.ok(await button('On canvas', dialog).isDisabled())
    await click('Open tool brief', dialog)
    assert.equal(await page.getByLabel('Game data', { exact: true }).inputValue(), 'crops')
    assert.equal(await page.getByLabel('Include Festival rules').isChecked(), true)
    assert.match(await page.locator('#custom-brief').inputValue(), /30 days/)
    assert.equal(requests.length, 1)
    await page.reload()
    await nav('Idea canvas')
    await click('Open tool brief', page.getByRole('group', { name: 'Festival forecast' }))
    assert.equal(await page.getByLabel('Game data', { exact: true }).inputValue(), 'crops')
    assert.ok(await page.getByLabel('Include Festival rules').isChecked())
    assert.match(await page.locator('#custom-brief').inputValue(), /30 days/)
    assert.equal(requests.length, 1)
    await nav('Tool workshop')
    await click('Find tool ideas')
    await click('Ask Codex for ideas')
    await dialog.getByText('Market clock', { exact: true }).first().click()
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('phone')
    assert.ok(await dialog.evaluate((m) => m.scrollWidth <= m.clientWidth + 1))
    await click('Open game brief', dialog)
    assert.match(await page.locator('#custom-brief').inputValue(), /closing time/)
    assert.equal(requests.length, 2)
    assert.equal((await load()).cartridges.length, 1)
    console.log(
      'Game-aware tool planning read the simulated price rules, pinned a brief to the canvas, selected the correct editable and read-only inputs and prepared a new editor without generating a game.',
    )
  },
  { codex: () => JSON.stringify({ ideas }) },
)
await exercise('local-ideas', puzzle, async (h) => {
  await h.nav('Tool workshop')
  await h.click('Find tool ideas')
  await h.page.getByText('Mosaic painter · Map overview').first().waitFor()
  await h.click('Open tool brief')
  assert.equal(await h.page.getByLabel('Game data', { exact: true }).inputValue(), 'board')
  assert.equal(h.requests.length, 0)
  console.log('Local level design suggestions prepare a matching tool brief offline.')
})
