import { exercise } from './harness.mjs'
import assert from 'node:assert/strict'
const force = (value) => [{ key: 'force', label: 'Force', min: 1, max: 10, step: 1, value }]
const rules = (boost) => [
  {
    kind: 'fields',
    key: 'day',
    title: 'Rules',
    fields: [{ key: 'boost', label: 'Extra boost', type: 'toggle' }],
    value: { boost },
  },
]
function code(extra) {
  return `let count=0,held=false
 function frame(i){
   if(i.keys.Space&&!held||i.pointer.tap)count+=i.settings.force+${extra}+(i.data.day.boost?2:0)
   held=i.keys.Space
   return {score:count,goal:60,won:count>=60,hint:'Tap or Space · Gust ${extra}',commands:[
    ['gradient','#163451','#87b8b8'],['rect',50,268,860,8,'#9fb9cc'],['circle',50+14*count,270,25,'#ffba56'],
    ['text','Catch the breeze',480,103,48,'#fff','center'],['text',String(count)+' knots',480,409,36,'#fff','center']
   ]}
 }`
}
const game = {
  id: 'kite',
  title: 'Kite club',
  description: 'Reach the far flag with a tap or Space.',
  kind: 'game',
  controls: force(2),
  systems: rules(false),
  code: code(0),
}
const choices = ['Wind at my back', 'Slow and steady', 'Fly high']
await exercise(
  'lab',
  game,
  async (h) => {
    const { page, click, button, requests, saved, store, shot } = h
    await click('Current game')
    await page.locator('#custom-brief').fill('Try different gusts of wind.')
    await page.getByLabel('Generation mode').selectOption('-1')
    await click('Use two ideas')
    await button('Generate 2 ideas').waitFor()
    await click('Add a third idea')
    for (const [i, letter] of ['A', 'B', 'C'].entries())
      await page.getByRole('textbox', { name: 'Idea ' + letter, exact: true }).fill(choices[i])
    await shot('directions')
    await click('Generate 3 ideas')
    await button('Idea C').waitFor()
    assert.deepEqual(
      requests.map((q) => q.approach),
      choices,
    )
    for (const q of requests) assert.equal(q.previous.code, game.code)
    assert.deepEqual((await store.list()).projects[0].versions, [])
    await page.reload()
    await click('Current game')
    await button('Idea C').waitFor()
    await click('Comparison lab')
    const left = page.getByLabel('Left game', { exact: true }),
      right = page.getByLabel('Right game', { exact: true })
    assert.equal(await right.inputValue(), 'step2')
    const status = (i, text) => page.locator('.lab-score').nth(i).filter({ hasText: text }).waitFor()
    await click('Play together')
    await status(1, 'Gust 3')
    await page.locator('canvas[aria-label="Left player"]').click()
    await status(0, '2 / 60')
    await status(1, '10 / 60')
    await page.keyboard.press('Space')
    await status(0, '4 / 60')
    await status(1, '20 / 60')
    await click('Pause both')
    await shot('compare')
    await left.selectOption('step0')
    await page.locator('summary').filter({ hasText: 'Tune and combine settings' }).click()
    await click('Use left · 3')
    await click('Use left Rules')
    assert.equal(await page.getByRole('switch', { name: 'Extra boost' }).getAttribute('aria-checked'), 'true')
    assert.equal(await button('Review right game').isDisabled(), true)
    await page.getByLabel('Saved check', { exact: true }).selectOption('breeze')
    await click('Run on both')
    await status(0, 'Failed')
    await status(0, '6 / 60')
    await status(1, 'Passed')
    await status(1, '8 / 60')
    await shot('blended')
    await page.getByLabel('Prototype name').fill('Spring winds')
    await click('Keep in history')
    await saved()
    await page.getByText(/added to history/).waitFor()
    const before = (await store.list()).projects[0]
    assert.equal(before.versions[0].label, 'Prototype · Spring winds')
    assert.equal((await h.game()).code, game.code)
    const kept = await h.game(before.versions[0].id)
    assert.equal(kept.controls[0].value, 3)
    assert.equal(kept.systems[0].value.boost, true)
    assert.equal(kept.code, code(3).trim())
    const strength = page.getByLabel('Right Force')
    await strength.press('ArrowRight')
    assert.equal(await strength.inputValue(), '4')
    assert.equal(await button('Keep in history').isDisabled(), true)
    let warning = ''
    page.once('dialog', async (dialog) => {
      warning = dialog.message()
      await dialog.dismiss()
    })
    await click('Close lab')
    assert.match(warning, /without keeping/)
    assert.equal(await strength.inputValue(), '4')
    await strength.press('ArrowLeft')
    await page.getByLabel('Saved check', { exact: true }).selectOption('breeze')
    await click('Run on both')
    await status(1, 'Passed')
    await click('Review right game')
    await click('Apply right game')
    await saved()
    assert.equal((await store.list()).projects.length, 1)
    assert.deepEqual(await h.game(), kept)
    const versions = (await store.list()).projects[0].versions
    assert.deepEqual(
      versions.map((v) => v.label),
      ['Before game edit', 'Prototype · Spring winds'],
    )
    await page.reload()
    await click('Current game')
    await click('Comparison lab')
    await page.setViewportSize({ width: 390, height: 844 })
    await left.selectOption({ index: 1 })
    await page.getByText('Opening saved game…').waitFor({ state: 'hidden' })
    await click('Play together')
    await status(0, 'Gust 0')
    await status(1, 'Gust 3')
    await click('Send Space')
    await status(1, '8 / 60')
    const dialog = page.getByRole('dialog', { name: 'Comparison lab' })
    assert.equal(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth), true)
    await shot('mobile')
    await click('Close lab')
    await page.setViewportSize({ width: 1440, height: 900 })
    const tab = await h.offline()
    await tab.locator('canvas').click()
    await tab.locator('#score').filter({ hasText: '8 / 60' }).waitFor()
    await tab.close()
    assert.equal(requests.length, 3)
    await h.sample('breeze', kept)
    console.log(
      'Three independent edits, page reload, shared pointer and keyboard timing, tuning and data mix, scored comparison, named favorite, explicit apply, phone playback with a version and offline score passed.',
    )
  },
  {
    setup(p) {
      p.playtests = [
        {
          id: 'breeze',
          name: 'Eight knots',
          gameId: 'kite',
          steps: [{ keys: ['Space'], frames: 1 }],
          expect: { kind: 'score', minimum: 8 },
        },
      ]
    },
    codex(task, n) {
      return (
        JSON.stringify({
          mode: 'patch',
          description: choices[n - 1],
          controls: force(1 + n * 2),
          systems: rules(n === 1),
        }) +
        '\n---SOURCE---\n' +
        code(n)
      )
    },
  },
)
