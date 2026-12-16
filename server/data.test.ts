import assert from 'node:assert/strict'
import { test } from 'node:test'
import { farm, puzzle } from '../tests/fixtures/systems.ts'
import { harbor } from '../tests/fixtures/layout.ts'
import {
  dataAction,
  reviewData,
  matchingSystem,
  targetFor,
  editableValues,
  type DataAction,
} from '../src/ai/data.ts'
import { readPlan } from '../src/ai/validate.ts'
import { systemVersion } from '../src/book/watch.ts'
import { sourceContext } from '../src/custom/context.ts'
import { applyPlan, gamePatch, createConcept } from '../src/model.ts'
import type { Build } from '../src/workshop/systems.ts'
import type { GameSystem } from '../src/engine/cartridge/systems.ts'
const price: DataAction = {
  type: 'editData',
  system: 'crops',
  changes: [{ row: 1, field: 'price', before: 4, value: 9 }],
}
function attempt(game: Build, system: string, changes: DataAction['changes']) {
  const action: DataAction = { type: 'editData', system, changes }
  assert.deepEqual(dataAction({ ...action }), action)
  return reviewData(game, action, targetFor(game, action)).proposed
}
test('Only a single typed proposal is accepted and it cannot run with automatic actions', () => {
  const tool = { type: 'designTool', system: 'crops' }
  const review = (...actions: unknown[]) => readPlan({ reply: 'Review', actions })
  for (const valid of [price, tool, { ...tool, inputs: ['rules'] }, { type: 'designTool' }]) {
    assert.deepEqual(review(valid)?.actions, [valid])
    assert.equal(review(valid, { type: 'navigate', space: 'play' }), undefined)
    assert.throws(() => applyPlan(createConcept('Garden', 'Market'), [valid as DataAction]))
  }
  for (const invalid of [
    { ...tool, code: 'not a field' },
    { ...tool, inputs: ['crops'] },
    { ...tool, inputs: ['rules', 'rules'] },
    { ...tool, inputs: ['constructor'] },
    { type: 'designTool', inputs: ['crops'] },
    { ...price, system: 'bad key' },
    { ...price, changes: [] },
    { ...price, changes: [{ ...price.changes[0], field: 'prototype' }] },
    { ...price, changes: [{ ...price.changes[0], value: '7' }] },
    { ...price, changes: [{ ...price.changes[0], column: 2 }] },
    { ...price, changes: [{ ...price.changes[0], row: 0 }] },
    { ...price, changes: [...price.changes, ...price.changes] },
  ])
    assert.equal(review(invalid), undefined)
})
test('All five editor kinds validate changes against the live fields and leave the original untouched', () => {
  const original = structuredClone(farm)
  const table = attempt(farm, 'crops', [
    ...price.changes,
    { field: 'season', row: 1, before: 'Spring', value: 'Summer' },
  ])
  assert.ok(table.kind === 'table')
  assert.equal(table.value[0].price, 9)
  assert.equal(table.value[0].season, 'Summer')
  assert.deepEqual(farm, original)
  const rules = attempt(farm, 'rules', [{ field: 'double', before: false, value: true }])
  assert.ok(rules.kind === 'fields' && rules.value.double)
  const path = attempt(farm, 'road', [{ field: 'x', row: 2, before: 26, value: 45 }])
  assert.ok(path.kind === 'path' && path.value[1].x === 45)
  const tiles = attempt(puzzle, 'board', [{ row: 1, column: 3, before: 'B', value: 'P' }])
  assert.ok(tiles.kind === 'grid' && tiles.value[0] === 'BBPBB....B')
  const scene = attempt(harbor, 'coast', [{ row: 2, field: 'label', before: 'Lighthouse', value: 'Lamp' }])
  assert.ok(scene.kind === 'scene' && scene.value[1].label === 'Lamp')
  assert.throws(() => attempt(harbor, 'coast', [{ row: 2, field: 'id', before: 'beacon', value: 'exit' }]))
  assert.throws(() => attempt(harbor, 'coast', [{ row: 2, field: 'shape', before: 'cylinder', value: 'model4' }]))
  assert.throws(() => attempt(puzzle, 'board', [{ row: 1, column: 3, before: 'B', value: 'X' }]))
  assert.throws(() => attempt(farm, 'crops', [{ ...price.changes[0], value: 99 }]))
  assert.throws(() => attempt(farm, 'crops', [{ ...price.changes[0], before: 3 }]))
  assert.throws(() => attempt(farm, 'rules', [{ field: 'double', row: 1, before: false, value: true }]))
})
test('Prioritize named items in bounded chat context and reject stale proposals after row moves', () => {
  const original = targetFor(farm, price)
  const changed = structuredClone(farm)
  const table = changed.systems![0]
  assert.ok(table.kind === 'table')
  table.value[1].price = 4
  table.value.reverse()
  assert.throws(() => reviewData(changed, price, original), /changed/)
  assert.throws(() => matchingSystem({ ...farm, id: 'other' }, price, original))
  assert.throws(() => reviewData(farm, price))
  assert.equal(systemVersion(farm.systems![0]), systemVersion(structuredClone(farm.systems![0])))
  const long: GameSystem = {
    ...table,
    value: Array.from({ length: 64 }, (_, i) => ({ ...table.value[1], name: i === 54 ? 'Mint' : 'Herb ' + i })),
  }
  const query = 'Make mint a summer crop and sell it for nine coins.'
  const sample = JSON.stringify(editableValues([long], query, 600))
  assert.ok(sample.length <= 600)
  assert.match(sample, /"row":55/)
  assert.match(sample, /Mint/)
  changed.systems = [long]
  const p = createConcept('Garden', 'Harvest')
  const context = sourceContext({ ...p, ...gamePatch(p, changed) }, query)
  assert.ok(context.length <= 20000)
  assert.equal(JSON.parse(context).editable[0].rows.find((r: { row: number }) => r.row === 55).values.name, 'Mint')
  assert.ok(!context.includes('function frame'))
})

test('read-only game inputs are checked before a chat tool brief is opened', () => {
  const tool = { type: 'designTool' as const, system: 'crops', inputs: ['rules'] }
  const target = targetFor(farm, tool)!
  assert.match(target.summary || '', /Reads Festival rules/)
  assert.equal(matchingSystem(farm, tool, target).key, 'crops')
  assert.equal(targetFor(farm, { ...tool, inputs: ['somethingElse'] }), undefined)
  assert.throws(() => matchingSystem({ ...farm, systems: farm.systems!.slice(0, 1) }, tool, target))
})

test('One review can combine edits across systems and is invalidated by changes to any target', () => {
  const bonus = { system: 'rules', field: 'double', before: false, value: true }
  const related: DataAction = { ...price, changes: [...price.changes, bonus] }
  const target = targetFor(farm, related)!
  assert.deepEqual(dataAction({ ...related }), related)
  assert.match(target.summary!, /Festival rules/)
  const { proposed, extras, editor } = reviewData(farm, related, target)
  assert.ok(proposed.kind === 'table' && proposed.value[0].price === 9)
  assert.deepEqual(editor.editableInputs, ['rules'])
  assert.ok(extras?.[0].kind === 'fields' && extras[0].value.double === true)
  for (const bad of [
    [bonus],
    [...price.changes, bonus, bonus],
    [...price.changes, { ...bonus, system: 'constructor' }],
    [...price.changes, { ...price.changes[0], system: 'crops' }],
  ])
    assert.equal(dataAction({ ...price, changes: bad }), undefined)
  const invalid = { ...related, changes: [...price.changes, { ...bonus, field: 'missing' }] }
  assert.throws(() => reviewData(farm, invalid, target))
  const changed = structuredClone(farm)
  const rules = changed.systems![2]
  assert.ok(rules.kind === 'fields')
  rules.value.message = 'Changed while pending'
  assert.throws(() => reviewData(changed, related, target), /changed/)
  assert.equal(targetFor({ ...farm, systems: farm.systems!.slice(0, 2) }, related), undefined)
})
test('A large table cannot crowd the other named system out of the available context', () => {
  const [table, , rules] = farm.systems!
  assert.ok(table.kind === 'table')
  const large = {
    ...table,
    value: Array.from({ length: 64 }, (_, i) => ({
      ...table.value[0],
      name: i === 62 ? 'Sunflower' : 'Plant ' + i,
    })),
  }
  const visible = JSON.stringify(
    editableValues([large, rules], 'Raise sunflower price and turn on double festival earnings', 940),
  )
  assert.match(visible, /Sunflower/)
  assert.match(visible, /double/)
  assert.match(visible, /"row":63/)
  assert.ok(visible.length <= 940)
})
