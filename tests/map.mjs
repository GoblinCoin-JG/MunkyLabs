import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { crossing } from './fixtures/map.ts'
import { terrain, studyRoute, firstStudy, connectRoute } from '../src/workshop/mapStudy.ts'

await exercise(
  'terrain',
  crossing,
  async ({ page, nav, click, button, shot, save, game, store, requests, sample, offline, load }) => {
    const editor = crossing.systems[0]
    const rows = editor.value
    const modal = page.getByRole('dialog', { name: 'Plan a map' })
    const grid = modal.locator('.mp-grid')
    const layout = modal.getByLabel('Layout')
    const summary = modal.locator('.mp-summary')
    const place = async (label, x, y) => {
      await click('Place ' + label, modal)
      const b = await grid.boundingBox()
      await grid.click({ position: { x: (b.width * (x + 0.5)) / 15, y: (b.height * (y + 0.5)) / 9 } })
    }
    const open = async () => {
      await click('Plan a map')
      await grid.waitFor()
    }
    await nav(editor.title)
    await open()
    await modal.getByRole('checkbox', { name: 'Pier' }).check()
    await modal.getByRole('checkbox', { name: 'Lighthouse' }).check()
    await place('start', 1, 1)
    await place('end', 13, 7)
    assert.match(await summary.innerText(), /No route/)
    await click('Connect route', modal)
    assert.match(await summary.innerText(), /18 steps/)
    await click('Undo connection', modal)
    assert.match(await summary.innerText(), /No route/)
    await click('Place start', modal)
    await grid.focus()
    await grid.press('ArrowRight')
    await grid.press('Space')
    assert.match(await button('Place start', modal).innerText(), /3, 2/)
    await place('start', 1, 1)
    await layout.selectOption({ label: 'Maze' })
    await shot('maze')
    await click('Next variation', modal)
    await layout.selectOption({ label: 'Islands' })
    await modal.getByLabel('Ground coverage').press('Home')
    for (let k = 0; k < 38; k++) await modal.getByLabel('Ground coverage').press('ArrowRight')
    const config = {
      ...firstStudy(rows, editor.tiles),
      start: 16,
      end: 118,
      walkable: ['.', 'S', 'L'],
      pattern: 'Islands',
      seed: 18,
      coverage: 38,
    }
    const shaped = terrain(rows, config)
    const passage = connectRoute(shaped, config)
    assert.ok(passage?.changes.size)
    await click('Connect route', modal)
    const path = studyRoute(passage.rows, config).path
    assert.match(await summary.innerText(), new RegExp(path.length - 1 + ' steps'))
    await shot('islands')
    await page.setViewportSize({ width: 320, height: 712 })
    assert.ok(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await modal.locator('.mp-replay summary').click()
    await modal.getByLabel('Hold keys along straight sections').check()
    await button('Prepare playtest · 7 actions', modal).waitFor()
    await modal.getByLabel('Hold keys along straight sections').uncheck()
    await click('Prepare playtest · 18 actions', modal)
    const checks = page.getByRole('dialog', { name: 'Playtest checks' })
    await click('Run both', checks)
    await checks.locator('.pc-result').first().locator('.pc-fail').waitFor()
    await checks.locator('.pc-result').last().locator('.pc-pass').waitFor()
    await shot('replay')
    await save('Save check', checks)
    await click('Close', checks)
    const saved = await load()
    assert.equal(saved.playtests.length, 1)
    assert.equal(saved.playtests[0].steps.length, 18)
    assert.equal(saved.playtests[0].expect.kind, 'win')
    assert.deepEqual((await game()).systems[0].value, rows)
    await click('Update map draft', modal)
    const board = page.locator('.gs-board')
    const water = () => board.getByRole('button', { name: /^Water at/ }).count()
    assert.equal(await water(), passage.rows.join('').split('#').length - 1)
    await click('Undo tool edit')
    assert.equal(await water(), rows.join('').split('#').length - 1)
    await click('Redo tool edit')
    await open()
    assert.match(await summary.innerText(), new RegExp(path.length - 1 + ' steps'))
    await layout.selectOption({ label: 'Scatter' })
    await click('Cancel', modal)
    assert.deepEqual((await game()).systems[0].value, rows)
    await page.reload()
    await nav(editor.title)
    await board.waitFor()
    assert.equal(await water(), passage.rows.join('').split('#').length - 1)
    await click('Test in game')
    const test = page.getByRole('dialog', { name: 'Test in Tern Crossing' })
    await test.getByText(/Shore 1,1/).waitFor()
    await click('Review changes', test)
    await save('Apply to game', page.getByRole('dialog', { name: 'Review Coast survey' }))
    const result = await game()
    assert.equal(result.code, crossing.code)
    assert.deepEqual(result.systems[0].value, passage.rows)
    assert.equal((await store.list()).projects[0].versions.length, 1)
    assert.equal(requests.length, 0)
    await sample('terrain', result)
    await page.setViewportSize({ width: 1440, height: 900 })
    const player = await offline()
    await player.locator('canvas').focus()
    await player.evaluate(() => window.advanceTime(0))
    const keys = path
      .slice(1)
      .map((pos, i) => ({ '-1': 'Left', 1: 'Right', '-15': 'Up', 15: 'Down' })[pos - path[i]])
    for (const [i, key] of keys.entries()) {
      const pos = path[i + 1]
      await player.keyboard.down('Arrow' + key)
      await player.evaluate(() => window.advanceTime(35))
      await player.waitForFunction(
        (hint) => JSON.parse(window.render_game_to_text()).hint === hint,
        'Shore ' + (pos % 15) + ',' + Math.floor(pos / 15),
      )
      await player.keyboard.up('Arrow' + key)
      await player.evaluate(() => window.advanceTime(60))
    }
    assert.equal(await player.evaluate(() => JSON.parse(window.render_game_to_text()).won), true)
    await shot('finish', player)
    await player.close()
    console.log(
      'Seeded terrain, protected tiles, route repair, one undo, cancellation, recovery and playable export passed. Route ' +
        keys.join(' '),
    )
  },
)
