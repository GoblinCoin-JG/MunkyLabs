import { test } from 'node:test'
import assert from 'node:assert/strict'
import { combineGames, originalVersion } from '../src/custom/reconcile.ts'
import { stable } from '../src/workspaces/recovery.ts'
import { farm, board, crops } from '../tests/fixtures/systems.ts'
import { bakery } from '../tests/fixtures/behavior.ts'
import type { Build } from '../src/workshop/systems.ts'

test('only a validated baseline for the same playable game is accepted', () => {
  const raw = stable(bakery)
  assert.deepEqual(originalVersion(raw, bakery), bakery)
  assert.equal(originalVersion(raw, farm), undefined)
  assert.equal(originalVersion('{', farm), undefined)
  assert.equal(originalVersion(stable({ ...farm, code: '' }), farm), undefined)
  assert.equal(originalVersion(stable({ ...farm, kind: 'tool' }), farm), undefined)
  assert.ok(combineGames(farm, farm, bakery).issue)
  assert.ok(combineGames(farm, farm, { ...farm, kind: 'tool' }).issue)
})

test('combine scene timing and a changed file while requiring a choice for each overlapping price', () => {
  const saved = structuredClone(bakery),
    draft = structuredClone(bakery)
  saved.systems[0].value[0].seconds = 1
  saved.systems[0].value[1].price = 7
  saved.systems[0].value[2].price = 3
  draft.systems[0].value[1].price = 8
  draft.systems[0].value[2].price = 4
  draft.code += '\n// Next edition'
  draft.systems[0].title = 'Market hours'
  const plan = combineGames(bakery, saved, draft)
  assert.equal(plan.conflicts.length, 2)
  assert.deepEqual(
    plan.conflicts.map((c) => [c.before, c.saved, c.draft]),
    [
      ['4', '7', '8'],
      ['2', '3', '4'],
    ],
  )
  assert.ok(!plan.candidate && !plan.issue)
  const [one, two] = plan.conflicts
  assert.equal(combineGames(bakery, saved, draft, { [one.id]: 'draft' }).candidate, undefined)
  const { candidate } = combineGames(bakery, saved, draft, { [one.id]: 'draft', [two.id]: 'saved' })
  assert.equal(candidate?.code, draft.code)
  const rows = candidate?.systems?.[0]
  assert.ok(rows?.kind === 'behavior')
  assert.equal(rows.title, 'Market hours')
  assert.deepEqual([rows.value[0].seconds, rows.value[1].price, rows.value[2].price], [1, 8, 3])
  assert.equal(draft.systems[0].value[0].seconds, 4)
  assert.equal(saved.systems[0].value[1].price, 7)
})

test('row edits follow a unique name across reorder in either direction and avoid deleted or ambiguous rows', () => {
  const rows = structuredClone(crops),
    changed = structuredClone(crops)
  assert.ok(rows.kind === 'table' && changed.kind === 'table')
  rows.value.reverse()
  changed.value[0].price = 11
  const a = { ...farm, systems: [rows] },
    b = { ...farm, systems: [changed] },
    base = { ...farm, systems: [crops] }
  for (const result of [combineGames(base, a, b), combineGames(base, b, a)]) {
    const data = result.candidate?.systems?.[0]
    assert.ok(data?.kind === 'table')
    assert.equal(data.value[2].price, 11)
    assert.equal(data.value[2].name, 'Mint')
  }
  rows.value.pop()
  assert.equal(combineGames(base, a, b).conflicts[0]?.id, 'system/crops')
  rows.value[0].name = rows.value[1].name
  assert.ok(!combineGames(base, a, b).candidate)
  const removed = combineGames(base, b, { ...base, systems: [] })
  assert.equal(removed.conflicts[0].draft, 'Removed')
  assert.equal(
    combineGames(base, b, { ...base, systems: [] }, { 'system/crops': 'draft' }).candidate?.systems,
    undefined,
  )
})

test('painted tiles, independent source modules and new editors can travel together', () => {
  const base = {
    ...farm,
    systems: [board],
    modules: [
      { name: 'left.js', code: 'let a=1' },
      { name: 'right.js', code: 'let b=1' },
    ],
  }
  const left = structuredClone(base),
    right = structuredClone(base)
  left.modules[0].code = 'let a=2'
  right.modules[1].code = 'let b=3'
  const l = left.systems[0],
    r = right.systems[0]
  assert.ok(l.kind === 'grid' && r.kind === 'grid')
  l.value[0] = 'PGBBB....B'
  r.value[0] = 'G.BBB....G'
  right.systems.push(crops)
  const { conflicts } = combineGames(base, left, right)
  assert.deepEqual(
    conflicts.map((c) => c.saved),
    ['Petal', 'Grove'],
  )
  const result = combineGames(base, left, right, {
    [conflicts[0].id]: 'saved',
    [conflicts[1].id]: 'draft',
  }).candidate
  assert.ok(result?.systems?.[0].kind === 'grid')
  assert.equal(result.systems[0].value[0], 'P.BBB....G')
  assert.equal(result?.systems?.[1].key, 'crops')
  assert.deepEqual(
    result?.modules?.map((m) => m.code),
    ['let a=2', 'let b=3'],
  )
})

test('overlapping code and media stay private and every selected build is validated', () => {
  const geo = 'v 0 0 0\nv 0.5 0 0\nv 0 0.5 0\nf 1 2 3\n'
  const variant = (name: string): Build => ({
    ...farm,
    code: '// private ' + name + '\n' + farm.code,
    models: [{ key: 'model1', title: name, geometry: geo, color: '#fe7474' }],
  })
  const saved = variant('Crown'),
    draft = variant('Pillar')
  const { conflicts } = combineGames(farm, saved, draft)
  assert.equal(conflicts.length, 2)
  assert.doesNotMatch(JSON.stringify(conflicts), /private|v 0 0|function frame/)
  const choices = { 'model/model1': 'saved', code: 'draft' } as const
  const result = combineGames(farm, saved, draft, choices)
  assert.equal(result.candidate?.models?.[0].title, 'Crown')
  assert.equal(result.candidate?.code, draft.code)
  draft.models![0].geometry = 'broken'
  assert.ok(combineGames(farm, saved, draft, { ...choices, 'model/model1': 'draft' }).issue)
})
