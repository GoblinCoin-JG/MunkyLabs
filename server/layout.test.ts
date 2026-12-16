import test from 'node:test'
import assert from 'node:assert/strict'
import { layout, harbor } from '../tests/fixtures/layout.ts'
import { cameraOf, fitScene, projectPoint, floorPoint } from '../src/workshop/spatial.ts'
import { readSystems, reviseSystem } from '../src/engine/cartridge/systems.ts'
import { modelBank } from '../src/engine/cartridge/media.ts'
import { readCartridge } from '../src/ai/cartridge.ts'
import { readWorld } from '../src/engine/cartridge/scene.ts'
import { systemDiff, withSystem } from '../src/workshop/systems.ts'
const system = harbor.systems![0]
if (system.kind !== 'scene') throw Error('Layout fixture not ready')
const rows = system.value
test('Scene rows normalize into named and typed game objects, preserving roles, keys and hidden state', () => {
  const system = harbor.systems![0]
  assert.equal(rows[1].role, 'Scenery')
  assert.deepEqual(readCartridge(harbor)?.systems, [system])
  const bank = modelBank(harbor.models)
  const world = readWorld([['layout', 'coast', ['palm']]], bank, new Map([['coast', rows]]))!
  assert.equal(world.objects.length, 2)
  assert.equal(world.objects[0].model, 'model1')
  assert.equal(world.objects[0].color, '#eea465')
  assert.equal(world.objects[0].system, 'coast')
  assert.deepEqual(world.objects[1].size, [1, 3, 1])
  assert.throws(() => readWorld([['layout', 'other']], bank), /key of a 3D scene/)
  assert.throws(() => readWorld([['layout', 'coast', [{}]]], bank, new Map([['coast', rows]])), /IDs/)
  assert.equal(readCartridge({ ...harbor, models: [] }), undefined)
  assert.equal(readSystems([{ ...layout, value: [rows[0], rows[0]] }]), undefined)
  for (const value of [
    { x: 513 },
    { width: 0 },
    { id: '-id' },
    { role: 'Unknown' },
    { shape: 'error' },
    { color: 'red' },
    { yaw: 0.5 },
  ]) {
    assert.equal(readSystems([{ ...layout, value: [{ ...rows[0], ...value }] }]), undefined)
  }
  const game = { ...harbor, kind: 'game' as const }
  const changed = reviseSystem(
    system,
    rows.map((r, i) => (i ? r : { ...r, x: 1 })),
  )
  assert.match(systemDiff(system, changed).join(), /X · -2 → 1/)
  assert.equal(withSystem(game, system, changed).systems[0].key, 'coast')
  assert.throws(
    () => withSystem(game, system, reviseSystem(system, [{ ...rows[0], shape: 'model2' }])),
    /unavailable/,
  )
})
test('3D drag projects back to the chosen height in both orbit and top views', () => {
  for (const elevation of [0.3, 0.57, Math.PI / 2]) {
    const camera = cameraOf({ ...fitScene(rows), elevation })
    for (const row of rows) {
      const p = projectPoint(camera, [Number(row.x), Number(row.y), Number(row.z)])!
      assert.ok(p.x > 0 && p.x < 960 && p.y > 0 && p.y < 540)
      const floor = floorPoint(camera, p.x, p.y, Number(row.y))!
      assert.ok(Math.abs(floor.x - Number(row.x)) < 1e-6)
      assert.ok(Math.abs(floor.z - Number(row.z)) < 1e-6)
    }
  }
})
