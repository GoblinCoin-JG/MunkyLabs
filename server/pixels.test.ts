import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  areaOf,
  areaFraction,
  columns,
  rows,
  distances,
  whole,
  percentText,
  changesIn,
} from '../src/checks/pixels.ts'
test('visual differences use RGB, count the last row and column, and reject mismatched dimensions', () => {
  const a = new Uint8ClampedArray(columns * rows * 4),
    b = a.slice()
  b[0] = 15
  b[3] = 255
  b[b.length - 3] = 128
  const diff = distances(a, b)
  assert.equal(diff[0], 15)
  assert.deepEqual(changesIn(diff, 128, whole).bounds, [columns - 1, rows - 1, columns, rows])
  assert.equal(changesIn(diff, 15, whole).count, 2)
  assert.equal(changesIn(diff, 16, [0, 0, 240, 135]).count, 0)
  assert.equal(changesIn(diff, 129, whole).bounds, undefined)
  assert.throws(() => distances(a, b.slice(1)))
})
test('a reverse drag yields one valid area for marking in normalized frame coordinates', () => {
  assert.deepEqual(areaOf(225, 100, 8, 17), [8, 17, 225, 100])
  assert.deepEqual(areaOf(-10, -1, 0, 0), [0, 0, 1, 1])
  assert.deepEqual(areaOf(700, 500, 500, 300), [479, 269, 480, 270])
  assert.deepEqual(areaFraction([120, 0, 480, 135]), [0.25, 0, 1, 0.5])
  assert.equal(percentText(0), '0%')
  assert.equal(percentText(0.00001), '<0.1%')
  assert.equal(percentText(99.8), '99.8%')
})
