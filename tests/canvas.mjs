import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/harbor.ts'
import { parseProject } from '../src/ai/backup.ts'
import { walkStory } from '../src/canvas/paths.ts'

await exercise(
  'canvas',
  null,
  async ({ page, click, nav, save, load, button, shot, game, sample, requests, store, offline }) => {
    const dialog = page.locator('dialog[open]')
    const label = (name) => dialog.getByLabel(name, { exact: true })
    const row = (name) => dialog.locator('.cp-row').filter({ hasText: name })
    const move = (name) => dialog.locator('.cp-go').filter({ hasText: name })
    const room = (name) => dialog.locator('.cp-main > strong').filter({ hasText: name }).waitFor()
    await nav('Idea canvas')
    await click('Canvas paths')
    await row('Take the ferry').click()
    await label('Choice label').fill('Board the ferry')
    await label('Visit first').selectOption('island')
    await dialog.getByText('Unreachable ending · Island').waitFor()
    await label('Visit first').selectOption('shop')
    await click('Place marker')
    const panel = dialog.locator('.cp-picture')
    const box = await panel.boundingBox()
    await panel.click({ position: { x: box.width * 0.45, y: box.height * 0.6 } })
    await dialog.getByText(/2 reachable endings/).waitFor()
    await shot('edit')
    await page.setViewportSize({ width: 320, height: 740 })
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Play path')
    assert.ok(await move('Board the ferry').isDisabled())
    assert.ok(await dialog.locator('.cp-marker').isDisabled())
    await shot('locked')
    await move('Get a ticket').click()
    await room('Ticket office')
    await move('Back to the pier').click()
    assert.ok(await move('Board the ferry').isEnabled())
    await dialog.locator('.cp-marker').click()
    await room('Island')
    await click('Back one')
    await click('Back one')
    await click('Back one')
    assert.ok(await move('Board the ferry').isDisabled())
    await move('Walk home').click()
    await room('Home')
    await click('Edit path')
    await save('Save path')
    const saved = await load()
    assert.equal(saved.cartridges?.length ?? 0, 0)
    assert.deepEqual(saved.links[2].pin, { x: 45, y: 60 })
    assert.equal(saved.links[2].label, 'Board the ferry')
    await page.reload()
    await nav('Idea canvas')
    await click('Canvas paths')
    assert.ok(await button('Preview as game').isEnabled())
    await click('Preview as game')
    await button('Apply to game').waitFor()
    await page.getByText(/Save 2 tested routes/).waitFor()
    assert.ok((await load()).concept)
    await page.reload()
    await nav('Build game')
    await button('Apply to game').waitFor()
    await click('Start game')
    await page.locator('.ct-hint').filter({ hasText: 'Choose a path' }).waitFor()
    await shot('draft')
    await save('Apply to game')
    const after = await game(),
      p = await load()
    assert.equal(p.cartridges.length, 1)
    assert.equal(p.playtests.length, 2)
    assert.deepEqual(
      after.systems.map((s) => s.key),
      ['storyScenes', 'storyChoices'],
    )
    assert.equal(after.systems[0].value.length, 4)
    assert.equal(after.assets.length, 1)
    assert.equal(after.systems[1].value[1].mark, true)
    assert.equal(p.activeGameId, after.id)
    assert.equal(parseProject(JSON.stringify(p)).playtests.length, 2)
    assert.doesNotMatch(JSON.stringify(after), /Unrelated/)
    assert.equal((await store.list()).projects.length, 1)
    await sample('canvas', after)
    await nav('Idea canvas')
    await click('Canvas paths')
    assert.equal(await button('Preview as game').count(), 0)
    await dialog.getByText(/game matches this path/).waitFor()
    await row('Walk home').click()
    await label('Choice label').fill('Follow the lights')
    await save('Save path')
    await click('Preview path update')
    await button('Apply to game').waitFor()
    await page.getByText(/Replace 2 unchanged route checks/).waitFor()
    await shot('update')
    await save('Apply to game')
    const synced = await load()
    assert.equal(synced.activeGameId, p.activeGameId)
    assert.equal(synced.cartridges.length, 1)
    assert.equal(synced.playtests.length, 2)
    assert.equal((await game()).systems[1].value[2].label, 'Follow the lights')
    assert.deepEqual(synced.cartridges[0].assets, after.assets)
    await page.reload()
    await nav('Idea canvas')
    await click('Canvas paths')
    await dialog.getByText(/game matches this path/).waitFor()
    await click('Prepare game brief')
    const brief = await page.locator('#custom-brief').inputValue()
    assert.match(brief, /Integrate this canvas path/)
    assert.match(brief, /Board the ferry.*visit 2 first/)
    assert.doesNotMatch(brief, /Unrelated/)
    assert.equal(requests.length, 0)
    const tab = await offline()
    const canvas = tab.locator('canvas')
    const target = async (name) => {
      const area = await tab.evaluate(
        (n) => JSON.parse(window.render_game_to_text()).targets.find((x) => x.id === n),
        name,
      )
      assert.ok(area, 'Missing target ' + name)
      const b = await canvas.boundingBox()
      await canvas.click({
        position: { x: ((area.x + area.w / 2) * b.width) / 960, y: ((area.y + area.h / 2) * b.height) / 540 },
      })
    }
    await target('Marker 2')
    await tab.evaluate(() => window.advanceTime(60))
    const state = () => tab.evaluate(() => JSON.parse(window.render_game_to_text()))
    assert.equal((await state()).measurements['Choices made'], 0)
    await target('Choice 1')
    await tab.evaluate(() => window.advanceTime(60))
    await target('Choice 4')
    await tab.evaluate(() => window.advanceTime(60))
    assert.equal((await state()).measurements['Open choices'], 3)
    await shot('unlocked', tab)
    await target('Marker 2')
    await tab.evaluate(() => window.advanceTime(60))
    const final = await state()
    assert.equal(final.won, true)
    assert.match(final.hint, /Island/)
    assert.equal(final.measurements['Choices made'], 3)
    await shot('ending', tab)
    console.log(
      'Canvas labels, pinning, backtracking and two endings tested. A blank concept became one local game with two data editors, two checks, a portable illustration and a working gate in the offline file.',
    )
  },
  {
    brief: { name: 'Last ferry' },
    setup(p) {
      Object.assign(p, harbor(), { id: 'coast' })
      p.cards[0].image = 'data:image/webp;base64,' + readFileSync('public/art/isles.webp').toString('base64')
      p.cards[0].kind = 'image'
      delete p.links[2].requires
    },
    model: () => {
      throw Error('The canvas should not contact a model.')
    },
  },
)

await exercise(
  'emptycanvas',
  null,
  async (h) => {
    const { page, click, nav, save, load } = h
    await nav('Idea canvas')
    await click('Canvas paths')
    await page.getByLabel('New scene name').fill('Depart')
    await page.keyboard.press('Escape')
    await click('Keep editing')
    assert.equal(await page.getByLabel('New scene name').inputValue(), 'Depart')
    await click('Add first scene')
    await click('Add scene')
    await page.getByLabel('New scene name').fill('Arrive')
    await page.getByLabel('Narration').fill('The lamps come on.')
    await click('Connect new scene')
    await click('Play path')
    await page.locator('.cp-go').click()
    await page.getByText('End of this path').waitFor()
    await click('Edit path')
    await save('Save path')
    const p = await load()
    assert.equal(p.cards.length, 2)
    assert.equal(walkStory(p).routes.size, 1)
    assert.ok(p.concept)
    assert.equal(p.cartridges?.length ?? 0, 0)
    console.log('An empty idea canvas can create a two-screen path without building a game.')
  },
  { brief: { name: 'Empty canvas' } },
)
