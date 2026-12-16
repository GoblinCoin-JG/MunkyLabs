import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { starter } from '../src/workshop/plannerModel.ts'
import { parseProject } from '../src/ai/backup.ts'

const data = {
  ...starter('table'),
  key: 'calendar',
  title: 'Tide calendar',
  description: 'High tide allows ferry traffic.',
  value: [
    { name: 'Monday', value: 3, color: '#127b9a' },
    { name: 'Tuesday', value: 1, color: '#5e9888' },
  ],
}
const prompt = 'What should you be able to change?'
const message = 'A tide calendar for daily crossings.'
let canceled = false
async function codex(task, n, signal) {
  if (n === 1) return JSON.stringify({ ...data, code: 'extra' })
  if (n === 2)
    return new Promise((_, reject) => {
      const stop = () => {
        canceled = true
        reject(Error('Canceled'))
      }
      if (signal.aborted) stop()
      else signal.addEventListener('abort', stop, { once: true })
    })
  if (n === 3) return JSON.stringify(data)
  const previous = JSON.parse(task.text).plans[0]
  return JSON.stringify({
    ...previous,
    title: 'Do not rename',
    description: 'Do not replace',
    key: 'other',
    fields: [...previous.fields, { key: 'sailing', label: 'Ferry runs', type: 'toggle' }],
    value: previous.value.map((row) => ({ ...row, sailing: row.value >= 2 })),
  })
}

await exercise(
  'editor-draft',
  undefined,
  async ({ page, nav, button, click, save, shot, load, requests }) => {
    const choice = page.getByRole('dialog', { name: 'Plan an editor', exact: true })
    const start = page.getByRole('dialog', { name: 'Describe an editor', exact: true })
    const revise = page.getByRole('dialog', { name: 'Revise editor draft' })
    const preview = page.getByRole('dialog', { name: 'Review Codex request' })
    const editor = page.getByRole('dialog', { name: /Plan an editor ·/ })
    const field = (name) => editor.getByLabel(name, { exact: true })
    const requestJSON = async () => {
      await click('Request JSON', preview)
      return JSON.parse(await preview.getByLabel('Request JSON', { exact: true }).innerText())
    }
    const brief = start.getByLabel(prompt)
    const old = await load()
    await nav('Tool workshop')
    await click('Plan an editor')
    await click('Describe an editor', choice)
    await click('Suggest from my project')
    assert.ok(await brief.inputValue())
    await start.getByLabel('Editor type').selectOption('table')
    await brief.fill(message)
    await click('Back', start)
    await click('Close', choice)
    await page.reload()
    await click('Work in progress')
    await page.getByRole('button', { name: /Unsent editor brief/ }).click()
    await start.waitFor()
    assert.equal(await brief.inputValue(), message)
    assert.equal(await start.getByLabel('Editor type').inputValue(), 'table')
    await shot('brief')
    await page.setViewportSize({ width: 320, height: 720 })
    assert.ok(await start.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Review editor request', start)
    await click('Clear optional', preview)
    const first = await requestJSON()
    await click('Use these settings', preview)
    assert.equal(first.message, message)
    assert.equal(first.focus, 'table')
    assert.deepEqual(Object.keys(first).sort(), ['context', 'focus', 'message'])
    assert.doesNotMatch(first.context, /secret/)
    assert.equal(requests.length, 0)
    await click('Draft editor', start)
    await start
      .getByRole('alert')
      .filter({ hasText: /chosen format/ })
      .waitFor()
    assert.equal(await brief.inputValue(), message)
    assert.deepEqual(requests[0], first)
    await click('Draft editor', start)
    await button('Stop', start).waitFor()
    await tick(() => requests.length === 2)
    await click('Stop', start)
    await tick(() => canceled)
    assert.equal(await brief.inputValue(), message)
    await click('Draft editor', start)
    await editor.waitFor()
    assert.equal(await field('Name row 1').inputValue(), 'Monday')
    await field('Editor name').fill('Island timetable')
    await field('Points row 1').fill('5')
    await page.keyboard.press('Tab')
    await click('Refine with Codex', editor)
    await revise.getByLabel('What should change?').fill('Mark days with a ferry.')
    await click('Review editor request', revise)
    const second = await requestJSON()
    assert.equal(second.plans.length, 1)
    assert.equal(second.plans[0].title, 'Island timetable')
    assert.equal(second.plans[0].value[0].value, 5)
    assert.doesNotMatch(JSON.stringify(second), /secret/)
    await click('Use these settings', preview)
    await click('Revise draft', revise)
    await revise.waitFor({ state: 'hidden' })
    assert.deepEqual(requests[3], second)
    assert.equal(await field('Editor name').inputValue(), 'Island timetable')
    assert.equal(
      await editor.getByRole('textbox', { name: 'How should this affect the game?' }).inputValue(),
      data.description,
    )
    assert.equal(await field('Ferry runs row 1').isChecked(), true)
    assert.equal(await field('Ferry runs row 2').isChecked(), false)
    await shot('revision')
    await click('Undo plan edit')
    assert.equal(await field('Ferry runs row 1').count(), 0)
    assert.equal(await field('Points row 1').inputValue(), '5')
    await click('Redo plan edit')
    assert.equal(await field('Ferry runs row 1').isChecked(), true)
    await click('Keep for later', editor)
    await page.reload()
    await click('Work in progress')
    await page.getByRole('button', { name: /Unfinished editor plan/ }).click()
    await editor.waitFor()
    assert.deepEqual(await load(), old)
    assert.equal(await field('Ferry runs row 1').isChecked(), true)
    await save('Save plan', editor)
    const result = await load()
    assert.ok(result.concept && !result.activeGameId)
    assert.equal(result.editorPlans.length, 1)
    const [plan] = result.editorPlans
    assert.equal(plan.key, 'islandTimetable')
    assert.equal(plan.value[0].value, 5)
    assert.equal(plan.value[0].sailing, true)
    assert.deepEqual(parseProject(JSON.stringify(result)).editorPlans, result.editorPlans)
    await button('Edit plan Island timetable').waitFor()
    assert.equal(requests.length, 4)
    console.log(
      'Recovered the brief, checked the exact filtered request, rejected an invalid editor, stopped an in-flight draft, undid and redid a revision. Only saving added the plan. No game created.',
    )
  },
  { brief: { name: 'Ferry base', description: 'A secret map of tidal crossings.' }, codex },
)

async function tick(condition) {
  const end = Date.now() + 6000
  while (!condition() && Date.now() < end) await new Promise((r) => setTimeout(r, 50))
  assert.ok(condition())
}
