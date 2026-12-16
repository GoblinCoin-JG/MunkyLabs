import { test } from 'node:test'
import assert from 'node:assert/strict'
import { acceptsField } from '../src/engine/cartridge/systems.ts'
import { groups, nearest, projectValues, type NumberField } from '../src/workshop/balanceValues.ts'
import { crops } from '../tests/fixtures/systems.ts'

const axis: NumberField = { type: 'number', key: 'x', label: 'X', min: -1, max: 1, step: 0.3 }
test('balance previews use actual row categories, preserve other values and disclose limits', () => {
  if (crops.kind !== 'table') throw Error()
  const f = crops.fields.find((item) => item.type === 'number')! as NumberField
  const sets = groups(crops.fields, crops.value)
  const selected = sets.find((s) => s.name === 'Available · On')!.ids
  assert.deepEqual(selected, [0, 1])
  assert.deepEqual(sets.find((s) => s.name === 'Season · Summer')?.ids, [1])
  const sale = projectValues(crops.value, f, selected, { method: 'percent', first: 50 })
  assert.equal(sale.changed, 2)
  assert.deepEqual(
    sale.next.map((row) => row.price),
    [6, 12, 6],
  )
  assert.equal(sale.next[2], crops.value[2])
  assert.equal(sale.next[0].name, 'Mint')
  const high = projectValues(crops.value, f, selected, { method: 'add', first: 24 })
  assert.equal(high.limited, 1)
  assert.equal(high.next[1].price, 30)
  const equal = projectValues(crops.value, f, selected, { method: 'set', first: 5.1 })
  assert.equal(equal.rounded, 2)
  assert.equal(equal.next[0].price, 5)
  assert.deepEqual(
    crops.value.map((row) => row.price),
    [4, 8, 6],
  )
})
test('progressions follow the selected sequence and snap from the minimum with an attainable endpoint', () => {
  const rows = [{ x: -1 }, { x: 0.2 }, { x: 0.8 }, { x: 1 }]
  const next = projectValues(rows, axis, [3, 1, 0], { method: 'ramp', first: -1, last: 1 })
  assert.deepEqual(
    next.next.map((row) => row.x),
    [1, -0.1, 0.8, -1],
  )
  assert.equal(next.rounded, 1)
  assert.equal(nearest(axis, 0.92), 1)
  assert.equal(nearest(axis, 0.83), 0.8)
  assert.throws(() => projectValues(rows, axis, [1], { method: 'ramp', first: -1, last: 0 }))
  assert.throws(() => projectValues(rows, axis, [], { method: 'add', first: 2 }))
  assert.throws(() => projectValues(rows, axis, [1, 1], { method: 'add', first: 2 }))
  assert.throws(() => projectValues(rows, axis, [0], { method: 'set', first: NaN }))
})
test('fine steps stay valid at large coordinates without admitting half steps', () => {
  const tiny = { ...axis, min: -1e6, max: 1e6, step: 0.000001 }
  for (let i = 1; i <= 800; i++) {
    const value = nearest(tiny, 1e6 * Math.sin(i))
    assert.ok(acceptsField(tiny, value))
    assert.ok(!acceptsField(tiny, value + tiny.step / 2))
  }
})
