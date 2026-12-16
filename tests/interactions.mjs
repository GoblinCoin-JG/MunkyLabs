import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { orchard } from './fixtures/interactions.ts'
import { starter } from '../src/workshop/plannerModel.ts'
import { parseProject } from '../src/ai/backup.ts'
import { interactionData } from '../src/workshop/interactions.ts'

const tap = async (canvas, x, y) => {
  await canvas.scrollIntoViewIfNeeded()
  const b = await canvas.boundingBox()
  await canvas.click({ position: { x: (b.width * x) / 960, y: (b.height * y) / 540 } })
}
const state = (tab) => tab.evaluate(() => JSON.parse(window.render_game_to_text()))
const tick = (tab) => tab.evaluate(() => window.advanceTime(40))
for (const spatial of [false, true]) {
  const key = spatial ? 'actions3d' : 'actions'
  const layout = orchard(spatial)
  const brief = {
    name: spatial ? 'Harvest walk' : 'Orchard path',
    description: 'Bring two kinds of fruit to the market.',
  }
  await exercise(
    key,
    undefined,
    async (h) => {
      const { page, nav, button, click, shot, store, load, game, offline, save, sample } = h
      const before = await load()
      if (spatial) {
        await nav('Tool workshop')
        await click('Play layout · ' + layout.title)
      } else {
        await nav('Build game')
        await click(layout.title)
      }
      const editor = page.getByRole('dialog', { name: 'Play a layout · ' + layout.title })
      const input = (name) => editor.getByLabel(name, { exact: true })
      const choose = (name, value) => input(name).selectOption(value)
      const role = (name) => click('Actions for ' + name, editor)
      const preview = editor.locator('.gs-player')
      const tally = (n) => preview.getByRole('status').filter({ hasText: n }).waitFor()
      await tally('0 / 2')
      await input('Points').fill('3')
      await role('Gate')
      await choose('Action', 'Visit')
      await choose('Requires', 'Fruit')
      await input('Points').fill('4')
      await input('Message').fill('Market open')
      await role('Fruit')
      await choose('Requires', 'Gate')
      await editor.getByText(/form a loop/).waitFor()
      assert.ok(await button('Review game', editor).isDisabled())
      await choose('Requires', 'No requirement')
      await role('Home')
      await choose('Action', 'Reset')
      await role('Guide')
      await choose('Action', 'Inspect')
      await input('Message').fill('Look under the leaves')
      await role('Gate')
      await tally('0 / 10')
      await editor.locator('button:enabled').filter({ hasText: 'Review game' }).waitFor()
      await shot('assign')
      if (!spatial) {
        const surface = preview.locator('canvas')
        await tap(surface, 710, 275)
        await tally('0 / 10')
        await tap(surface, 210, 230)
        await tally('3 / 10')
        await tap(surface, 640, 398)
        await tally('0 / 10')
        await tap(surface, 210, 230)
        await tally('3 / 10')
        await tap(surface, 370, 170)
        await tally('6 / 10')
        await tap(surface, 710, 275)
      } else {
        const view = preview.locator('canvas')
        for (const n of [3, 6, 10]) {
          await view.press('Space')
          await tally(n + ' / 10')
        }
      }
      await tally('Complete')
      await shot('won')
      await page.setViewportSize({ width: 360, height: 745 })
      await shot('phone')
      assert.ok(await editor.evaluate((d) => d.clientWidth + 1 >= d.scrollWidth))
      await page.setViewportSize({ width: 1440, height: 940 })
      await click('Review game', editor)
      await page.getByText('Review your first game').waitFor()
      await shot('draft')
      assert.deepEqual(await load(), before)
      await page.reload()
      await nav('Build game')
      await page.getByText('Review your first game').waitFor()
      await click('Edit actions')
      await role('Gate')
      assert.equal(await input('Message').inputValue(), 'Market open')
      await input('Message').fill('Arrived at the market')
      await click('Cancel', editor)
      await click('Keep editing')
      await click('Review game', editor)
      await page.getByText('Local layout preview', { exact: true }).waitFor()
      await save('Apply to game')
      const first = await game()
      assert.equal(first.controls.length, 0)
      assert.equal(first.systems[1].value.find((r) => r.id === 'Gate').message, 'Arrived at the market')
      assert.ok(interactionData(first))
      assert.deepEqual(first.systems[0], layout)
      const project = await load()
      assert.equal(project.editorPlans.length, 1)
      assert.equal(project.editorPlans[0].kind, 'path')
      assert.equal(project.cards[0].text, brief.description)
      const library = (await store.list()).projects
      assert.equal(library.length, 1)
      assert.equal(library[0].versions.length, 1)
      const original = await load(library[0].versions[0].id)
      assert.equal(original.concept, true)
      assert.equal(original.editorPlans.length, 2)
      await nav('Object actions')
      await click('Actions for Gate')
      await page.getByLabel('Points', { exact: true }).fill('6')
      await shot('edit')
      await click('Test in game')
      const live = page.locator('dialog[open]')
      await live.locator('.gs-player').filter({ hasText: '0 / 12' }).waitFor()
      await click('Review changes', live)
      assert.match(await live.innerText(), /Points · 4 → 6/)
      await save('Apply to game', live)
      const ready = await game()
      assert.equal(ready.code, first.code)
      assert.equal(ready.id, first.id)
      assert.deepEqual(parseProject(JSON.stringify(await load())).cartridges[0], ready)
      await sample(key, ready)
      await nav('Scene style')
      await page.getByLabel('Winning message', { exact: true }).waitFor()
      await nav('Object actions')
      await click('Actions for Gate')
      await page.locator('.ia-objects button').filter({ hasText: 'Market' }).click()
      if (spatial) assert.equal(await page.getByLabel('Selected object').inputValue(), 'arch')
      else await page.getByRole('button', { name: 'Select layer · Market' }).waitFor()
      const tab = await offline()
      await tick(tab)
      const hit = async (id, n) => {
        const before = await state(tab)
        const target = before.targets?.find((t) => t.id === layout.key + '/' + id)
        const coords = spatial
          ? before.entities.find((e) => e.id === id).screen
          : [target.x + target.w / 2, target.y + target.h / 2]
        await tap(tab.locator('canvas'), ...coords)
        await tick(tab)
        const actual = await state(tab)
        assert.equal(actual.score, n, id + ' ' + JSON.stringify(actual))
      }
      if (!spatial) await hit('bee', 0)
      await hit('arch', 0)
      await hit('apple', 3)
      await shot('one', tab)
      await hit('pear', 6)
      await hit('arch', 12)
      const end = await state(tab)
      assert.ok(end.won)
      assert.equal(end.measurements.Completed, 3)
      assert.equal(end.measurements.Remaining, 0)
      await shot('end', tab)
      console.log(
        key,
        'scene → role actions → enforced prerequisite → review → reload → one project → edit saved points and open linked object → offline taps won 12/12.',
      )
    },
    {
      brief,
      setup: (p) => {
        p.editorPlans = [layout, starter('path')]
      },
    },
  )
}
