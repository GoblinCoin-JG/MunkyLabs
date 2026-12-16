import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
import { designMarkdown } from '../src/book/model.ts'
import { sourceContext } from '../src/custom/context.ts'
const one = {
  title: 'Price the opening bundle',
  details: 'Test the first herb sale at the market.',
  goal: 'A mint bundle pays four coins.',
  editor: 'crops',
}
const two = {
  title: 'Tune festival earnings',
  details: 'Compare two market days.',
  goal: 'The bonus doubles the price only once.',
  editor: 'rules',
  after: [1],
}
const three = {
  title: 'Mark the route',
  details: 'Connect players with the stall.',
  goal: 'The road reaches the river.',
  after: [2],
  editor: 'road',
}
const action = { type: 'planWork', steps: [one, two, three] }
const check = {
  name: 'First sale',
  id: 'first-sale',
  gameId: farm.id,
  steps: [{ frames: 1, keys: ['Space'] }],
  expect: { kind: 'score', minimum: 4 },
}
await exercise(
  'production',
  farm,
  async ({ page, click, save, nav, button, saved, load, game, shot, requests, store }) => {
    const dialog = (name) => page.getByRole('dialog', { name, exact: true })
    const go = async (query) => {
      await page.keyboard.press('Control+k')
      const input = page.getByRole('combobox', { name: 'Search this project' })
      await input.fill(query)
      await page.locator('#mf-items').getByRole('option', { selected: true }).first().waitFor()
      await input.press('Enter')
    }
    const book = async () => {
      await nav('Design doc')
      await click('Production', page.locator('.gd-nav'))
    }
    const prompt = page.getByRole('textbox', { name: 'Ask Codex', exact: true })
    await book()
    await click('Use suggestion')
    await dialog('New production task').getByLabel('Task name').waitFor()
    assert.match(await page.getByLabel('Task name').inputValue(), /First sale/)
    await click('Cancel', dialog('New production task'))
    await click('Plan with Codex')
    await prompt.waitFor()
    assert.match(await prompt.inputValue(), /production plan/)
    assert.equal(requests.length, 0)
    await click('Send message')
    await button('Review tasks').waitFor()
    await saved()
    assert.equal((await load()).tasks, undefined)
    assert.equal(requests[0].mode, 'Autonomous')
    await click('Review tasks')
    const review = dialog('Review production tasks')
    const choices = review.getByRole('checkbox')
    await choices.first().uncheck()
    assert.ok(!(await choices.last().isChecked()))
    await choices.last().check()
    assert.ok(await choices.first().isChecked())
    await choices.last().uncheck()
    await shot('review')
    await save('Add 2 tasks to plan', review)
    assert.equal((await load()).messages.at(-1).applied, true)
    assert.deepEqual((await load()).messages.at(-1).kept, [1, 2])
    await page.getByText('Added 2 of 3 tasks', { exact: true }).waitFor()
    assert.equal((await load()).tasks.length, 2)
    assert.equal((await store.list()).projects[0].versions.length, 1)
    await click('Edit task · ' + one.title)
    const editor = dialog('Edit task')
    await click('Link Playtest · First sale', editor)
    await click('Link Decision · Creative vision', editor)
    await editor.locator('summary').click()
    await editor.locator('.pd-after').getByRole('checkbox').check()
    await click('Save task', editor)
    await editor.getByRole('alert').filter({ hasText: /loop/ }).waitFor()
    await editor.locator('.pd-after').getByRole('checkbox').uncheck()
    await shot('link')
    await save('Save task', editor)
    const stage = page.getByLabel('Status · ' + one.title)
    await stage.selectOption('In progress')
    await page.getByText('First sale · No recorded run', { exact: true }).waitFor()
    await page.getByText('Waiting for 1 task', { exact: true }).waitFor()
    await click('Run linked checks (1)')
    const report = dialog('Linked playtests')
    await report.getByText('1 / 1 passed', { exact: true }).waitFor()
    await report.getByText(/Production · Price/).waitFor()
    await save('Record results', report)
    await page.getByText(/Linked checks passed/).waitFor()
    await shot('plan')
    const fits = () => page.locator('.pd-plan').evaluate((e) => e.scrollWidth <= e.clientWidth + 1)
    assert.ok(await fits())
    await page.setViewportSize({ width: 320, height: 720 })
    assert.ok(await fits())
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    const status = page.waitForResponse(
      (r) => r.url().endsWith('/api/studio/workspaces') && r.request().postDataJSON()?.action === 'save',
    )
    await stage.selectOption('Done')
    await status
    await saved()
    assert.equal((await load()).tasks[0].phase, 'Done')
    assert.equal(await page.getByText('Waiting for 1 task', { exact: true }).count(), 0)
    const savedPlan = await load()
    assert.match((await designMarkdown(savedPlan, true)).markdown, /Production plan[\s\S]*First sale · Passed/)
    assert.ok(JSON.parse(sourceContext(savedPlan)).production.some((t) => t.title === two.title))
    await click('Open Editor · Crop catalog')
    await page.getByLabel('Sale price row 1').fill('8')
    await click('Review changes (1)')
    await save('Apply to game', dialog('Review Crop catalog'))
    assert.equal((await game()).systems[0].value[0].price, 8)
    await page.reload()
    await saved()
    await go(one.title)
    await page.getByText('First sale · Game changed', { exact: true }).waitFor()
    assert.equal(await stage.inputValue(), 'Done')
    await click('Prepare game brief')
    const brief = page.locator('#custom-brief')
    await brief.waitFor()
    const value = await brief.inputValue()
    assert.ok(value.includes(one.title))
    assert.match(value, /Game changed/)
    assert.ok(value.includes(one.goal))
    assert.equal(requests.length, 1)
    await go(two.title)
    await click('Discuss')
    await prompt.waitFor()
    assert.ok((await prompt.inputValue()).includes(two.title))
    assert.equal(requests.length, 1)
    await page.getByLabel('Filter tasks').selectOption('Needs attention')
    assert.equal(await page.locator('.pd-task').count(), 1)
    await page.getByLabel('Filter tasks').selectOption('All')
    await click('Task · ' + one.title)
    page.once('dialog', (d) => d.accept())
    await save('Remove task · ' + one.title)
    const remaining = await load()
    assert.equal(remaining.tasks.length, 1)
    assert.deepEqual(remaining.tasks[0].after, [])
    assert.equal(remaining.playtests.length, 1)
    assert.equal(remaining.sections.length, 1)
    assert.equal(remaining.messages.at(-1).applied, true)
    console.log(
      'Reviewed dependent tasks, kept two in one checkpoint, rejected a cycle, followed an editor, and retained a done task with a stale playtest after reload.',
    )
  },
  {
    setup(p) {
      p.playtests = [check]
      p.mode = 'Autonomous'
    },
    codex() {
      return JSON.stringify({ reply: 'A three-part market plan.', actions: [action] })
    },
  },
)

await exercise(
  'production-concept',
  undefined,
  async ({ page, click, nav, save, load, shot, requests }) => {
    await nav('Design doc')
    await click('Plan a task for Creative vision')
    const editor = page.getByRole('dialog', { name: 'New production task' })
    const title = editor.getByLabel('Task name')
    assert.equal(await title.inputValue(), 'Creative vision')
    await title.fill('Shape the first choice')
    await editor.getByLabel('Done when').fill('The scene ends with a readable choice.')
    await save('Add task', editor)
    await click('Open Decision · Creative vision')
    await page.locator('.gd-chapter:focus').waitFor()
    await nav('Idea canvas')
    await page.getByText('The idea', { exact: true }).first().click()
    await click('More actions')
    await click('Plan a task')
    await editor.getByLabel('Done when').fill('The opening location has a name.')
    await save('Add task', editor)
    const p = await load()
    assert.equal(p.tasks.length, 2)
    assert.equal(p.tasks[0].links[0].key, 'section/' + p.sections[0].id)
    assert.equal(p.tasks[1].links[0].key, 'card/' + p.cards[0].id)
    assert.ok(p.concept)
    assert.equal(requests.length, 0)
    await shot('view')
    await click('Open Canvas · The idea')
    await page.locator('.mini-tools').waitFor()
    console.log('A concept can plan tasks from a design decision and an idea before any game or Codex request.')
  },
  { brief: { name: 'Last ferry', description: 'Two places to go from the pier.' } },
)
