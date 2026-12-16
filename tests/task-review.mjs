import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
import { evidenceFor, checkLink } from '../src/book/results.ts'
const draft = {
  ...farm,
  controls: [{ key: 'tip', label: 'Bonus', min: 0, max: 10, step: 1, value: 4 }],
  code: farm.code.replace('price=crop.price*', 'price=i.settings.tip+crop.price*'),
}
const checks = [4, 8].map((minimum) => ({
  name: 'Earn ' + minimum + ' coins',
  id: 'sale-' + minimum,
  gameId: farm.id,
  steps: [{ keys: ['Space'], frames: 1 }],
  expect: { kind: 'score', minimum },
}))
const task = {
  id: 'tip',
  title: 'Set the opening bonus',
  goal: 'A mint bundle pays at least eight coins.',
  details: 'Help players get started at the market.',
  phase: 'Planned',
  after: [],
  links: [{ key: checkLink(checks[1]), label: checks[1].name }],
}
await exercise(
  'task-review',
  farm,
  async ({ page, nav, button, click, shot, save, load, requests, store, game }) => {
    const card = page.getByRole('complementary', { name: 'Production task' })
    const phase = card.getByLabel('Task status on apply')
    const check = card.getByRole('checkbox', { name: 'Record results with game' })
    const report = page.getByRole('dialog', { name: 'Compare task checks' })
    const compare = async () => {
      await click('Test task checks (1)', card)
      await report.getByText('Proposed · 1 / 1 passed', { exact: true }).waitFor()
      assert.ok((await report.innerText()).includes('Saved game · Failed'))
      assert.equal(await report.getByText(checks[0].name).count(), 0)
      await shot('compare')
      await click('Use results in review', report)
      assert.equal(await check.isChecked(), false)
      await check.check()
      await phase.selectOption('In review')
    }
    await nav('Design doc')
    await click('Production', page.locator('.gd-nav'))
    await click('Task · ' + task.title)
    await click('Prepare game brief')
    await card.getByText(task.title, { exact: false }).waitFor()
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    assert.equal(requests.length, 1)
    assert.equal(requests[0].task, undefined)
    assert.ok(requests[0].message.includes(task.title))
    await page.reload()
    await click('Current game')
    await card.getByText(task.title, { exact: false }).waitFor()
    assert.equal(await phase.inputValue(), '')
    await compare()
    const slider = page.getByRole('slider', { name: 'Bonus' })
    await slider.press('ArrowRight')
    await card.getByText(/draft or project changed/).waitFor()
    assert.equal(await check.count(), 0)
    assert.equal(await phase.inputValue(), '')
    await compare()
    const unchanged = await load()
    assert.equal(unchanged.checkResults, undefined)
    assert.equal(unchanged.tasks[0].phase, 'Planned')
    await page.setViewportSize({ width: 362, height: 750 })
    await card.scrollIntoViewIfNeeded()
    await shot('phone')
    assert.ok(await card.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await page.setViewportSize({ width: 1440, height: 900 })
    await card.scrollIntoViewIfNeeded()
    await shot('draft')
    await save('Apply to game')
    const p = await load()
    assert.equal(p.tasks[0].phase, 'In review')
    assert.equal(p.checkResults.length, 1)
    assert.equal(evidenceFor(p, p.playtests[0]).status, 'No recorded run')
    assert.equal(evidenceFor(p, p.playtests[1]).status, 'Passed')
    assert.equal((await game()).controls[0].value, 5)
    assert.match(p.checkResults[0].detail, /9/)
    const versions = (await store.list()).projects[0].versions
    assert.equal(versions.length, 1)
    assert.ok(versions[0].label.includes(task.title))
    assert.deepEqual(await load(versions[0].id), unchanged)
    await page.reload()
    await nav('Design doc')
    await click('Production', page.locator('.gd-nav'))
    await click('Task · ' + task.title)
    await page
      .locator('.pd-task')
      .getByText(/Passed/)
      .waitFor()
    assert.equal(requests.length, 1)
    console.log(
      'Restored a task draft. Tested only the linked sale, invalidated earlier results after tuning and saved the revised game, In review and 9 coins in one checkpoint.',
    )
  },
  {
    model: () => draft,
    setup(p) {
      p.playtests = checks
      p.tasks = [task]
      p.sections[0].factKeys = [checkLink(checks[0])]
    },
  },
)
