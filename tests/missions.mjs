import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/layout.ts'
import { projectPoint } from '../src/workshop/spatial.ts'

// Stub only the CLI boundary. A deliberate source patch leaves the host to
// install and validate the mission alongside the existing scene and assets.
const source = `let n=0,held=false
function frame(i){
 const steps=i.data.storyMission,step=steps[n]
 const pressed=i.pointer.tap||i.keys.Space&&!held
 held=i.keys.Space
 if(pressed&&step&&(!step.target||i.data.coast.some(r=>r.id===step.target)))n++
 const current=steps[n]
 const hint=current?current.objective+' / '+current.trigger:steps[steps.length-1].outcome
 return {score:n,goal:steps.length,won:!current,hint,commands:[
 ['gradient','#14395b','#eecfa9'],['camera',1,6,12,0,0,0,50],
 ['box',0,-.2,0,48,.3,48,'#469899','ocean'],['box',0,-.1,0,13,.2,1,'#cc9963','pier'],['layout','coast'],
 ['text',hint,480,55,32,'#ffffff','center'],
 ['text','Signal '+n+' / '+steps.length,480,495,25,'#ffffff','center']
 ]}
}`
let passedImage
await exercise(
  'missions',
  harbor,
  async (h) => {
    const { click, nav, button, page, shot, game, save, requests, load, store, sample, offline } = h
    const field = (name) => page.getByLabel(name, { exact: true })
    await click('Playtest')
    await click('Start game')
    await page.locator('.ct-hint').filter({ hasText: 'Pier at -2' }).waitFor()
    await click('Direct this moment')
    const surface = field('Annotate the captured frame')
    await page.locator('dialog button[aria-label="Download PNG"]:enabled').waitFor()
    await click('Select scene object')
    const b = await surface.boundingBox()
    const hit = projectPoint({ eye: [1, 6, 12], target: [0, 0, 0], fov: 50 }, [3, 1.5, -1])
    await surface.click({ position: { x: (b.width * hit.x) / 960, y: (b.height * hit.y) / 540 } })
    await page.getByRole('status').filter({ hasText: 'beacon' }).waitFor()
    await field('Beat title').fill('Light the beacon')
    await save('Add to storyboard')
    await nav('Storyboard')
    assert.deepEqual((await load()).beats[1].subject, { game: harbor.id, object: 'beacon', layout: 'coast' })
    await click('Open Harbor layout', page.locator('li').filter({ hasText: 'Light the beacon' }))
    await field('Selected object').waitFor()
    assert.equal(await field('Selected object').inputValue(), 'beacon')
    await nav('Storyboard')
    await click('Plan mission')
    await click('Beat 1 · Call from shore')
    await field('Use this beat as a step').check()
    assert.ok(await button('Save plan').isDisabled())
    await field('Trigger').fill('Tap to signal')
    await field('Target object').fill('arch')
    await field('Outcome').fill('A light appears')
    await click('Beat 2 · Light the beacon')
    await field('Use this beat as a step').check()
    assert.equal(await field('Target object').inputValue(), 'beacon')
    assert.equal(await field('Trigger').inputValue(), 'Reach beacon')
    await field('Trigger').fill('Tap to light')
    await field('Outcome').fill('Safe passage!')
    await page.locator('.ms-sync input').check()
    await shot('plan')
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('phone')
    assert.ok(await page.locator('.ml-dialog').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await page.setViewportSize({ width: 1440, height: 900 })
    await save('Prepare game preview')
    const form = page.locator('.ct-prompt')
    assert.match(await page.locator('#custom-brief').inputValue(), /2 attached steps/)
    assert.ok(await form.locator('.ms-attach input').isChecked())
    assert.equal(requests.length, 0)
    assert.equal((await load()).beats[0].objective.target, 'arch')
    await shot('brief')
    await click('Preview edit', form)
    await button('Apply to game').waitFor()
    assert.equal(requests[0].mission.value[1].target, 'beacon')
    assert.match(passedImage, /^data:image\//)
    assert.equal((await game()).systems.length, 1)
    await save('Apply to game')
    const before = await game()
    assert.deepEqual(
      before.systems.map((s) => s.key),
      ['coast', 'storyMission'],
    )
    assert.deepEqual(before.models, harbor.models)
    await page.reload()
    await nav('Storyboard')
    await button('Plan mission').waitFor()
    await shot('saved')
    await click('Plan mission')
    await field('Trigger').fill('Press Space or tap to signal')
    await click('Test in game')
    const dialog = page.locator('.ml-dialog').last()
    const test = dialog.locator('canvas')
    await dialog.getByText('Call from shore / Press Space or tap to signal').waitFor()
    await test.click()
    await dialog.getByText('Light the beacon / Tap to light').waitFor()
    await test.click()
    await dialog.getByText('Safe passage!').waitFor()
    await shot('win')
    await click('Review changes', dialog)
    await save('Apply to game', dialog)
    const updated = await game()
    assert.equal(updated.systems[1].value[0].trigger, 'Press Space or tap to signal')
    assert.equal((await load()).beats[0].objective.trigger, 'Press Space or tap to signal')
    assert.equal(
      (await game((await store.list()).projects[0].versions[0].id)).systems[1].value[0].trigger,
      'Tap to signal',
    )
    assert.equal(requests.length, 1)
    await sample('missions', updated)
    const tab = await offline()
    await tab.locator('#score').filter({ hasText: '0 / 2' }).waitFor()
    for (let i = 1; i <= 2; i++) {
      await tab.locator('canvas').click()
      await tab
        .locator('#score')
        .filter({ hasText: i + ' / 2' })
        .waitFor()
    }
    assert.equal((await tab.evaluate(() => JSON.parse(window.render_game_to_text()))).won, true)
    console.log(
      'Selected a captured layout object, generated two steps with a numbered reference, revised the trigger in play, synced both files with history and won offline. One simulated Codex call.',
    )
  },
  {
    setup(project) {
      project.beats = [{ id: 'call', title: 'Call from shore', image: '', notes: 'Signal the lighthouse' }]
    },
    codex(task) {
      passedImage = task.image
      return '{"mode":"patch"}\n---SOURCE---\n' + source
    },
  },
)
