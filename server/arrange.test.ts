import { test } from 'node:test'
import assert from 'node:assert/strict'
import { arrange, defaults, type Plan } from '../src/workshop/arrange.ts'
import { readSystems, reviseSystem } from '../src/engine/cartridge/systems.ts'
import { layout } from '../tests/fixtures/layout.ts'

const scene = readSystems([layout])![0]
if (scene.kind !== 'scene') throw Error('Missing scene')
const rows = scene.value
function place(options: Partial<Plan>, ids = ['arch']) {
  const result = arrange(rows, new Set(ids), { ...defaults, ...options })
  assert.deepEqual(reviseSystem(scene, result.value).value, result.value)
  return result
}

test('A whole selection rotates around its center and scales from the lowest base', () => {
  const before = structuredClone(rows)
  const ids = ['arch', 'beacon']
  assert.deepEqual(place({}, ids).value, before)
  const result = place({ x: 1, z: 2, y: 4, scale: 200, angle: 90, role: 'Scenery', color: '#554433' }, ids)
  assert.deepEqual(
    result.value.map((r) => [r.id, r.x, r.y, r.z, r.yaw, r.height]),
    [
      ['arch', 2.5, 6, 6.5, 90, 4],
      ['beacon', 0.5, 7, -3.5, 90, 6],
      ['palm', 1, 0.9, 2, 0, 1.8],
    ],
  )
  assert.equal(result.value[0].color, '#554433')
  assert.equal(result.value[0].role, 'Scenery')
  assert.equal(result.value[0].shape, 'model1')
  assert.equal(result.value[2], rows[2])
  assert.deepEqual([...result.highlight], ids)
  assert.deepEqual(before, rows)
})

test('Line, grid and ring arrangements keep originals, obey orientation and never reuse an ID', () => {
  const line = place({ pattern: 'Line', copies: 3, spacing: 2, angle: 90 })
  assert.deepEqual(
    line.value.slice(3).map((r) => [r.x, r.z, r.yaw]),
    [
      [-2, -2, 90],
      [-2, -4, 90],
      [-2, -6, 90],
    ],
  )
  assert.deepEqual(line.value.slice(0, 3), rows)
  assert.deepEqual([...line.highlight], ['arch_1', 'arch_2', 'arch_3'])
  const extended = arrange(line.value, new Set(['arch']), { ...defaults, pattern: 'Grid', copies: 3, columns: 2 })
  assert.deepEqual(
    extended.value.slice(6).map((r) => [r.id, r.x, r.z]),
    [
      ['arch_4', 1, 0],
      ['arch_5', -2, 3],
      ['arch_6', 1, 3],
    ],
  )
  const ring = place({ pattern: 'Ring', copies: 4, radius: 8 }, ['palm'])
  assert.deepEqual(
    ring.value.slice(3).map((r) => [r.x, r.z, r.yaw]),
    [
      [1, 10, 0],
      [9, 2, 90],
      [1, -6, 180],
      [-7, 2, 270],
    ],
  )
  const odd = place({ pattern: 'Ring', copies: 7, angle: 360 }, ['arch', 'beacon'])
  assert.equal(odd.highlight.size, 14)
  assert.equal(odd.value[5].yaw, 51)
  assert.ok(place({ pattern: 'Ring', copies: 7, angle: 20, orient: false }).value.every((r) => r.yaw === 0))
  assert.equal(place({ pattern: 'Line', copies: 1, x: -3 }).coincident, true)
})
test('Scatter separates centers repeatably and allows orientation changes without moving them', () => {
  const plan: Partial<Plan> = { pattern: 'Scatter', copies: 24, radius: 10, spacing: 2, seed: 17 }
  const points = (p: Partial<Plan>) =>
    place(p)
      .value.slice(3)
      .map((r) => [Number(r.x), Number(r.z)])
  const initial = points(plan)
  assert.deepEqual(points(plan), initial)
  assert.deepEqual(points({ ...plan, orient: false }), initial)
  assert.notDeepEqual(points({ ...plan, seed: 18 }), initial)
  for (const [i, [x, z]] of initial.entries()) {
    assert.ok(Math.hypot(x + 2, z) <= 10.01)
    assert.ok(Math.hypot(x + 2, z) >= 1.99)
    assert.ok(initial.slice(0, i).every(([px, pz]) => Math.hypot(x - px, z - pz) >= 1.98))
  }
})
test('Invalid and oversized group edits reject the entire plan', () => {
  assert.throws(() => place({}, []), /at least one/)
  assert.throws(() => place({ pattern: 'Grid', copies: 31 }, ['arch', 'beacon']), /64 objects/)
  assert.throws(() => place({ pattern: 'Grid', columns: NaN }), /columns/)
  assert.throws(() => place({ pattern: 'Scatter', spacing: 3, radius: 2 }), /too close/)
  assert.throws(() => place({ x: 513 }, ['arch', 'beacon']), /outside/)
  assert.throws(() => place({ angle: NaN }), /rotation/)
  assert.throws(() => place({ pattern: 'Scatter', seed: 1.5 }), /whole-number/)
  assert.throws(() => place({ pattern: 'Line', copies: 2, spacing: 400 }), /outside/)
  assert.throws(() => place({ scale: 0 }), /scale/)
  assert.equal(place({ pattern: 'Line', copies: 61 }).value.length, 64)
})
