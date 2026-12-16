import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, visual } from './fixtures/systems.ts'
const delayed = "if(i.t>.06) return {commands:[['line',1,2,3,4,5,'#192332']]}"
const breakAfter = (source, when = delayed) =>
  source.replace('function frame(i){', 'function frame(i){' + when + '\n')
const build = {
  ...farm,
  code: breakAfter(farm.code, delayed.replace('if(i.t', 'if(i.data.crops[0].price===13 && i.t')),
}
await exercise(
  'startup',
  build,
  async (h) => {
    const { page, click, button, nav, shot, game, load, requests, store, save } = h
    let workers = 0
    page.on('worker', (w) => {
      if (w.url().endsWith('/cartridge.js')) workers++
    })
    const problem = page.getByRole('dialog', { name: 'Startup check failed' })
    const unchanged = async () => {
      assert.deepEqual(await game(), build)
      assert.equal((await store.list()).projects[0].versions.length, 0)
    }
    await click('Current game')
    const brief = page.locator('#custom-brief')
    await brief.fill('Try a new camera')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    await page.reload()
    await click('Current game')
    await button('Apply to game').waitFor()
    assert.equal(workers, 0, 'Loading a saved game or pending draft must not run the code')
    await click('Apply to game')
    await problem.waitFor()
    assert.match(await problem.innerText(), /numeric drawing coordinate/)
    assert.equal(workers, 1)
    await shot('error')
    await unchanged()
    await click('Prepare a fix with Codex', problem)
    assert.match(await brief.inputValue(), /numeric drawing coordinate/)
    assert.equal(requests.length, 1)
    assert.ok(await button('Apply to game').isDisabled())
    await click('Discard')
    await nav('Crop catalog')
    const price = page.getByLabel('Sale price row 1')
    await price.fill('13')
    await page.getByRole('button', { name: /^Review changes/ }).click()
    await click('Apply to game')
    await problem.waitFor()
    await unchanged()
    await click('Back to preview', problem)
    const review = page.getByRole('dialog', { name: 'Review Crop catalog' })
    await click('Back to editor', review)
    await click('Reset to saved data')
    await click('Design visual tool')
    await click('Generate')
    await click('Save to project')
    await problem.waitFor()
    await click('Back to preview', problem)
    assert.equal((await load()).cartridges.length, 1)
    await click('Discard')
    await nav('Current game')
    await brief.fill('Try a safe change')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    let resume
    const gate = new Promise((r) => {
      resume = r
    })
    await page.route('**/cartridge.js', async (r) => {
      await gate
      await r.continue().catch(() => {})
    })
    await click('Apply to game')
    await click('Cancel', page.getByRole('dialog', { name: 'Checking startup' }))
    resume()
    await page.unroute('**/cartridge.js')
    await unchanged()
    await save('Apply to game')
    assert.equal((await game()).title, 'Clear morning')
    assert.equal((await store.list()).projects[0].versions.length, 1)
    console.log(
      'Reload stayed idle. Timed game errors, broken data and invalid tools could not be applied. Cancellation and retry preserved history.',
    )
  },
  {
    model: (request, n) =>
      request.kind === 'tool'
        ? { ...visual, code: breakAfter(visual.code) }
        : n === 1
          ? { ...build, code: breakAfter(farm.code) }
          : { ...build, title: 'Clear morning' },
  },
)
