import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/harbor.ts'
import { buildStory } from '../src/canvas/game.ts'
import { walkStory } from '../src/canvas/paths.ts'
import { canvasVersion, pathPatch, canvasConnection } from '../src/canvas/connection.ts'
const source = harbor()
const build = buildStory(source, walkStory(source), new Map()).game
await exercise(
  'storyedit',
  build,
  async ({ page, nav, click, save, load, button, game, shot, offline, requests, sample }) => {
    const review = async (name) => {
      await page.getByRole('button', { name: /Review changes/ }).click()
      await save('Apply to game', page.getByRole('dialog', { name: 'Review ' + name }))
    }
    await nav('Story choices')
    const list = page.locator('.se-tool')
    await click('Edit choice 2 · Take the ferry')
    await page.getByLabel('Visit first').selectOption('3 · Island')
    await list.getByText(/No route to “Island”/).waitFor()
    await page.getByLabel('Visit first').selectOption('None')
    await page.getByLabel('Choice label').fill('Ride the night ferry')
    await click('Place marker')
    const panel = list.locator('.cp-picture')
    const box = await panel.boundingBox()
    await panel.click({ position: { x: box.width * 0.45, y: box.height * 0.6 } })
    assert.equal(await list.getByLabel('Marker X (%)').inputValue(), '45')
    assert.equal(await list.getByLabel('Marker Y (%)').inputValue(), '60')
    await click('Move choice up')
    assert.equal(await button('Edit choice 1 · Ride the night ferry').getAttribute('aria-pressed'), 'true')
    await click('Undo tool edit')
    await click('Edit choice 2 · Ride the night ferry')
    await shot('choices')
    await page.setViewportSize({ width: 320, height: 760 })
    assert.ok(await list.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Test route to Island')
    const test = page.getByRole('dialog', { name: 'Playtest checks' })
    assert.equal(await test.getByLabel('Check name').inputValue(), 'Reach 3 · Island')
    await click('Run both', test)
    await test.locator('.pc-result').last().locator('.pc-pass').waitFor()
    await test.locator('.pc-result').first().locator('.pc-fail').waitFor()
    await shot('comparison')
    await save('Save check', test)
    await click('Close', test)
    await review('Story choices')
    const stored = await load()
    assert.equal(stored.playtests[0].steps.length, 1)
    assert.equal(stored.links[2].requires, 'shop')
    assert.equal(canvasConnection(stored).current, false)
    assert.equal((await game()).systems[1].value[1].requires, 'None')
    await nav('Story scenes')
    await click('All rows')
    await page.getByLabel('Scene key row 2').selectOption('1 · Pier')
    await page.getByText(/reuses the key/).waitFor()
    assert.equal(await page.getByRole('button', { name: /Review changes/ }).count(), 0)
    await click('Undo tool edit')
    await click('Scene view')
    await click('Follow Ride the night ferry')
    await list.getByLabel('Scene title').fill('Lantern Island')
    await list.getByLabel('Narration').fill('The harbor lanterns rise above the pier.')
    await shot('scene')
    await review('Story scenes')
    await page.reload()
    await nav('Story scenes')
    await page.getByLabel('Selected scene').selectOption('3 · Island')
    assert.equal(await list.getByLabel('Scene title').inputValue(), 'Lantern Island')
    const result = await game()
    assert.equal(result.code, build.code)
    assert.equal((await load()).cards[2].title, 'Island')
    assert.equal(requests.length, 0)
    await sample('storyedit', result)
    const tab = await offline()
    const state = () => tab.evaluate(() => JSON.parse(window.render_game_to_text()))
    const canvas = tab.locator('canvas')
    const marker = (await state()).targets.find((t) => t.id === 'Marker 2')
    const b = await canvas.boundingBox()
    assert.ok(Math.abs(marker.x + marker.w / 2 - (28 + 416 * 0.45)) < 2)
    await canvas.click({
      position: {
        x: ((marker.x + marker.w / 2) * b.width) / 960,
        y: ((marker.y + marker.h / 2) * b.height) / 540,
      },
    })
    await tab.evaluate(() => window.advanceTime(80))
    assert.equal((await state()).won, true)
    assert.equal((await state()).measurements['Choices made'], 1)
    await shot('ending', tab)
    console.log(
      'Edited the game story without changing its canvas, tested locked and direct routes, guarded duplicate keys and reached a renamed ending in the offline player with the new marker.',
    )
  },
  {
    setup(p) {
      p.cards = source.cards
      p.links = source.links
      p.storyStart = source.storyStart
      Object.assign(p, pathPatch(p, build, { version: canvasVersion(p), illustrations: false }, [], false))
    },
  },
)
