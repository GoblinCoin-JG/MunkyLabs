import test from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, applyPlan, gamePatch, note, section } from '../src/model.ts'
import { farm, visual } from '../tests/fixtures/systems.ts'
import { readPlan } from '../src/ai/validate.ts'
import { parseProject } from '../src/ai/backup.ts'
import {
  blankTask,
  writeTask,
  inspectTask,
  taskTargets,
  planRows,
  linkTo,
  selectTasks,
  taskBrief,
  removeTask,
  suggestion,
} from '../src/book/production.ts'
import { planAction, readTasks, validOrder, type Task } from '../src/book/tasks.ts'
import { sourceContext } from '../src/custom/context.ts'
import { designMarkdown } from '../src/book/model.ts'
import { linkedChecks, recordSuite, checkLink } from '../src/book/results.ts'
import { projectIndex, findResults } from '../src/workspaces/search.ts'
import type { Project } from '../src/types.ts'
import type { StoredCheck } from '../src/checks/model.ts'
const initial = createConcept('Garden', 'Visit Juniper Market.')
const check: StoredCheck = {
  id: 'sale',
  name: 'First sale',
  gameId: farm.id,
  expect: { kind: 'score', minimum: 4 },
  steps: [{ frames: 1, keys: ['Space'] }],
}
const p: Project = {
  ...initial,
  ...gamePatch(initial, farm),
  playtests: [check],
  cards: [note('Greenhouse', 'Find your first herb')],
  sections: [section('Fairness', 'Everyone can trade.')],
}
const first = {
  title: 'Sell mint',
  details: 'Try the opening sale.',
  goal: 'One sale is worth four coins.',
  editor: 'crops',
}
const second = {
  title: 'Add a bonus',
  details: 'Double the earnings.',
  goal: 'A second run earns eight coins.',
  after: [1],
  editor: 'rules',
}
const third = {
  title: 'Visit the stall',
  details: 'Open the route.',
  goal: 'A road leads to the stall.',
  after: [2],
}
const action = planAction({ type: 'planWork', steps: [first, second, third] })!
test('Codex can propose a bounded batch of production tasks. Only an explicit review can add them', () => {
  const plan = (s: unknown[]) => readPlan({ reply: 'Schedule', actions: s })
  assert.deepEqual(plan([action])?.actions, [action])
  assert.equal(plan([action, { type: 'editGame' }]), undefined)
  assert.throws(() => applyPlan(p, [action]), /Review production/)
  for (const invalid of [
    [],
    [second],
    [{ ...first, after: [1] }],
    [first, { ...second, after: [1, 1] }],
    [{ ...first, id: 'mic' }],
    [{ ...first, editor: '__proto__' }],
    [first, { ...first, title: ' Sell   mint ' }],
    [{ ...first, goal: '' }],
    [{ ...first, phase: 'Done' }],
    Array.from({ length: 7 }, (_, i) => ({ ...first, title: 'task' + i })),
  ]) {
    assert.equal(plan([{ type: 'planWork', steps: invalid }]), undefined)
  }
  const tasks = planRows(p, action.steps, p.activeGameId)
  assert.equal(tasks[0].links[0].key, 'system/farm/crops')
  assert.deepEqual(planRows(p, action.steps, 'old')[0].links, [])
  const ids = tasks.map((t) => t.id)
  assert.deepEqual(selectTasks(tasks, [], ids[2], true), ids)
  assert.deepEqual(selectTasks(tasks, ids, ids[1], false), [ids[0]])
  assert.deepEqual(selectTasks(tasks, ids, ids[0], false), [])
  assert.ok(tasks.every((t) => t.phase === 'Planned'))
})
test('Dependencies cannot loop, name lookup is normalized and removing one task keeps all other links', () => {
  const tasks = planRows(p, action.steps, p.activeGameId)
  assert.ok(validOrder(tasks))
  assert.throws(() => writeTask(tasks, { ...tasks[0], after: [tasks[2].id] }), /loop/)
  assert.throws(() => writeTask(tasks, { ...tasks[2], title: 'SELL MINT' }), /already/)
  assert.throws(() => writeTask(tasks, { ...tasks[2], goal: ' ' }), /when it is done/)
  const order = inspectTask(tasks, tasks[2], taskTargets(p))
  assert.deepEqual(
    order.waiting.map((t) => t.title),
    ['Add a bonus'],
  )
  const next = writeTask(tasks, { ...tasks[1], phase: 'Done' })
  assert.equal(inspectTask(next, next[2], taskTargets(p)).waiting.length, 0)
  const removed = removeTask(tasks, tasks[1].id)
  assert.deepEqual(removed[1].after, [])
  assert.deepEqual(removed[0].links, tasks[0].links)
  assert.equal(tasks[1].phase, 'Planned')
  assert.equal(tasks[2].after.length, 1)
})
test('Backup validates the whole dependency graph and leaves missing reference labels recoverable', () => {
  const tasks = planRows(p, action.steps, p.activeGameId)
  const json = (t: unknown) => JSON.stringify({ ...p, tasks: t })
  const saved = parseProject(json(tasks))
  assert.deepEqual(saved.tasks, tasks)
  for (const entry of [
    { after: ['missing'] },
    { links: [{ key: '../escape', label: 'file' }] },
    { links: [tasks[0].links[0], tasks[0].links[0]] },
    { phase: 'QA' },
    { id: tasks[1].id },
    { after: [tasks[2].id] },
    { after: [tasks[1].id, tasks[1].id] },
  ]) {
    const bad = [{ ...tasks[0], ...entry }, ...tasks.slice(1)]
    assert.equal(readTasks(bad), undefined)
    assert.throws(() => parseProject(json(bad)), /project.tasks/)
  }
  const unrelated = { ...saved, activeGameId: undefined, cartridges: [visual] }
  const missing = inspectTask(tasks, tasks[0], taskTargets(unrelated))
  assert.equal(missing.attention[0].saved.label, 'Crop catalog')
  assert.equal(missing.links[0].target, undefined)
})
test('Production links include live titles, de-duplicate linked checks, and keep failed or stale runs visible', async () => {
  const refs = taskTargets(p)
  const target = refs.get(checkLink(check))!
  const task: Task = {
    ...blankTask(target),
    title: 'Try selling mint',
    goal: 'Four coins',
    phase: 'Done',
    links: [linkTo(target), linkTo(refs.get('card/' + p.cards[0].id)!)],
  }
  const page: Project = { ...p, tasks: [task] }
  assert.equal(linkedChecks(page).length, 1)
  assert.equal(linkedChecks(page, p.sections[0]).length, 0)
  const withDecision = { ...page, sections: [{ ...p.sections[0], factKeys: [checkLink(check)] }] }
  assert.equal(linkedChecks(withDecision).length, 1)
  assert.equal(linkedChecks(withDecision)[0].tasks[0].title, task.title)
  const get = (p: Project) => inspectTask([task], task, taskTargets(p)).attention[0]
  assert.match(get(page).target!.detail, /No recorded run/)
  const run = {
    complete: true,
    pass: true,
    frames: [{ image: '', state: { score: 4, goal: 24, won: false, hint: 'Mint' } }],
  }
  const suite = {
    rows: [{ check, runs: [run] }],
    count: 1,
    titles: ['Saved game'],
    game: farm.title,
    time: new Date().toISOString(),
  }
  const stored = { ...page, ...recordSuite(page, page, suite, 0) }
  assert.equal(get(stored), undefined)
  const failed = { ...stored, checkResults: stored.checkResults!.map((r) => ({ ...r, passed: false })) }
  assert.match(get(failed).target!.detail, /Failed/)
  const changed = { ...stored, ...gamePatch(stored, { ...farm, code: farm.code + '\n// new' }) }
  assert.match(get(changed).target!.detail, /Game changed/)
  assert.match(
    (await designMarkdown(stored, true)).markdown,
    /Production plan[\s\S]*Try selling mint[\s\S]*First sale · Passed/,
  )
  assert.equal(changed.tasks![0].phase, 'Done')
  assert.match(taskBrief({ ...p, cards: [{ ...p.cards[0], title: 'Live title' }] }, task), /Live title/)
})
test('The working summary favors what is in progress and can exclude all production tasks. Search and planning work before a build', () => {
  const tasks = planRows(p, action.steps, p.activeGameId)
  tasks[2].phase = 'In progress'
  const project = { ...p, tasks }
  const context = JSON.parse(sourceContext(project))
  assert.equal(context.production[0].title, third.title)
  assert.deepEqual(context.production[0].waitingFor, [second.title])
  assert.equal(JSON.parse(sourceContext(project, undefined, ['tasks'])).production, undefined)
  assert.ok(
    findResults(projectIndex(project), second.title).some(
      (r) => r.item === 'production/' + tasks[1].id && r.label === second.title,
    ),
  )
  assert.match(suggestion(initial, taskTargets(initial)).details, /Garden/)
  assert.match(suggestion(project, taskTargets(project)).title, /First sale/)
  assert.ok(tasks[0].links.every((l) => !Object.hasOwn(l, 'detail')))
})
