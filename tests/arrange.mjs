import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/layout.ts'

await exercise('arrange', harbor, async (h) => {
  const { page, nav, button, click, shot, game, save, sample, store } = h
  const input = (name) => page.getByLabel(name, { exact: true })
  const dialog = page.locator('dialog[open]')
  const choices = input('Selected object').locator('option')
  const title = 'Update layout draft'
  const open = async () => {
    await click('Arrange objects')
    await dialog.getByRole('heading', { name: 'Arrange objects' }).waitFor()
  }
  const done = async () => {
    await click(title, dialog)
    await dialog.waitFor({ state: 'hidden' })
  }
  await nav('Harbor layout')
  await open()
  assert.equal(await button(title, dialog).isDisabled(), true)
  await input('Include Lighthouse').check()
  await input('Offset X').fill('2')
  await input('Turn (°)').fill('90')
  await input('Scale (%)').fill('125')
  await click('Top view', dialog)
  await click('Perspective', dialog)
  await click('Reset', dialog)
  await input('Offset X').fill('2')
  await done()
  assert.equal(await input('X').inputValue(), '0')
  await input('Selected object').selectOption('beacon')
  assert.equal(await input('X').inputValue(), '5')
  await click('Undo tool edit')
  assert.equal(await input('X').inputValue(), '3')
  await click('Redo tool edit')
  await open()
  await click('Clear', dialog)
  await dialog.getByText(/Choose at least one/).waitFor()
  await input('Find objects').fill('Scenery')
  await click('Select matches', dialog)
  await click('Grid', dialog)
  await input('Copies').fill('31')
  await dialog.getByText(/fits up to 64/).waitFor()
  assert.ok(await button(title, dialog).isDisabled())
  await input('Find objects').fill('Palm')
  await click('Select matches', dialog)
  await input('Find objects').fill('')
  await click('Ring', dialog)
  await input('Copies').fill('8')
  await input('Radius').fill('7')
  await dialog.getByRole('status').getByText('11 of 64 slots used').waitFor()
  await shot('ring')
  await click('Scatter', dialog)
  await input('Spacing').fill('2')
  const preview = () => input('Arrangement preview').evaluate((c) => c.toDataURL())
  const original = await preview()
  await click('New seed', dialog)
  assert.notEqual(original, await preview())
  await input('Seed').fill('17')
  assert.equal(original, await preview())
  await input('Use one tint').check()
  await input('Group tint').fill('#6fb4a6')
  await shot('scatter')
  for (const width of [390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    assert.ok(await page.locator('.gs-root').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone-' + width)
  }
  await done()
  await page.setViewportSize({ width: 1440, height: 900 })
  assert.equal(await choices.count(), 11)
  assert.equal(await input('Selected object').inputValue(), 'palm_1')
  assert.equal(await input('Tint').inputValue(), '#6fb4a6')
  await click('Undo tool edit')
  assert.equal(await choices.count(), 3)
  await click('Redo tool edit')
  assert.equal(await choices.count(), 11)
  await page.reload()
  await nav('Harbor layout')
  await input('Selected object').waitFor()
  assert.equal(await choices.count(), 11)
  assert.equal((await game()).systems[0].value.length, 3)
  await click('Test in game')
  await dialog.getByText('Pier at 0, 0 · 11 objects').waitFor()
  for (let i = 0; i < 5; i++) {
    await dialog.locator('canvas').click()
    await dialog
      .locator('.gs-player')
      .filter({ hasText: i + 1 + ' / 5' })
      .waitFor()
  }
  await dialog.locator('.gs-player').filter({ hasText: 'Complete' }).waitFor()
  await shot('playtest')
  await click('Review changes', dialog)
  await save('Apply to game', dialog)
  const build = await game()
  const after = build.systems[0].value
  assert.equal(build.code, harbor.code)
  assert.equal(after.length, 11)
  assert.deepEqual(
    after.slice(0, 3).map((r) => [r.id, r.x]),
    [
      ['arch', 0],
      ['beacon', 5],
      ['palm', 1],
    ],
  )
  assert.ok(after.slice(3).every((row) => row.color === '#6fb4a6' && row.role === 'Scenery'))
  const first = (await store.list()).projects[0].versions[0]
  assert.deepEqual((await game(first.id)).systems[0].value, harbor.systems[0].value)
  await sample('arrange', build)
  console.log(
    'Group transform, ring, scatter, seeded preview, bounds, undo, phone widths, draft recovery, 5 steps to win and exact previous version passed.',
  )
})
