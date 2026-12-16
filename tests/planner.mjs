import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { parseProject } from '../src/ai/backup.ts'

const title = 'Forest gems'
const description = 'Tap to collect gems and win by reaching the daily target.'
const code = `let n=0,pressed=false
function frame(i){
 const item=i.data.gemValues[0],rules=i.data.dailyRules
 const hit=i.keys.Space||i.pointer.tap
 if(hit&&!pressed)n+=item.value
 pressed=hit
 return {score:n,goal:rules.goal,won:n>=rules.goal,hint:item.name+' • '+item.rarity,
 commands:[['gradient','#103b3a','#115257'],['circle',480,193,96,item.color],
 ['text',item.name+' · '+item.rarity,480,340,28,'#fbfbdd','center'],['text',n+' / '+rules.goal,480,418,48,'#ffffff','center']]}
}`
const codex = () => JSON.stringify({ title, description, controls: [] }) + '\n---SOURCE---\n' + code

await exercise(
  'planner',
  undefined,
  async ({ page, click, button, nav, shot, save, store, requests, game, load, offline, sample }) => {
    const dialog = page.getByRole('dialog', { name: /Plan an editor ·/ })
    const open = async (name) => {
      await click('Plan an editor')
      await click(name, page.getByRole('dialog', { name: 'Plan an editor', exact: true }))
      await dialog.waitFor()
    }
    const set = async (label, value, host = dialog) => {
      const input = host.getByLabel(label, { exact: true })
      await input.fill(value)
      await page.keyboard.press('Tab')
    }
    const discard = async () => {
      await click('Discard draft', dialog)
      await click('Discard edits')
      await dialog.waitFor({ state: 'hidden' })
    }
    await nav('Tool workshop')
    await click('Plan an editor')
    await shot('kinds')
    await click('Tile map', page.getByRole('dialog'))
    await click('Resize map · 12 × 7')
    await page.getByLabel('Columns', { exact: true }).fill('8')
    await click('Resize')
    await button('Resize map · 8 × 7').waitFor()
    await click('Add tile')
    await page.getByLabel('Tile name').fill('Harbor')
    await click('Use tile')
    await shot('grid')
    await click('Undo plan edit')
    assert.equal(await button('Edit tile Harbor').count(), 0)
    await click('Redo plan edit')
    await button('Edit tile Harbor').waitFor()
    await discard()
    await open('Behavior graph')
    await click('Rename event Activate')
    await page.getByLabel('Event name').fill('First pickup')
    await click('Use event')
    await click('Try behavior')
    await click('Send First pickup')
    await dialog.locator('.bh-current strong').filter({ hasText: 'Active' }).waitFor()
    await shot('behavior')
    await discard()
    for (const [name, key] of [
      ['3D layout', '3d'],
      ['2D layout', '2d'],
      ['Travel route', 'route'],
    ]) {
      await open(name)
      await shot(key)
      await discard()
    }
    await open('Item table')
    await set('Editor name', 'Gem values')
    await set('How should this affect the game?', 'Each pickup adds points. Show the gem name and rarity.')
    await set('Name row 1', 'Moonstone')
    await set('Points row 1', '4')
    await click('Add field')
    const field = page.getByRole('dialog', { name: 'Add field' })
    await set('Field name', 'Rarity', field)
    await field.getByRole('combobox').selectOption('choice')
    await field.locator('textarea').fill('Common\nRare')
    await click('Use field')
    await dialog.getByLabel('Rarity row 1').selectOption('Rare')
    await shot('table')
    await click('Keep for later')
    await page.reload()
    await click('Work in progress')
    await page.getByRole('button', { name: /Unfinished editor plan/ }).click()
    await dialog.waitFor()
    await click('Keep for later')
    await click('Resume editor plan')
    assert.equal(await dialog.getByLabel('Name row 1').inputValue(), 'Moonstone')
    assert.equal(await dialog.getByLabel('Rarity row 1').inputValue(), 'Rare')
    await page.setViewportSize({ width: 320, height: 730 })
    assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await save('Save plan')
    await open('Game rules')
    await set('Editor name', 'Daily rules')
    await set('Goal', '12')
    await save('Save plan')
    await open('Item table')
    await set('Editor name', 'Secret table')
    await set('Name row 1', 'An unselected value')
    await save('Save plan')
    const saved = await load()
    assert.ok(saved.concept && !saved.activeGameId)
    assert.equal(requests.length, 0)
    assert.deepEqual(
      saved.editorPlans.map((p) => p.key),
      ['gemValues', 'dailyRules', 'secretTable'],
    )
    assert.deepEqual(parseProject(JSON.stringify(saved)).editorPlans, saved.editorPlans)
    await shot('workshop')
    await click('Find in project')
    await page.locator('.mf-input input').fill('Gem values')
    await page.locator('#mf-items').getByRole('option').filter({ hasText: 'Editor plan' }).first().click()
    await dialog.waitFor()
    await click('Cancel', dialog)
    await click('Use in game brief', page.locator('.ep-library article').first())
    assert.ok(await page.getByLabel('Include Gem values').isChecked())
    await page.getByLabel('Include Daily rules').check()
    await page.getByLabel('Generation mode').selectOption('2')
    await click('Review game context')
    const request = page.getByRole('dialog', { name: 'Review Codex request' })
    await request.getByText(/Gem values · Editor plan/).waitFor()
    await shot('preview')
    await click('Request JSON', request)
    const data = JSON.parse(await request.getByLabel('Request JSON', { exact: true }).innerText())
    assert.deepEqual(data.plans, saved.editorPlans.slice(0, 2))
    assert.doesNotMatch(JSON.stringify(data), /An unselected value|Secret table/)
    await click('Close', request)
    await click('Generate preview')
    await page.waitForFunction(() => document.querySelector('.ct-review .primary:enabled'))
    assert.equal(requests.length, 2)
    assert.deepEqual(requests[1].plans, data.plans)
    assert.deepEqual(requests[1].previous.systems, data.plans)
    await page.reload()
    await click('View generation')
    await button('Apply to game').waitFor()
    assert.ok(await page.getByLabel('Include Daily rules').isDisabled())
    assert.deepEqual((await load()).editorPlans, saved.editorPlans)
    await shot('draft')
    await save('Apply to game')
    const g = await game()
    assert.deepEqual(g.systems, saved.editorPlans.slice(0, 2))
    assert.deepEqual((await load()).editorPlans, [saved.editorPlans[2]])
    const versions = (await store.list()).projects[0].versions
    assert.deepEqual((await load(versions[0].id)).editorPlans, saved.editorPlans)
    await page.reload()
    await nav('Gem values')
    await set('Points row 1', '6', page.locator('.gs-sheet'))
    await page.getByRole('button', { name: /Review changes/ }).click()
    await save('Apply to game', page.getByRole('dialog', { name: 'Review Gem values' }))
    assert.equal((await game()).code, g.code)
    await sample('planner', await game())
    const tab = await offline()
    for (let i = 1; i <= 2; i++) {
      await tab.keyboard.down('Space')
      await tab.evaluate(() => window.advanceTime(50))
      await tab.keyboard.up('Space')
      await tab.evaluate(() => window.advanceTime(50))
    }
    const status = await tab.evaluate(() => JSON.parse(window.render_game_to_text()))
    assert.ok(status.won)
    assert.equal(status.score, 12)
    assert.match(status.hint, /Moonstone.*Rare/)
    console.log(
      'Designed seven kinds before a game, recovered a custom table, sent only two selected plans, installed them in two passes, checked history and won the export after a local edit.',
    )
  },
  { brief: { name: title, description }, codex },
)
