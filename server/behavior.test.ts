import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gate, hours, bakery } from '../tests/fixtures/behavior.ts'
import {
  initialBehavior,
  advanceBehavior,
  behaviorRunner,
  readBehaviorReport,
  reachable,
  sameBehavior,
  transitions,
} from '../src/engine/cartridge/behavior.ts'
import { readSystems, reviseSystem, reviseEditor, sameSchema } from '../src/engine/cartridge/systems.ts'
import { createState, removeState, neighbors } from '../src/workshop/behavior.ts'
import { systemDiff, withSystem, addEditorBrief, behaviorSuggestion } from '../src/workshop/systems.ts'
import { recoverDraft } from '../src/workshop/drafts.ts'
import { expected, actual, parseCheck, passes } from '../src/checks/model.ts'
import { firstDifference, observation } from '../src/checks/evidence.ts'
import { createConcept, gamePatch } from '../src/model.ts'
import { parseProject } from '../src/ai/backup.ts'
import { impact } from '../src/book/continuity.ts'
import {
  availablePosition,
  firstPosition,
  defaultRange,
  experimentValues,
  variant,
  variables,
} from '../src/custom/experiment.ts'
import { worldIndex } from '../src/book/world.ts'

test('behavior schemas normalize omitted transitions and reject ambiguous or broken links', () => {
  assert.equal(hours.value[0].other, '')
  assert.equal(hours.fields.length, 11)
  assert.deepEqual(readSystems([JSON.parse(JSON.stringify(hours))]), [hours])
  for (const parts of [
    { id: 'open' },
    { id: '9' },
    { color: 'red' },
    { label: '' },
    { seconds: 0 },
    { seconds: 0.001 },
    { seconds: 700 },
    { after: 'missing' },
    { after: '' },
    { event: 'Missing' },
    { next: '' },
    { alternate: 'Ring bell', other: 'closed' },
    { price: 33 },
    { serving: 'true' },
  ])
    assert.equal(
      readSystems([{ ...gate, value: [{ ...gate.value[0], ...parts }, ...gate.value.slice(1)] }]),
      undefined,
    )
  for (const extra of [
    { signals: ['timer'] },
    { signals: ['Ring bell', 'Pack up', 'Sold out', 'Ring bell'] },
    { signals: [] },
    { value: [] },
    { value: Array(21).fill(gate.value[0]) },
  ])
    assert.equal(readSystems([{ ...gate, ...extra }]), undefined)
  const changed = readSystems([{ ...gate, signals: [...gate.signals, 'Special'] }])!
  assert.equal(sameSchema(hours, changed[0]), false)
})
test('the same clock powers preview and playback, with one transition per event', () => {
  let p = initialBehavior(hours)
  assert.equal(p.id, 'baking')
  assert.equal(p.entered, true)
  for (let i = 0; i < 239; i++) p = advanceBehavior(hours, p, 1 / 60)
  assert.equal(p.entered, false)
  assert.equal(p.id, 'baking')
  p = advanceBehavior(hours, p, 1 / 60)
  assert.equal(p.id, 'open')
  assert.equal(p.via, 'timer')
  assert.equal(p.previous, 'baking')
  assert.equal(p.elapsed, 0)
  assert.equal(p.row.price, 4)
  assert.equal(advanceBehavior(hours, p, 12).id, 'sale')
  assert.equal(advanceBehavior(hours, p, 12, 'Sold out').id, 'closed')
  assert.equal(advanceBehavior(hours, p, 0.01, 'Pack up').id, 'sale')
  assert.equal(advanceBehavior(hours, p, 0.01, 'Ring bell').id, 'open')
  assert.equal(advanceBehavior(hours, p, 1200).id, 'sale')
})
test('independent behavior systems handle only the next frame and reset without stale events', () => {
  const runner = behaviorRunner([hours, { ...hours, key: 'shop2' }])!
  assert.equal(behaviorRunner([]), undefined)
  runner.input(0, true)
  runner.listen({ shop: 'Ring bell', shop2: { name: 'Ring bell' } })
  runner.input(0.01)
  assert.deepEqual(runner.report(), { shop: 'open', shop2: 'baking' })
  runner.listen({ shop: 'Pack up', shop2: 'Ring bell' })
  runner.input(0.01)
  assert.deepEqual(runner.report(), { shop: 'sale', shop2: 'open' })
  runner.listen({ shop: 'Sold out' })
  runner.input(0, true)
  runner.input(0.01)
  assert.deepEqual(runner.report(), { shop: 'baking', shop2: 'baking' })
  assert.equal(readBehaviorReport({ constructor: 'bad' }), undefined)
  assert.equal(readBehaviorReport({ shop: 'open!' }), undefined)
  assert.ok(sameBehavior(runner.report(), readBehaviorReport(runner.report())))
})
test('removing a state explicitly redirects or removes all incoming links', () => {
  const r = hours.value
  assert.equal(neighbors(r, 'sale').incoming.length, 2)
  const dropped = removeState(r, 'sale', '')
  assert.deepEqual(transitions(dropped[1]), [{ to: 'closed', event: 'Sold out' }])
  assert.equal(dropped[1].seconds, 0)
  assert.doesNotThrow(() => reviseSystem(hours, dropped))
  const revised = removeState(r, 'sale', 'open')
  assert.equal(revised[1].other, 'open')
  assert.equal(revised[1].after, 'open')
  const duplicate = createState(revised, revised[1], true)
  assert.equal(duplicate.after, duplicate.id)
  assert.equal(duplicate.other, duplicate.id)
  assert.ok(!reachable([...revised, duplicate]).has(duplicate.id))
  assert.ok(reviseSystem(hours, [...revised, duplicate]))
  assert.throws(() => removeState(r, 'sale', 'sale'))
})
test('behavior edits use the ordinary game transaction and only report real changes after a reorder', () => {
  const rows = [hours.value[3], ...hours.value.slice(0, 3)]
  const revised = reviseEditor({ gameId: bakery.id, system: hours }, { key: 'shop', value: rows })
  const game = withSystem(bakery, hours, revised.system)
  assert.equal(game.code, bakery.code)
  assert.match(systemDiff(hours, revised.system)[0], /Starting state/)
  assert.equal(systemDiff(hours, revised.system).length, 1)
  assert.throws(() => reviseEditor(revised, { key: 'shop', value: rows.slice(1) }))
  assert.match(addEditorBrief(bakery, behaviorSuggestion(bakery)), /behavior system/)
})
test('a three-way merge never drops a draft that now points to a removed state', () => {
  const draft = hours.value.map((r) => (r.id === 'baking' ? { ...r, next: 'sale' } : r))
  const saved = reviseSystem(hours, removeState(hours.value, 'sale', 'closed'))
  const result = recoverDraft(saved, { base: hours, value: draft })
  assert.ok(result.review)
  assert.equal(result.review.combined, undefined)
  assert.deepEqual(result.review.draft.value, draft)
})
test('a final behavior check detects changes that leave the score and measurements alone', () => {
  const check = parseCheck({
    name: 'Morning',
    steps: [{ frames: 1 }],
    expect: { kind: 'state', system: 'shop', state: 'open' },
  })!
  const before = { goal: 12, score: 0, hint: '', won: false, behaviors: { shop: 'baking' } }
  const after = { ...before, behaviors: { shop: 'open' } }
  assert.equal(passes(check.expect, before), false)
  assert.equal(passes(check.expect, { ...before, behaviors: undefined }), false)
  assert.equal(passes(check.expect, after), true)
  assert.match(expected(check.expect), /open/)
  assert.match(actual(before, check.expect), /baking/)
  assert.deepEqual(firstDifference([before, before], [before, after]), { index: 1, label: 'behavior' })
  const data = observation({
    check,
    runs: [{ title: 'New', states: [before, after], interrupted: false }],
    focus: { run: 0, action: 1 },
  })
  assert.ok(data?.runs[0].passed)
  assert.equal(parseCheck({ ...check, expect: { kind: 'state', system: '__proto__', state: 'open' } }), undefined)
  const base = createConcept('Bakery', 'Buns for sale')
  const project = parseProject(
    JSON.stringify({
      ...base,
      ...gamePatch(base, bakery),
      playtests: [{ ...check, id: 'c1', gameId: bakery.id }],
    }),
  )
  const index = worldIndex(project)
  assert.ok(index.edges.some((e) => e.label === 'On Pack up'))
  assert.equal([...index.items.values()].filter((i) => i.kind === 'Behavior state').length, 4)
  assert.equal(project.playtests?.[0].expect.kind, 'state')
  const next = structuredClone(bakery)
  next.systems[0].value = removeState(next.systems[0].value, 'open', 'sale')
  const updated = { ...project, ...gamePatch(project, next) }
  const affected = impact(project, updated).filter((item) => item.kind === 'Playtest check')
  assert.equal(affected.length, 1)
  assert.match(affected[0].detail, /Open for sale/)
  assert.ok(!impact(project, { ...updated, playtests: [] }).some((item) => item.kind === 'Playtest check'))
  const renamed = structuredClone(bakery)
  renamed.systems[0].value[1].label = 'Afternoon'
  assert.ok(
    !impact(project, { ...project, ...gamePatch(project, renamed) }).some(
      (item) => item.kind === 'Playtest check',
    ),
  )
})

test('a timer experiment starts on a timed state and only offers valid durations', () => {
  const game = structuredClone(bakery)
  const states = game.systems[0].value
  states.unshift(states.pop()!)
  const timer = variables(game).find((v) => v.field.key === 'seconds')!
  assert.equal(firstPosition(timer), 1)
  assert.ok(!availablePosition(timer, 0))
  const range = defaultRange(timer, 1)
  assert.ok(Number(range.start) > 0)
  const values = experimentValues(timer, 1, range, [])
  for (const value of values) assert.ok(variant(timer, 1, value))
  assert.throws(() => experimentValues(timer, 0, range, []), /uses a timer/)
  assert.throws(() => experimentValues(timer, 1, { ...range, start: '0' }, []), /0.01/)
  for (const state of states) {
    state.after = ''
    state.seconds = 0
  }
  assert.ok(!variables(game).some((v) => v.field.key === 'seconds'))
})
