import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/harbor.ts'
import { walkStory } from '../src/canvas/paths.ts'
import { buildStory } from '../src/canvas/game.ts'
import { hours } from './fixtures/behavior.ts'

const p = harbor()
const { game } = buildStory(p, walkStory(p), new Map())
const state = (tab) => tab.evaluate(() => JSON.parse(window.render_game_to_text()))
const advance = (tab, ms = 60) => tab.evaluate((ms) => window.advanceTime(ms), ms)
async function press(tab, key = 'Space') {
  await tab.locator('canvas').focus()
  await tab.keyboard.down(key)
  await advance(tab)
  await tab.keyboard.up(key)
  await advance(tab)
}
async function fromSave(dialog, saved) {
  await dialog.locator('input[type=file]').setInputFiles({
    name: 'test.munky-save.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(saved)),
  })
}
const progress = (host) => host.getByRole('dialog', { name: 'Game progress' })
await exercise('resume', game, async (h) => {
  const { page, click, button, load, store, shot, requests, offline, sample } = h
  const project = await load()
  const dialog = progress(page)
  await click('Current game')
  await click('Start game')
  await button('Game progress').waitFor()
  const made = page
    .locator('.ct-readings')
    .filter({ hasText: 'Choices made' })
    .locator('div')
    .filter({ hasText: 'Choices made' })
    .locator('dd')
  await page.locator('.ct-readings summary').filter({ hasText: 'Game measurements' }).click()
  await page.locator('.ct-stage canvas').focus()
  await page.keyboard.press('Space', { delay: 70 })
  await made.getByText('1', { exact: true }).waitFor()
  await click('Game progress')
  await click('Save here', dialog)
  await dialog.getByText('Saved in this browser.', { exact: true }).waitFor()
  await shot('slot')
  const [download] = await Promise.all([page.waitForEvent('download'), click('Download save', dialog)])
  assert.ok(download.suggestedFilename().endsWith('.munky-save.json'))
  const raw = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(raw.checkpoint.moves, 1)
  assert.match(raw.checkpoint.current, /Ticket office/)
  assert.equal(raw.checkpoint.visited.length, 2)
  assert.equal(raw.code, undefined)
  await click('Back to game', dialog)
  await page.reload()
  await click('Current game')
  await click('Start game')
  await page.locator('.ct-readings summary').filter({ hasText: 'Game measurements' }).click()
  await made.getByText('0', { exact: true }).waitFor()
  await click('Game progress')
  await click('Load saved game', dialog)
  await click('Load and play', dialog)
  await dialog.waitFor({ state: 'hidden' })
  await made.getByText('1', { exact: true }).waitFor()
  await shot('resumed')
  await click('Game progress')
  await click('Remove save', dialog)
  await click('Cancel', dialog)
  await button('Load saved game', dialog).waitFor()
  await click('Remove save', dialog)
  await click('Remove save', dialog)
  assert.equal(await button('Load saved game', dialog).count(), 0)
  await click('Back to game', dialog)
  assert.deepEqual(await load(), project)
  assert.equal((await store.list()).projects[0].versions.length, 0)
  const tab = await offline()
  const panel = progress(tab)
  const open = () => click('Progress', tab)
  await open()
  await fromSave(panel, { ...raw, rules: 'wrong revision' })
  await panel.getByRole('alert').filter({ hasText: 'different game or revision' }).waitFor()
  await fromSave(panel, { ...raw, checkpoint: { ...raw.checkpoint, current: 'missing' } })
  await click('Load and play', panel)
  await panel.getByRole('alert').filter({ hasText: 'unchanged' }).waitFor()
  await shot('invalid', tab)
  await click('Cancel', panel)
  await fromSave(panel, { ...raw, score: 48 })
  await click('Load and play', panel)
  await panel.getByRole('alert').filter({ hasText: 'unchanged' }).waitFor()
  await click('Cancel', panel)
  await click('Back to game', panel)
  await advance(tab)
  assert.equal((await state(tab)).measurements['Scenes visited'], 1)
  await press(tab)
  assert.equal((await state(tab)).measurements['Choices made'], 1)
  await click('Restart', tab)
  await advance(tab)
  await open()
  await fromSave(panel, raw)
  await click('Load and play', panel)
  await panel.waitFor({ state: 'hidden' })
  await advance(tab)
  assert.equal((await state(tab)).measurements['Choices made'], 1)
  await press(tab)
  assert.equal((await state(tab)).measurements['Open choices'], 3)
  await press(tab, 'ArrowDown')
  await press(tab)
  const final = await state(tab)
  assert.equal(final.won, true)
  assert.match(final.hint, /Island/)
  assert.equal(final.measurements['Choices made'], 3)
  assert.equal(final.checkpoint, undefined)
  await shot('ending', tab)
  await tab.setViewportSize({ width: 342, height: 690 })
  await open()
  await shot('phone', tab)
  assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await click('Back to game', panel)
  await sample('resume', game)
  assert.equal(requests.length, 0)
  console.log(
    'A browser slot survived reload. Restored a studio file offline, retained the ticket, reached Island and rejected stale, malformed and inaccurate saves without replacing the current run.',
  )
})

const mission = {
  kind: 'table',
  title: 'Mission',
  key: 'storyMission',
  fields: ['beat', 'objective', 'trigger', 'requires', 'match'].map((key) => ({ key, label: key, type: 'text' })),
  value: [
    { beat: 'ring', objective: 'Open the shop', trigger: 'Bell', requires: '', match: 'All' },
    { beat: 'serve', objective: 'Serve', trigger: 'Space', requires: '1', match: 'All' },
  ],
}
const level = {
  id: 'checkout',
  kind: 'game',
  title: 'Sunrise counter',
  description: 'Ring the bell then serve breakfast.',
  controls: [{ key: 'tip', label: 'Tip', min: 0, max: 10, step: 1, value: 3 }],
  systems: [hours, mission],
  code: `let n=0,down=false
function frame(i){
 if(i.resume)n=i.resume.n
 const sale=i.keys.Space&&!down
 down=!!i.keys.Space
 const phase=i.behaviors.shop
 const pay=sale&&i.mission.ready.includes(2)&&phase.row.serving
 if(pay)n+=phase.row.price+i.settings.tip
 const done=i.mission.finished
 const title=done?'Breakfast served':i.mission.ready.includes(1)?'Ring the bell':'Serve breakfast'
 return {commands:[['gradient','#512c14','#6e4422'],['circle',480,224,172,phase.row.color],['text',phase.row.label,480,219,32,'#FFFFFF','center'],['text',title,480,455,26,'#ffffff','center']],score:n,goal:7,won:done,hint:title,checkpoint:{n},completeStep:pay?2:sale?1:0,signals:sale?{shop:pay?'Sold out':'Ring bell'}:{}}
}`,
}
await exercise('saveflow', level, async ({ click, offline, shot, sample, page, load, save }) => {
  await click('Current game')
  await click('Playtest checks')
  const tests = page.getByRole('dialog', { name: 'Playtest checks' })
  await tests.getByLabel('Check name', { exact: true }).fill('Serve after a save')
  await tests.getByLabel('Expected result').selectOption('win')
  const restore = tests.getByLabel('Save and resume after this action')
  await restore.check()
  await click('Add action', tests)
  assert.equal(await restore.isChecked(), false)
  await click('Run check', tests)
  await tests.locator('.pc-pass').waitFor()
  await click('Action 1', tests)
  await shot('regression')
  await save('Save check', tests)
  const saved = await load()
  assert.equal(saved.playtests[0].steps[0].resume, true)
  assert.equal(saved.playtests[0].steps[1].resume, undefined)
  assert.equal(
    await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ml-progress-v1/')).length),
    0,
  )
  await click('Close', tests)
  await page.reload()
  await click('Export')
  await click('Check saved game')
  const ready = page.getByRole('dialog', { name: 'Check saved game' })
  await ready.getByText('Saved playtests · 1 / 1 passed').waitFor()
  await click('Back to export', ready)
  await page.keyboard.press('Escape')
  const tab = await offline()
  const panel = progress(tab)
  await advance(tab)
  await press(tab)
  assert.equal((await state(tab)).behaviors.shop, 'open')
  assert.equal((await state(tab)).hint, 'Serve breakfast')
  await click('Progress', tab)
  await click('Save here', panel)
  await click('Back to game', panel)
  await tab.reload()
  await tab.waitForFunction(() => typeof window.advanceTime === 'function')
  await advance(tab)
  await tab.locator('details summary').click()
  await tab.locator('input[type="range"]').evaluate((el) => {
    el.value = '4'
    el.dispatchEvent(new Event('input'))
  })
  await click('Progress', tab)
  await panel.getByText(/Set Tip to 3/).waitFor()
  await click('Back to game', panel)
  await tab.locator('input[type="range"]').evaluate((el) => {
    el.value = '3'
    el.dispatchEvent(new Event('input'))
  })
  await click('Progress', tab)
  await click('Load saved game', panel)
  await click('Load and play', panel)
  await panel.waitFor({ state: 'hidden' })
  await advance(tab)
  const first = await state(tab)
  assert.equal(first.behaviors.shop, 'open')
  assert.equal(first.hint, 'Serve breakfast')
  await shot('loaded', tab)
  await press(tab)
  const end = await state(tab)
  assert.equal(end.won, true)
  assert.equal(end.score, 7)
  assert.equal(end.behaviors.shop, 'closed')
  await sample('saveflow', level)
  console.log(
    'Restored the open shop, the second mission, and a compatible settings check in an offline player, then won 7/7.',
  )
})
