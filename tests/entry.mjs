import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { note } from '../src/model.ts'

const brief = {
  name: 'The Last Orchard',
  description:
    'Help a traveling beekeeper restore the mountain orchards. Trade fruit for new seeds and explore a winding valley.',
}
const long = Array.from(
  { length: 28 },
  (_, i) => 'Day ' + (i + 1) + ' · The mountain path opens as the sun rises.',
).join('\n')
await exercise(
  'notes',
  undefined,
  async ({ page, button, click, shot, load, save, nav }) => {
    const title = 'The idea'
    const card = page.getByRole('group', { name: title, exact: true })
    const words = card.locator('.bc-content span')
    await words.waitFor()
    await page.evaluate(() => document.fonts.ready)
    const fits = () => words.evaluate((a) => a.scrollHeight <= a.parentElement.clientHeight)
    assert.ok(await fits())
    assert.equal(await words.textContent(), brief.description)
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await fits())
    await shot('phone')
    await page.setViewportSize({ width: 1280, height: 720 })
    await words.dblclick()
    const edit = page.getByRole('dialog', { name: 'Sticky note' })
    await edit.getByLabel('Text').fill(long)
    await save('Save', edit)
    await click('Read full note · ' + title)
    const read = page.getByRole('dialog', { name: title, exact: true })
    assert.equal(await read.locator('.bc-reader').textContent(), long)
    await click('Done', read)
    assert.ok(
      await words.evaluate(
        (node) =>
          getComputedStyle(node).overflowY === 'hidden' &&
          node.getBoundingClientRect().bottom <= node.nextElementSibling.getBoundingClientRect().top,
      ),
    )
    await shot('more')
    const box = await card.boundingBox()
    await page.mouse.click(box.x + 20, box.y + 10)
    await card.locator('.bc-handle').waitFor()
    const h = await card.locator('.bc-handle').boundingBox()
    const x = h.x + h.width / 2,
      y = h.y + h.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 240, y - 230, { steps: 8 })
    await page.mouse.up()
    await page.getByText('Saved', { exact: true }).first().waitFor()
    await shot('resized')
    await click('Read full note · ' + title)
    await click('Edit note', read)
    assert.equal(await edit.getByLabel('Text').inputValue(), long)
    await edit.getByLabel('Text').fill('Fresh fruit')
    await save('Save', edit)
    const saved = await load()
    assert.ok(saved.cards[0].w < 200 && saved.cards[0].h < 150)
    assert.equal(saved.cards[0].text, 'Fresh fruit')
    assert.equal(saved.cards.length, 1)
    assert.equal(saved.concept, true)
    await page.reload()
    await page.getByText('Fresh fruit', { exact: true }).waitFor({ state: 'attached' })
    await nav('Build game')
    assert.equal(await page.locator('#custom-brief').inputValue(), brief.description)
    console.log(
      'First note fits both viewports, full long copy remains accessible after resizing and editing without touching the brief.',
    )
  },
  { brief },
)
await exercise(
  'longnotes',
  undefined,
  async ({ page, button, click, shot, load }) => {
    await click('Read full note · Field journal')
    const panel = page.getByRole('dialog', { name: 'Field journal' })
    assert.equal(await panel.locator('.bc-reader').textContent(), long)
    assert.equal(await button('Edit note', panel).count(), 0)
    await click('Done', panel)
    await shot('locked')
    const name = 'How a village of migrating gardeners can make a living at sea'
    await click('Read full note · ' + name)
    const longTitle = page.getByRole('dialog', { name, exact: true })
    assert.equal(await longTitle.locator('h2').textContent(), name)
    await click('Done', longTitle)
    assert.equal((await load()).cards[0].locked, true)
  },
  {
    brief,
    setup: (p) => {
      p.cards = [
        { ...note('Field journal', long), locked: true },
        {
          ...note('How a village of migrating gardeners can make a living at sea', '', 310, 0),
          locked: true,
          w: 150,
          h: 110,
        },
      ]
    },
  },
)

await exercise(
  'gallery',
  undefined,
  async ({ page, button, click, shot, load, store, save, nav, project, requests }) => {
    await nav('Build game')
    const before = await load()
    await click('3D')
    const gallery = page.getByRole('dialog', { name: 'Choose a playable template' })
    const preview = gallery.getByLabel('Playable preview')
    const open = () => click('Choose a playable template')
    await open()
    await preview.waitFor()
    assert.equal(await button('3D Flight', gallery).getAttribute('aria-pressed'), 'true')
    await click('Pause', gallery)
    await click('Resume', gallery)
    await preview.click()
    await page.keyboard.press('ArrowUp')
    await shot('flight')
    await click('2D Flight', gallery)
    await click('Change scenery', gallery)
    await click('2D Platformer', gallery)
    await gallery.getByLabel('Goal', { exact: true }).selectOption('8')
    await gallery.locator('.ws-counter').filter({ hasText: '0 / 8' }).waitFor()
    await click('Cancel', gallery)
    assert.deepEqual(await load(), before)
    assert.equal((await store.list()).projects[0].versions.length, 0)
    await open()
    await click('Logic puzzle', gallery)
    await gallery.getByLabel('Board size', { exact: true }).selectOption('4')
    await click('Shuffle tiles', gallery)
    await preview.click()
    await shot('puzzle')
    await page.setViewportSize({ width: 320, height: 670 })
    await shot('phone')
    const bounds = await preview.boundingBox()
    const reset = await button('Restart preview', gallery).boundingBox()
    assert.ok(reset.x + reset.width <= bounds.x + bounds.width && bounds.x + bounds.width <= 320)
    assert.ok(await gallery.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
    await page.setViewportSize({ width: 1440, height: 900 })
    await save('Use this template', gallery)
    await page.locator('.md-goal').waitFor()
    const after = await load()
    const library = (await store.list()).projects
    assert.equal(library.length, 1)
    assert.equal(after.id, project.id)
    assert.equal(after.name, brief.name)
    assert.equal(after.game.title, brief.name)
    assert.equal(after.game.kind, 'puzzle')
    assert.equal(after.game.goal, 16)
    assert.notEqual(after.game.seed, 42)
    assert.deepEqual(after.cards, before.cards)
    assert.equal(after.concept, undefined)
    assert.equal(library[0].versions.length, 1)
    assert.equal((await load(library[0].versions[0].id)).concept, true)
    assert.equal(requests.length, 0)
    await shot('used')
    console.log(
      'All templates opened locally. Cancel kept the blank project. Applying a 4×4 puzzle made one checkpoint and no new project.',
    )
  },
  { brief },
)
