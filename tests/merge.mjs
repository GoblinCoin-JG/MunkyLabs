import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'

await exercise('merge', farm, async (h) => {
  const { page, click, button, shot, store, load, context, url } = h
  const writer = await context.newPage()
  const saved = (tab) => tab.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  const settings = async (tab, concept, name) => {
    await click('Studio settings', tab)
    const modal = tab.getByRole('dialog', { name: 'Studio settings' })
    if (name) await modal.getByLabel('Project name').fill(name)
    await modal.getByLabel('Game concept').fill(concept)
    await click('Save changes', modal)
  }
  const issue = () => button('Review save').waitFor()
  async function note(tab, name) {
    await click('Add sticky note (N)', tab)
    await tab.getByLabel('Title', { exact: true }).fill(name)
    await click('Save', tab)
    await tab.getByText(name, { exact: true }).first().waitFor()
  }
  const open = async () => {
    await click('Review save')
    await click('Combine edits')
    await button('Save combined project').waitFor()
  }
  await writer.goto(url)
  await saved(writer)
  await settings(writer, 'A riverside market in winter.')
  await saved(writer)
  await note(writer, 'Add a skating trail')
  await saved(writer)
  await note(page, 'Offer mulled cider')
  await issue()
  await settings(page, 'A summer festival for families.', 'Juniper Festival')
  await issue()
  await open()
  const review = page.getByRole('dialog', { name: 'Combine workspace edits' })
  const keep = () => click('This tab · Project brief', review)
  assert.ok(await button('Save combined project').isDisabled())
  await review.locator('.wm-independent button').first().click()
  await shot('first')
  assert.equal(await button('This tab · Project name').getAttribute('aria-pressed'), 'true')
  await keep()
  assert.ok(await button('Save combined project').isEnabled())
  await note(writer, 'Add a lantern walk')
  await saved(writer)
  const disk = await load()
  await click('Save combined project')
  await review
    .getByRole('alert')
    .filter({ hasText: /changed on disk/ })
    .waitFor()
  assert.deepEqual(await load(), disk)
  assert.equal((await store.list()).projects[0].versions.length, 0)
  await click('Refresh comparison')
  await button('This tab · Project brief').waitFor()
  assert.ok(await button('Save combined project').isDisabled())
  await note(writer, 'Paint a mural')
  await saved(writer)
  const latest = await load()
  await page.reload()
  await issue()
  await open()
  await review.locator('.wm-independent button').first().click()
  await review.getByText('Paint a mural', { exact: false }).first().waitFor()
  await page.setViewportSize({ width: 340, height: 790 })
  assert.ok(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await shot('phone')
  await page.setViewportSize({ width: 1440, height: 900 })
  await keep()
  assert(await review.getByLabel('Separate new notes in the same spot').isChecked())
  await shot('review')
  const [res] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/api/studio/workspaces') && r.request().postDataJSON()?.action === 'combine',
    ),
    click('Save combined project'),
  ])
  if (!res.ok()) throw Error(await res.text())
  await review.waitFor({ state: 'hidden' })
  await saved(page)
  const after = await load()
  assert.deepEqual((await res.json()).project, JSON.parse(JSON.stringify(after)))
  assert.equal(after.description, 'A summer festival for families.')
  assert.equal(after.name, 'Juniper Festival')
  assert.equal(after.game.title, after.name)
  assert.equal(after.id, h.project.id)
  assert.deepEqual(after.cartridges, latest.cartridges)
  for (const text of ['Paint a mural', 'Add a skating trail', 'Add a lantern walk', 'Offer mulled cider'])
    assert.equal(after.cards.filter((c) => c.title === text).length, 1)
  assert.equal(new Set(after.cards.map((c) => c.x + ',' + c.y)).size, after.cards.length)
  await shot('spread')
  const library = (await store.list()).projects
  assert.equal(library.length, 1)
  const versions = library[0].versions
  assert.equal(versions.length, 2)
  const local = await load(versions.find((v) => v.label === 'This tab before combining').id)
  const previous = await load(versions.find((v) => v.label === 'On disk before combining').id)
  assert.deepEqual(previous, latest)
  assert.equal(local.description, after.description)
  assert.ok(local.cards.some((c) => c.title === 'Offer mulled cider'))
  assert.ok(!local.cards.some((c) => c.title === 'Paint a mural'))
  await page.reload()
  await saved(page)
  assert.equal(await page.evaluate(() => sessionStorage.getItem('ml-tab-save-review-v1')), null)
  assert.equal((await store.list()).projects.length, 1)
  assert.deepEqual(await load(), after)
  await click('Project history')
  await page.locator('.version-entry').filter({ hasText: 'This tab before combining' }).waitFor()
  await shot('history')
  await writer.close()
  console.log(
    'Two tabs, three intervening disk edits, a rejected stale review, a full reload and a reviewed merge retained four notes, one workspace, both original snapshots and zero duplicate projects.',
  )
})

await exercise('mergegame', farm, async (h) => {
  const { page, load, store, click, nav, button, shot, saved, game, offline } = h
  await nav('Crop catalog')
  await page.getByLabel('Sale price row 1').fill('7')
  const disk = await load()
  disk.cartridges[0].systems[0].value[0].price = 11
  disk.cartridges[0].systems[1].value[0].x = 23
  const workspace = (await store.list()).projects[0]
  await store.request({ action: 'save', id: disk.id, project: disk, revision: workspace.revision })
  await page
    .getByRole('button', { name: /^Review changes/ })
    .first()
    .click()
  await click('Apply to game', page.locator('dialog[open]'))
  await click('Review save')
  await click('Combine edits')
  const dialog = page.getByRole('dialog', { name: 'Combine workspace edits' })
  const row = dialog.getByRole('group', { name: 'Crop catalog · Mint · Sale price' })
  await row.getByText('11', { exact: true }).waitFor()
  assert.equal(await button('Play · Combined game').count(), 0)
  assert.equal(await button('Save combined project').isDisabled(), true)
  for (const [side, price] of [
    ['On disk', 11],
    ['This tab', 7],
  ]) {
    await click('Play · ' + side, dialog)
    const frame = dialog.frameLocator('iframe')
    await frame.locator('canvas').click()
    await frame
      .locator('#score')
      .filter({ hasText: price + ' / 24' })
      .waitFor()
    assert.equal((await game()).systems[0].value[0].price, 11)
    await shot('price-' + price)
  }
  await click('Stop preview', dialog)
  await click('This tab · Crop catalog · Mint · Sale price', row)
  await shot('changes')
  await click('Play · Combined game', dialog)
  const preview = dialog.frameLocator('iframe')
  await preview.locator('canvas').click()
  await preview.locator('#score').filter({ hasText: '7 / 24' }).waitFor()
  await shot('combined')
  await click('Stop preview', dialog)
  await click('Save combined project')
  await dialog.waitFor({ state: 'hidden' })
  await saved()
  const final = (await store.list()).projects[0]
  const prices = []
  for (const v of final.versions) prices.push((await game(v.id)).systems[0].value[0].price)
  assert.deepEqual(
    prices.sort((a, b) => a - b),
    [4, 7, 11],
  )
  assert.equal((await game()).systems[0].value[0].price, 7)
  assert.equal((await game()).systems[1].value[0].x, 23)
  const tab = await offline()
  await tab.locator('canvas').click()
  await tab.locator('#score').filter({ hasText: '7 / 24' }).waitFor()
  await tab.close()
  console.log(
    'Both conflicting games played in place, 7 and 11 coins. Preserved both plus the original 4-coin checkpoint. Exported the chosen game without reloading.',
  )
})
