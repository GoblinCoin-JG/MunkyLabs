import test from 'node:test'
import assert from 'node:assert/strict'
import { readMeasurements, sameMeasurements } from '../src/engine/cartridge/measurements.ts'
import { parseCheck, passes } from '../src/checks/model.ts'
import { observation, firstDifference } from '../src/checks/evidence.ts'
import { tracks, series } from '../src/checks/series.ts'
import type { Run } from '../src/checks/run.ts'
const base = { score: 1, goal: 3, won: false, hint: 'Collect two' }
const check = {
  name: 'Enough fuel',
  steps: [{ frames: 1 }],
  expect: { kind: 'measurement', name: 'Fuel', compare: 'atLeast', value: 2 },
}
test('measurements have finite values, safe names and stable equality independent of order', () => {
  for (const bad of [
    { Fuel: '4' },
    { Fuel: Infinity },
    { Fuel: -1e10 },
    { '': 1 },
    { 'x\n': 1 },
    { toString: 1 },
    { constructor: 1 },
    JSON.parse('{"__proto__":1}'),
    Object.fromEntries(Array.from({ length: 9 }, (_, i) => ['v' + i, i])),
  ])
    assert.equal(readMeasurements(bad), undefined)
  const a = readMeasurements({ Fuel: 0, 'Lap time (s)': 2.35 })
  assert.deepEqual(a, { Fuel: 0, 'Lap time (s)': 2.35 })
  assert.equal(sameMeasurements(a, { 'Lap time (s)': 2.35, Fuel: 0 }), true)
  assert.equal(sameMeasurements(a, undefined), false)
})
test('a measurement threshold requires a reported final value and is recomputed for reviews', () => {
  const valid = parseCheck(check)!
  assert.equal(passes(valid.expect, base), false)
  const end = { ...base, measurements: { Fuel: 2 } }
  assert.ok(passes(valid.expect, end))
  assert.equal(parseCheck({ ...check, expect: { ...check.expect, compare: 'matches' } }), undefined)
  assert.equal(parseCheck({ ...check, expect: { ...check.expect, name: 'constructor' } }), undefined)
  const trace = observation({
    check,
    runs: [{ title: 'A', states: [base, end], passed: false, interrupted: false }],
    focus: { run: 0, action: 1 },
  })
  assert.equal(trace?.runs[0].passed, true)
  assert.equal(firstDifference([base, end], [base, base])?.label, 'measurements')
})
test('position plots skip absent targets and do not confuse pixels with world coordinates', () => {
  const target = { id: 'Glider', x: 25, y: 12, w: 14, h: 18 }
  const run: Run = {
    pass: true,
    complete: true,
    frames: [
      { state: base, image: '', targets: [target] },
      { state: base, image: '' },
      { state: base, image: '', targets: [{ ...target, x: 3 }] },
    ],
  }
  const track = tracks([run]).find((v) => v.title === 'Glider')!
  assert.deepEqual(series([run], track, 0)?.rows[0], [32, undefined, 10])
  assert.deepEqual(series([run], track, 1)?.rows[0], [21, undefined, 21])
  assert.equal(series([run], track, 2), undefined)
})
