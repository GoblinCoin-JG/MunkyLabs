import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createConcept } from '../src/model.ts'
import { readCartridgeRequest } from '../src/ai/cartridge.ts'
import { parseProject } from '../src/ai/backup.ts'
import { designMarkdown } from '../src/book/model.ts'
import { farm } from '../tests/fixtures/systems.ts'
import {
  planKinds,
  starter,
  planned,
  newKey,
  customFields,
  updateField,
  resizeMap,
  updateTile,
  changeNames,
} from '../src/workshop/plannerModel.ts'
import { readPlans, planProblem, installPlans, plansAfterApply } from '../src/workshop/plans.ts'

test('all seven editor designs validate and restore as project data before the first game', async () => {
  const base = createConcept('Puddle parade', 'Jump from leaf to leaf')
  const all = planKinds.map((k) => starter(k.kind))
  assert.equal(new Set(all.map((p) => p.key)).size, 7)
  assert.equal(readPlans(all), undefined)
  const editorPlans = all.slice(0, 6)
  const data = parseProject(JSON.stringify({ ...base, editorPlans }))
  assert.ok(data.concept)
  assert.deepEqual(data.editorPlans, editorPlans)
  assert.match((await designMarkdown(data)).markdown, /Editor plans[\s\S]*Behavior graph/)
  assert.throws(() => parseProject(JSON.stringify({ ...base, editorPlans: [{ ...all[0], key: 'storyMission' }] })))
  assert.deepEqual(readPlans([all[6]]), [all[6]])
  assert.equal(newKey('Café Price', []), 'cafePrice')
  for (const label of ['3D level', 'constructor', 'prototype', '🦋', 'storyChoices', 'foo', 'A'.repeat(90)]) {
    const value = newKey(label, ['foo'], 'layout')
    assert.notEqual(value, 'foo')
    assert.ok(readPlans([{ ...all[0], key: value }]))
  }
})

test('column edits preserve compatible entries and require consent before resetting others', () => {
  const items = starter('table')
  assert.ok(items.kind === 'table')
  const added = updateField(items, 'rarity', {
    key: 'rarity',
    label: 'Rarity',
    type: 'choice',
    options: ['Plain', 'Rare'],
  })
  assert.ok(added.kind === 'table')
  assert.equal(added.value[0].rarity, 'Plain')
  assert.ok(!Object.hasOwn(items.value[0], 'rarity'))
  const narrowed = { type: 'number' as const, label: 'Value', key: 'value', min: 4, max: 10, step: 1 }
  assert.throws(() => updateField(items, 'value', narrowed), /do not fit/)
  const revised = updateField(added, 'value', narrowed, true)
  assert.ok(revised.kind === 'table')
  assert.deepEqual(
    revised.value.map((i) => i.value),
    [4, 5],
  )
  assert.throws(() => updateField(revised, 'name', { key: 'name', label: 'Rarity', type: 'text' }))
  const deleted = updateField(revised, 'rarity')
  assert.ok(deleted.kind === 'table')
  assert.ok(deleted.value.every((i) => !Object.hasOwn(i, 'rarity')))
  const path = starter('path')
  assert.ok(path.kind === 'path')
  assert.equal(customFields(path).length, 1)
  assert.throws(() => updateField(path, 'x'))
})

test('renaming roles or events updates the values, and used connections cannot disappear silently', () => {
  const behavior = starter('behavior'),
    stage = starter('stage'),
    scene = starter('scene')
  assert.ok(behavior.kind === 'behavior' && stage.kind === 'stage' && scene.kind === 'scene')
  const next = changeNames(behavior, 'Activate', 'Land')
  assert.ok(next.kind === 'behavior')
  assert.equal(next.value[0].event, 'Land')
  assert.throws(() => changeNames(next, 'Land', ''), /using/)
  assert.throws(() => changeNames(next, 'Land', 'timer'))
  assert.equal(customFields(next).length, 1)
  assert.throws(() => updateField(next, 'seconds'))
  const renamed = changeNames(scene, 'Platform', 'Island')
  assert.ok(renamed.kind === 'scene')
  assert.equal(renamed.value[0].role, 'Island')
  assert.throws(() => changeNames(stage, 'Platform', ''))
  assert.throws(() => planned({ ...stage, value: [{ ...stage.value[0], shape: 'art1' }] }))
  assert.throws(() => planned({ ...scene, value: [{ ...scene.value[0], shape: 'model1' }] }))
})

test('map planning keeps the painted origin and validates dimensions, tiles and new space', () => {
  const grid = starter('grid')
  assert.ok(grid.kind === 'grid')
  const next = resizeMap(grid, 16, 10)
  assert.ok(next.kind === 'grid')
  assert.equal(next.value[1], grid.value[1] + '....')
  assert.equal(next.value[9], '.'.repeat(16))
  assert.throws(() => resizeMap(grid, 49, 12))
  assert.throws(() => updateTile(grid, undefined, 'water', '#aaccbb'))
  const tile = updateTile(grid, 'W', 'Rivers', '#33ccdd')
  assert.ok(tile.kind === 'grid')
  assert.equal(tile.tiles[1].key, 'W')
  assert.equal(tile.tiles[1].label, 'Rivers')
  assert.deepEqual(tile.value, grid.value)
})

test('plans are explicit game inputs that survive model edits, retries and template changes', () => {
  const plan = starter('table'),
    other = starter('grid')
  const request = { kind: 'game', message: 'Test', context: '', previous: farm, plans: [plan] }
  const parsed = readCartridgeRequest(request)
  assert.deepEqual(parsed?.plans, [plan])
  assert.equal(readCartridgeRequest({ ...request, kind: 'tool' }), undefined)
  assert.equal(readCartridgeRequest({ ...request, plans: [plan, plan] }), undefined)
  const fake = { ...plan, title: 'Model tried to change it' }
  const response = installPlans({ ...farm, systems: [fake] }, [plan], farm)
  assert.deepEqual(
    response.systems.find((s) => s.key === plan.key),
    plan,
  )
  assert.equal(response.systems.length, 4)
  assert.equal(planProblem(response, [plan]), undefined)
  assert.ok(planProblem(response, [fake]))
  assert.equal(readCartridgeRequest({ ...request, previous: response, plans: [fake] }), undefined)
  assert.deepEqual(readCartridgeRequest({ ...request, previous: response })?.plans, [plan])
  assert.deepEqual(plansAfterApply([plan, other], [plan], response), { editorPlans: [other] })
  assert.deepEqual(plansAfterApply([fake], [plan], response), {})
  assert.deepEqual(plansAfterApply([plan], [plan], farm), {})
  assert.deepEqual(plansAfterApply([plan], undefined, response), {})
  assert.ok(planProblem(farm, [plan, other, starter('path'), starter('behavior')]))
})
