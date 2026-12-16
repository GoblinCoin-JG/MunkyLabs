import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'

const market = {
  ...farm,
  code: farm.code.replace(
    'return {score:total',
    `
 const bins=12-total/4
 cmds.push(['text',bins+' baskets',90,52,21,'#fff','center'])
 return {measurements:{'Stock':bins,'Profit':total*.75},directorTargets:[{id:'Courier',x:10+total*5,y:100,w:20,h:30}],score:total`,
  ),
}
const fewer = { ...market, code: market.code.replace('const bins=12-total/4', 'const bins=12-total/2') }
const checks = [
  {
    id: 'baskets',
    name: 'Restock after three sales',
    gameId: 'farm',
    steps: Array.from({ length: 3 }, () => ({ frames: 2, keys: ['Space'] })),
    expect: { kind: 'score', minimum: 12 },
  },
  {
    id: 'launch',
    name: 'No click yet',
    gameId: 'farm',
    steps: [{ frames: 6 }],
    expect: { kind: 'measurement', name: 'Profit', compare: 'atMost', value: 0 },
  },
]
await exercise(
  'measures',
  market,
  async (h) => {
    const { page, button, click, save, load, game, shot, requests } = h
    const field = (name) =>
      ['Axis', 'Final value', 'Measurement'].includes(name)
        ? page.getByRole('combobox', { name, exact: true })
        : page.getByLabel(name, { exact: true })
    const modal = page.getByRole('dialog', { name: 'Playtest checks' })
    const plot = page.locator('.pc-plot')
    const graph = plot.getByRole('slider')
    const open = async () => {
      await plot.locator('summary').click()
      await graph.waitFor()
    }
    await click('Current game')
    await click('Start game')
    await page.locator('.ct-readings summary').click()
    await page.locator('.ct-readings dd').filter({ hasText: '12' }).waitFor()
    await page.locator('.ct-stage canvas').click()
    await page.locator('.ct-readings dd').filter({ hasText: '11' }).waitFor()
    await click('Stop')
    await click('Playtest checks')
    await click('Run check')
    await modal.locator('.pc-pass').waitFor()
    await open()
    const track = field('Track measurement')
    assert.equal(await track.inputValue(), 'm/Stock')
    await graph.press('ArrowLeft')
    assert.equal(await field('Inspect action').inputValue(), '2')
    assert.match(await plot.innerText(), /10/)
    await graph.press('End')
    await track.selectOption({ label: 'Courier' })
    assert.match(await plot.innerText(), /80 px/)
    await field('Axis').selectOption('1')
    assert.match(await plot.innerText(), /115 px/)
    await track.selectOption('m/Stock')
    await click('Test final Stock value')
    assert.equal(await field('Threshold').inputValue(), '9')
    await field('Threshold').fill('10')
    await modal.locator('.pc-fail').waitFor()
    await field('Final value').selectOption('atMost')
    await modal.locator('.pc-pass').waitFor()
    await field('Measurement').fill('Unknown')
    await modal.locator('.pc-fail').waitFor()
    assert.match(await modal.innerText(), /not reported/)
    await field('Measurement').fill('Stock')
    await field('Final value').selectOption('atLeast')
    await field('Threshold').fill('9')
    await save('Save check')
    assert.deepEqual((await load()).playtests[0].expect, {
      kind: 'measurement',
      name: 'Stock',
      compare: 'atLeast',
      value: 9,
    })
    await page.reload()
    await click('Current game')
    await page.locator('#custom-brief').fill('Try a larger sale size with the same total revenue.')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    await click('Playtest checks')
    await click('Run saved checks')
    const suite = modal.locator('.pc-suite')
    await suite.getByText('Finished · 2 / 2 checks').waitFor()
    assert.match(await suite.innerText(), /New failure/)
    assert.match(await suite.innerText(), /First difference · Action 1 · measurements/)
    const [report] = await Promise.all([page.waitForEvent('download'), click('Save report')])
    const text = await readFile(await report.path(), 'utf8')
    assert.match(text, /Stock at least 9/)
    assert.match(text, /Stock 6/)
    await click('Inspect Restock after three sales')
    await modal.locator('.pc-fail').waitFor()
    await open()
    await graph.press('End')
    const key = plot.locator('.pc-key')
    assert.match(await key.innerText(), /Saved game\s*9/)
    assert.match(await key.innerText(), /Draft\s*6/)
    await shot('chart')
    await page.setViewportSize({ width: 320, height: 710 })
    await graph.focus()
    await plot.evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await shot('phone')
    assert.ok(await modal.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    assert.equal(requests.length, 1)
    assert.equal((await game()).code, market.code)
    await h.sample('measures', market)
    console.log(
      'Two equal-score versions diverged on stock. Tracked 2D position, pass threshold, missing measurement, saved check, suite report, keyboard and mobile chart passed.',
    )
  },
  {
    setup(p) {
      p.playtests = checks
    },
    model: () => fewer,
  },
)
