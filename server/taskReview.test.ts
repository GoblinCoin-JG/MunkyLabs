import test from 'node:test'
import assert from 'node:assert/strict'
import type { Project } from '../src/types.ts'
import { createConcept, gamePatch } from '../src/model.ts'
import { farm } from '../tests/fixtures/systems.ts'
import { readTicket, taskTicket, ticketTask, taskChange, type Decision } from '../src/book/taskTicket.ts'
import { checkLink, evidenceFor } from '../src/book/results.ts'
import type { Task } from '../src/book/tasks.ts'
import type { StoredCheck } from '../src/checks/model.ts'
const concept = createConcept('Market', 'Open the festival')
const draft = { ...farm, code: farm.code + '\n// opening bonus' }
const check: StoredCheck = {
  id: 'sale',
  gameId: farm.id,
  name: 'First sale',
  steps: [{ keys: ['Space'], frames: 1 }],
  expect: { kind: 'score', minimum: 8 },
}
const extra = { ...check, id: 'other' }
const task: Task = {
  id: 'opening',
  title: 'Opening sale',
  goal: 'Eight coins',
  details: 'Sell mint',
  phase: 'Planned',
  links: [{ key: checkLink(check), label: check.name }],
  after: [],
}
const existing = {
  id: extra.id,
  gameId: farm.id,
  game: 'saved',
  check: 'first',
  time: 1,
  passed: false,
  detail: 'earlier',
}
const p: Project = {
  ...concept,
  ...gamePatch(concept, farm),
  tasks: [task],
  playtests: [check, extra],
  checkResults: [existing],
}
const ticket = taskTicket(p, task)
const sample = (score: number) => ({
  frames: [{ image: '', state: { score, won: false, hint: 'Mint', goal: 24 } }],
  complete: true,
  pass: score >= 8,
})
const report = {
  rows: [{ check, runs: [sample(4), sample(8)] }],
  count: 1,
  titles: ['Saved game', 'Proposed'],
  game: farm.title,
  time: new Date().toISOString(),
}
const choice: Decision = { owner: p, task, game: draft, report, record: true, phase: 'In review' }

test('the task link survives serialization and unrelated project edits but goes stale if a task or check changes', () => {
  assert.deepEqual(readTicket(JSON.parse(JSON.stringify(ticket))), ticket)
  assert.equal(readTicket({ id: '?', version: ticket.version }), undefined)
  assert.equal(readTicket({ ...ticket, version: 4 }), undefined)
  assert.equal(ticketTask({ ...p, name: 'Autumn', playtests: [check] }, ticket), task)
  for (const edit of [
    { tasks: [] },
    { tasks: [{ ...task, goal: 'Ten coins' }] },
    { playtests: [] },
    { playtests: [{ ...check, name: 'First day' }] },
  ]) {
    const next = { ...p, ...edit }
    assert.equal(ticketTask(next, ticket), undefined)
    assert.deepEqual(taskChange(next, draft, ticket, choice), { patch: {} })
  }
})
test('task updates require opt-in on the same game, project and task', () => {
  for (const c of [
    undefined,
    { ...choice, game: { ...draft } },
    { ...choice, task: { ...task } },
    { ...choice, owner: { ...p } },
    { ...choice, phase: undefined, record: false },
  ]) {
    assert.deepEqual(taskChange(p, draft, ticket, c).patch, {})
  }
  const update = taskChange(p, draft, ticket, choice).patch
  assert.equal(update.tasks?.[0].phase, 'In review')
  assert.equal(update.checkResults?.[0], existing)
  assert.equal(evidenceFor({ ...p, ...gamePatch(p, draft), ...update }, check).status, 'Passed')
  assert.equal(evidenceFor({ ...p, ...update }, check).status, 'Game changed')
  assert.match(update.checkResults![1].detail, /8/)
  assert.equal(task.phase, 'Planned')
})
test('partial, foreign, and stopped task reports cannot be recorded as proposal results', () => {
  for (const edit of [
    { count: 0 },
    { error: 'stopped' },
    { titles: ['Saved game'] },
    { rows: [{ ...report.rows[0], check: extra }] },
    { rows: [{ check, runs: [sample(4)] }] },
  ]) {
    assert.throws(() => taskChange(p, draft, ticket, { ...choice, report: { ...report, ...edit } }))
  }
})
