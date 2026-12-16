import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { missionData } from '../src/director/mission.ts'

const names = ['Map', 'Garden', 'Canal', 'Dock']
const beats = names.map((title) => ({
  id: title.toLowerCase(),
  title,
  image: '',
  notes: '',
  objective: { goal: 'Find the ' + title, trigger: 'Choose ' + title, outcome: 'Reached ' + title, target: '' },
}))
const game = {
  id: 'crossing',
  kind: 'game',
  title: 'Sunrise Crossing',
  description: 'Reach the dock by either route.',
  controls: [],
  code: "function frame(){return {score:0,goal:4,won:false,hint:'A map',commands:[['rect',0,0,960,540,'#001122']]}}",
  systems: [missionData(beats)],
}

const source = `let held=false
function frame(i){
 const {done,ready,ends,finished}=i.mission
 const move=i.keys.Space||i.keys.ArrowLeft||i.keys.ArrowRight
 const requested=i.pointer.tap?Math.floor(i.pointer.x/240)+1:move&&!held?(i.keys.ArrowLeft?2:i.keys.ArrowRight?3:ready[0]):0
 held=move
 const scene=i.data.storyMission
 const cmd=[['gradient','#16343e','#316260'],['text','Sunrise Crossing',480,82,48,'#fff4cf','center'],
 ['text','Tap a stop or press Space to travel',480,134,22,'#b1ddd7','center']]
 const center=[300,228,350,300]
 for (const [a,b] of [[0,1],[0,2],[1,3],[2,3]]) cmd.push(['line',120+a*240,center[a],120+b*240,center[b],'#58877e',5])
 for(let j=0;j<4;j++){
  const x=120+j*240,y=center[j],n=j+1
  const c=done.includes(n)?'#96dea0':ready.includes(n)?'#ffd48f':'#7da7b0'
  cmd.push(['circle',x,y,67,'#143e46'],['circle',x,y,62,c],['text',scene[j].title,x,y,23,'#123638','center'])
 }
 const hint=finished?'Safe at the dock':ready.map(n=>scene[n-1].title).join(' or ')
 cmd.push(['text',hint,480,477,30,'#fff8e6','center'])
 return {score:done.length,goal:4,won:finished,hint,commands:cmd,completeStep:requested}
}`
await exercise(
  'paths',
  game,
  async (h) => {
    const { page, click, nav, button, save, load, game: getGame, shot, requests, offline, sample } = h
    const choose = async (n) => click('Beat ' + n + ' · ' + names[n - 1])
    const unlock = page.getByRole('combobox', { name: 'Unlock step' })
    const requireStep = (n) => page.getByLabel('Require step ' + n + ' · ' + names[n - 1], { exact: true })
    const mark = (n) => button('Complete step ' + n + ' · ' + names[n - 1])
    const map = page.locator('.mp-preview')
    const showMap = () => map.locator('summary').click()
    await nav('Storyboard')
    await click('Plan mission')
    await choose(1)
    await unlock.selectOption('all')
    await requireStep(4).check()
    await page.getByText(/Circular dependency at/).waitFor()
    assert.equal(await button('Save plan').isDisabled(), true)
    await unlock.selectOption('previous')
    await choose(3)
    await unlock.selectOption('all')
    await requireStep(1).check()
    await requireStep(2).uncheck()
    await choose(4)
    await unlock.selectOption('any')
    await requireStep(2).check()
    await showMap()
    assert.equal(await mark(4).isDisabled(), true)
    await mark(1).click()
    assert.equal(await mark(2).isDisabled(), false)
    assert.equal(await mark(3).isDisabled(), false)
    await shot('fork')
    await mark(3).click()
    await mark(4).click()
    assert.match(await map.innerText(), /Mission complete/)
    assert.match(await map.innerText(), /Skipped/)
    await click('Reset preview')
    await mark(1).click()
    await mark(2).click()
    await page.setViewportSize({ width: 390, height: 844 })
    await map.scrollIntoViewIfNeeded()
    assert.ok(await map.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone')
    await mark(4).click()
    assert.match(await map.innerText(), /Mission complete/)
    await page.setViewportSize({ width: 1440, height: 900 })
    assert.equal(await button('Test in game').count(), 0, 'The old game needs a source upgrade.')
    await save('Save plan')
    await page.reload()
    await nav('Storyboard')
    await click('Plan mission')
    await choose(4)
    assert.equal(await unlock.inputValue(), 'any')
    assert.deepEqual((await load()).beats[3].objective.unlock.after.sort(), ['canal', 'garden'])
    await click('Prepare game preview')
    assert.match(await page.locator('#custom-brief').inputValue(), /alternate route/)
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    assert.deepEqual(
      requests[0].mission.value.map((row) => [row.requires, row.match]),
      [
        ['', 'All'],
        ['1', 'All'],
        ['1', 'All'],
        ['2,3', 'Any'],
      ],
    )
    await click('Start game')
    await page.locator('.ct-hint').filter({ hasText: 'Map' }).waitFor()
    await click('Apply to game')
    await save('Apply linked changes')
    const changed = await getGame()
    assert.equal(changed.systems.length, 1)
    assert.equal(changed.systems[0].value[3].match, 'Any')
    await sample('paths', changed)
    const tab = await offline()
    const state = () => tab.evaluate(() => JSON.parse(window.render_game_to_text()))
    const canvas = tab.locator('canvas')
    async function tap(n, score) {
      const b = await canvas.boundingBox()
      await canvas.click({ position: { x: (b.width * (n - 0.5)) / 4, y: b.height * 0.5 } })
      await tab.waitForFunction((n) => JSON.parse(window.render_game_to_text()).score === n, score)
    }
    await tap(4, 0)
    await tap(1, 1)
    await tap(2, 2)
    await tap(4, 3)
    assert.equal((await state()).won, true)
    await shot('offline', tab)
    await tab.close()
    await nav('Mission steps')
    const rows = page.getByRole('navigation', { name: 'Game objectives' })
    await rows.locator('button').nth(3).click()
    await page.getByText('After Garden or Canal', { exact: true }).waitFor()
    assert.equal(await page.getByLabel('Trigger', { exact: true }).inputValue(), 'Choose Dock')
    await shot('editor')
    await click('Edit mission plan')
    assert.equal(await unlock.inputValue(), 'any')
    await unlock.selectOption('all')
    await click('Test in game')
    await click('Playtest checks', page.getByRole('dialog', { name: 'Test in Sunrise Crossing' }))
    const checks = page.getByRole('dialog', { name: 'Playtest checks' })
    await save('Save check', checks)
    const during = await load()
    assert.equal(during.playtests.length, 1)
    assert.equal(during.beats[3].objective.unlock.mode, 'any')
    assert.equal((await getGame()).systems[0].value[3].match, 'Any')
    await click('Close', checks)
    const test = page.getByRole('dialog', { name: 'Test in Sunrise Crossing' })
    const screen = test.locator('canvas')
    const hint = async (text) => test.locator('.gs-actions span').filter({ hasText: text }).waitFor()
    const go = async (n) => {
      const b = await screen.boundingBox()
      await screen.click({ position: { x: (b.width * (n - 0.5)) / 4, y: b.height * 0.5 } })
    }
    await hint('Map')
    await go(1)
    await hint('Garden or Canal')
    await go(3)
    await hint(/^Garden$/)
    await go(4)
    await hint(/^Garden$/)
    await go(2)
    await hint(/^Dock$/)
    await go(4)
    await hint('Safe at the dock')
    await shot('both')
    await click('Restart test', test)
    await hint('Map')
    await click('Review changes', test)
    await save('Apply to game', page.getByRole('dialog', { name: 'Review Mission steps' }))
    assert.equal((await getGame()).code, changed.code)
    assert.equal((await getGame()).systems[0].value[3].match, 'All')
    assert.equal((await load()).beats[3].objective.unlock.mode, 'all')
    assert.equal(requests.length, 1)
    console.log(
      'Blocked cycles and early completion, tested both alternatives, upgraded once, won offline, edited prerequisites, preserved the unsaved plan during check creation, restarted and synced without regenerating.',
    )
  },
  {
    setup: (p) => {
      p.beats = beats
    },
    codex: () => '{"mode":"patch"}\n---SOURCE---\n' + source,
  },
)
