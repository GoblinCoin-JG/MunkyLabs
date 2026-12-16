import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adjustmentKey, readAdjustments } from '../src/custom/adjustments.ts'
import { farm, visual, crops, weather } from '../tests/fixtures/systems.ts'
const tool = {
  ...visual,
  controls: [{ key: 'days', label: 'Days', min: 2, max: 18, step: 2, value: 4 }],
  editor: { gameId: farm.id, system: crops, inputs: [weather] },
}
test('adjustment scopes separate projects, passes, code, inputs and saved values', () => {
  const key = (source = tool) => adjustmentKey('one', source, false)
  assert.equal(key(), key(structuredClone(tool)))
  assert.notEqual(key(), adjustmentKey('two', tool, false))
  assert.notEqual(key(), adjustmentKey('one', tool, true))
  assert.notEqual(key(), key({ ...tool, code: tool.code + '\n// Revised' }))
  assert.notEqual(
    key(),
    key({ ...tool, editor: { ...tool.editor, inputs: [{ ...weather, title: 'New rules' }] } }),
  )
  assert.notEqual(key(), key({ ...tool, controls: [{ ...tool.controls[0], value: 6 }] }))
})
test('restored adjustments use only known, in-range controls and checked values', () => {
  assert.ok(crops.kind === 'table')
  for (const invalid of [1, 3, 19, null, '6', false])
    assert.equal(readAdjustments(tool, JSON.stringify({ controls: { days: invalid } }), false), undefined)
  assert.equal(readAdjustments(tool, '{"controls":{"hours":4}}', false), undefined)
  assert.equal(readAdjustments(tool, '{"controls":{"days":6},"value":[{}]}', false), undefined)
  const value = structuredClone(crops.value)
  value[0].price = 7
  const json = JSON.stringify({ controls: { days: 6 }, value })
  const result = readAdjustments(tool, json, false)
  assert.equal(result?.controls.days, 6)
  assert.deepEqual(result?.proposal?.value, value)
  assert.equal(readAdjustments(tool, json, true), undefined)
  assert.equal(readAdjustments(farm, json, false), undefined)
})
