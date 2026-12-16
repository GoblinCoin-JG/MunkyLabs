import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, crops, route, visual } from './fixtures/systems.ts'
const chart = { ...visual, editor: { gameId: farm.id, system: crops, inputs: [route] } }
await exercise(
  'sidebar',
  farm,
  async ({ page, nav, click, button, shot, save, load, game, requests }) => {
    const dialog = page.locator('dialog[open]')
    const shortcuts = page.locator('.pt-shortcuts')
    const labels = () => shortcuts.locator('button').evaluateAll((els) => els.map((el) => el.title))
    const arrange = () => click('Arrange project tools')
    const before = await labels()
    await arrange()
    await click('Hide · Festival rules')
    await click('Cancel', dialog)
    assert.deepEqual(await labels(), before)
    await arrange()
    await click('Pin · Crop catalog')
    await click('Pin · Market bar chart')
    await click('Move up · Market bar chart')
    await click('Hide · Market route')
    await shot('arranged')
    await save('Save layout', dialog)
    const after = await labels()
    assert.deepEqual(after.slice(0, 4), ['Market bar chart', 'Crop catalog', 'Tool workshop', 'Festival rules'])
    assert.deepEqual((await load()).toolLayout, {
      pinned: ['visual/editor', 'system/farm/crops'],
      hidden: ['system/farm/road'],
    })
    await save('Undo')
    assert.deepEqual(await labels(), before)
    await save('Redo')
    await page.reload()
    await button('Arrange project tools').waitFor()
    assert.deepEqual(await labels(), after)
    await nav('Tool workshop')
    await page.locator('.wc-item').first().waitFor()
    await shot('catalog')
    const filter = page.getByLabel('Filter custom tools')
    await filter.fill('Reads Market route')
    assert.equal(await page.locator('.wc-item').count(), 1)
    await filter.fill('Reconnect')
    assert.equal(await page.locator('.wc-item').count(), 1)
    await filter.fill('Independent')
    assert.equal(await page.locator('.wc-item').count(), 2)
    await filter.fill('Check calculations')
    assert.equal(await page.locator('.wc-item').count(), 1)
    await filter.fill('')
    await page.locator('.gs-suggestions button').filter({ hasText: 'Market route' }).first().click()
    await page.locator('.gs-root').waitFor()
    assert.equal(await shortcuts.locator('[aria-current=page]').getAttribute('title'), 'Market route')
    await nav('Tool workshop')
    assert.deepEqual(await labels(), after)
    await page.setViewportSize({ width: 320, height: 705 })
    await click('Toggle sidebar')
    await arrange()
    await dialog.getByLabel('Find a project tool').fill('market route')
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('narrow')
    await click('Show · Market route')
    await dialog.getByLabel('Find a project tool').fill('')
    await click('Reset order and visibility')
    await save('Save layout', dialog)
    assert.deepEqual(await labels(), before)
    assert.equal((await load()).toolLayout, undefined)
    assert.deepEqual((await game()).systems, farm.systems)
    assert.equal(requests.length, 0)
    console.log(
      'Pinned, reordered, hid, searched and restored game editors and visual tools. Checked cancel, undo, redo, reload, status labels and small screens.',
    )
  },
  {
    setup(p) {
      p.cartridges.push(
        chart,
        {
          ...chart,
          id: 'calendar',
          title: 'Season planner',
          editor: { ...chart.editor, inputs: undefined, logicVersion: '1.x.y' },
        },
        { ...chart, id: 'local', title: 'Harvest chart', editor: { ...chart.editor, gameId: 'prior' } },
        ...['Weather study', 'Shop colors'].map((title, i) => ({
          ...visual,
          id: 'extra' + i,
          title,
          code: 'function frame(){return {commands:[]}}',
        })),
      )
    },
  },
)
