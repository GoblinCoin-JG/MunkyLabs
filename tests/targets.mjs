import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { puzzle, board, crops, weather } from './fixtures/systems.ts'
import { parseProject } from '../src/ai/backup.ts'

const pond = {
  ...puzzle,
  systems: [board, crops, weather],
  code: puzzle.code
    .replace(
      'let score=0',
      `
 const directorTargets=[
  {id:'Bonus',x:38,y:26,w:187,h:53,system:'rules',field:'double'},
  {id:'Plum',x:735,y:26,w:188,h:53,system:'crops',row:1}
 ]
 commands.push(['rect',38,26,187,53,'#226171',19],['text',i.data.rules.double?'Double earnings':'Normal earnings',132,53,18,'#ffffff','center'],['rect',735,26,188,53,i.data.crops[1].color,19],['text',i.data.crops[1].name+'  ·  '+i.data.crops[1].price,830,53,21,'#162137','center'])
 let score=0`,
    )
    .replace(
      'if(tile===',
      "directorTargets.push({id:'Tile '+(x+1)+'-'+(y+1),x:207+x*55,y:92+y*55,w:51,h:51,system:'board',row:y,column:x});if(tile===",
    )
    .replace('return {score', 'return {directorTargets,score'),
}
const direct = async ({ page, click }) => {
  await click('Playtest')
  await click('Start game')
  await page.locator('.ct-hint').filter({ hasText: 'Petals' }).waitFor()
  await click('Direct this moment')
  await page.locator('dialog button[aria-label="Download PNG"]:enabled').waitFor()
  await click('Select 2D target')
}
const at = async (page, x, y) => {
  const surface = page.getByLabel('Annotate the captured frame')
  const b = await surface.boundingBox()
  await surface.click({ position: { x: (b.width * x) / 960, y: (b.height * y) / 540 } })
}
await exercise('targets', pond, async (h) => {
  const { click, button, nav, page, shot, load, save, sample, offline, game } = h
  const menu = page.getByLabel('Visible 2D targets')
  const detail = page.locator('.md-inspect')
  await direct(h)
  await at(page, 397, 226)
  await detail.filter({ hasText: 'Column 4, row 3' }).waitFor()
  assert.equal(await menu.inputValue(), 'Tile 4-3')
  await page.getByLabel('Beat title').fill('Turn the grove into a beach')
  await shot('selected')
  await click('Clear selection')
  await menu.selectOption('Tile 4-3')
  await save('Add to storyboard')
  const beat = (await load()).beats[0]
  assert.equal(beat.subject.object, 'Tile 4-3')
  assert.deepEqual(beat.subject.screen.cell, { row: 2, column: 3 })
  assert.match(beat.notes, /Selected 2D target Tile 4-3/)
  await page.reload()
  await nav('Storyboard')
  await click('Open Mosaic painter', page.locator('li').filter({ hasText: 'Selected 2D target Tile 4-3' }))
  await page.waitForFunction(() =>
    document.activeElement?.getAttribute('aria-label')?.includes('at column 4, row 3'),
  )
  await page.keyboard.press('Enter')
  await page.getByLabel('Sand at column 4, row 3').waitFor()
  await click('Undo tool edit')
  await page.getByLabel('Grove at column 4, row 3').waitFor()
  await direct(h)
  await menu.selectOption('Plum')
  await save('Add to storyboard')
  await nav('Storyboard')
  await click('Open Crop catalog', page.locator('li').filter({ hasText: 'Selected 2D target Plum' }))
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Crop row 2')
  await click('Move row 2 up')
  await page.getByRole('button', { name: /^Review changes/ }).click()
  await save('Apply to game', page.locator('dialog[open]'))
  await nav('Storyboard')
  await click('Open Crop catalog', page.locator('li').filter({ hasText: 'Selected 2D target Plum' }))
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Crop row 1')
  assert.equal(await page.getByLabel('Crop row 1').inputValue(), 'Plum')
  await direct(h)
  await menu.selectOption('Bonus')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone')
  assert.ok(
    await page
      .locator('dialog[open]')
      .last()
      .evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
  )
  await page.setViewportSize({ width: 1440, height: 900 })
  await save('Add to storyboard')
  await nav('Storyboard')
  await click('Open Festival rules', page.locator('li').filter({ hasText: 'Selected 2D target Bonus' }))
  await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Double earnings')
  const current = await load()
  assert.deepEqual(parseProject(JSON.stringify(current)).beats, current.beats)
  await sample('targets', await game())
  const tab = await offline()
  const state = await tab.evaluate(() => JSON.parse(window.render_game_to_text()))
  assert.equal(state.targets.length, 72)
  await tab.close()
  console.log(
    'Picked a live tile by position, selected a named row and a rule, focused the right controls after reload and a sort, and preserved 72 named targets in the offline player.',
  )
})
await exercise('point', puzzle, async (h) => {
  await direct(h)
  await at(h.page, 483, 301)
  await h.page.locator('.md-pin-point').waitFor()
  await h.save('Add to storyboard')
  const beat = (await h.load()).beats[0]
  assert.equal(beat.subject, undefined)
  assert.match(beat.notes, /Selected point at pixel 48\d, 30\d/)
  console.log('Existing 2D games accept a point marker without target data.')
})
