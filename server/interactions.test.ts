import { test } from 'node:test'
import assert from 'node:assert/strict'
import { orchard } from '../tests/fixtures/interactions.ts'
import {
  actionProblem,
  makeInteraction,
  openLabel,
  roleSummary,
  startInteraction,
  interactionData,
} from '../src/workshop/interactions.ts'
import { hitAt } from '../src/engine/cartridge/hit.ts'
import { layoutBounds, readMotion } from '../src/engine/cartridge/motion.ts'
import { stageTarget } from '../src/engine/cartridge/stage.ts'
import { readWorld } from '../src/engine/cartridge/scene.ts'
import { projectPoint } from '../src/workshop/spatial.ts'
import { withSystem } from '../src/workshop/systems.ts'
import { readCartridge } from '../src/ai/cartridge.ts'
import { reviseSystem, type Row } from '../src/engine/cartridge/systems.ts'
import { createConcept, gamePatch } from '../src/model.ts'
import { parseProject } from '../src/ai/backup.ts'

test('a tap hits the visible rotated surface, ignores hidden layers and returns only permitted metadata', () => {
  const layout = orchard()
  if (layout.kind !== 'stage') throw Error()
  const r = layout.value
  const layer = new Map([[layout.key, r]])
  const targets = r.map((v, i) => stageTarget(layout.key, i, v))
  const at = (x: number, y: number) => hitAt(x, y, undefined, targets, layer)
  assert.deepEqual(at(210, 230), { id: 'apple', row: 3, system: 'orchard' })
  assert.equal(at(179, 200)?.id, 'tree')
  assert.equal(at(370, 170)?.id, 'pear')
  assert.equal(at(331, 128)?.id, 'tree')
  assert.equal(hitAt(210, 230, undefined, targets.slice(0, 3), layer)?.id, 'tree')
  assert.equal(at(4, 4), undefined)
  assert.equal(at(-1, 0), undefined)
  const manual = { id: 'shortcut', system: 'tiles', row: 0, column: 0, x: 205, y: 215, w: 35, h: 35 }
  assert.deepEqual(hitAt(210, 230, undefined, [...targets, manual], layer), {
    id: 'shortcut',
    system: 'tiles',
    row: 0,
    column: 0,
  })
  assert.equal(hitAt(240, 235, undefined, [...targets, manual], layer)?.id, 'apple')
})
test('3D press resolves depth, layout identity and visible object omissions', () => {
  const scene = orchard(true)
  if (scene.kind !== 'scene') throw Error()
  const rows = new Map([[scene.key, scene.value]])
  const camera = ['camera', 0, 5, 11, 0, 0, 0, 53]
  const commands = [camera, ['layout', scene.key]]
  const all = readWorld([...commands], undefined, rows)!
  const point = projectPoint(all.camera, [-2, 2, 0.2])!
  const at = (s: typeof all) => hitAt(point.x, point.y, s, [], new Map())
  assert.deepEqual(at(all), { id: 'apple', system: 'valley' })
  const behind = readWorld([camera, ['layout', scene.key, ['apple']]], undefined, rows)!
  assert.notEqual(at(behind)?.id, 'apple')
  const cover = readWorld([...commands, ['sphere', -1, 3.5, 5.6, 0.75, '#121212', 'umbrella']], undefined, rows)!
  assert.deepEqual(at(cover), { id: 'umbrella' })
})
test('stable bounds include full turns and offset waypoints in 2D and 3D', () => {
  const flat = orchard()
  if (flat.kind !== 'stage') throw Error()
  const item = {
    ...flat.value[0],
    x: 200,
    y: 100,
    width: 30,
    height: 40,
    motion: readMotion({ mode: 'loop', points: [{ seconds: 1, x: 40, y: 80, turn: 360 }] }, true)!,
  }
  assert.deepEqual(layoutBounds({ ...flat, value: [item] }), {
    x: 220,
    y: 140,
    z: 0,
    width: 90,
    height: 130,
    depth: 0,
  })
  const spatial = orchard(true)
  if (spatial.kind !== 'scene') throw Error()
  const model = {
    ...spatial.value[0],
    x: 1,
    y: 1,
    z: 1,
    width: 3,
    depth: 4,
    height: 6,
    motion: readMotion({ mode: 'once', points: [{ x: -4, y: 2, z: 8, turn: 45, seconds: 1 }] }, false)!,
  }
  assert.deepEqual(layoutBounds({ ...spatial, value: [model] }), {
    x: -1,
    y: 2,
    z: 5,
    width: 9,
    height: 8,
    depth: 13,
  })
})
test('an interaction game is editable project data with optional dependencies and guarded goals', () => {
  for (const spatial of [false, true]) {
    const layout = orchard(spatial)
    const seed = startInteraction(layout)
    const rows = seed.rules.value
    assert.deepEqual(roleSummary(layout, rows), { count: 2, points: 2 })
    const change = (id: string, patch: Row, src = rows) => src.map((r) => (r.id === id ? { ...r, ...patch } : r))
    const gated = change('Gate', { action: 'Visit', needs: 'Fruit', points: 8 })
    assert.deepEqual(roleSummary(layout, gated), { count: 3, points: 10 })
    assert.equal(actionProblem(layout, gated), undefined)
    assert.match(actionProblem(layout, change('Fruit', { needs: 'Gate' }, gated))!, /loop/)
    assert.match(actionProblem(layout, change('Fruit', { action: 'Inspect' }, gated))!, /requires/)
    assert.match(actionProblem(layout, change('Fruit', { action: 'Reset' }))!, /at least one/)
    assert.match(actionProblem(layout, rows.slice(1))!, /each layout role/)
    const game = makeInteraction('Orchard', 'orchard-game', seed)
    assert.ok(readCartridge(game))
    assert.ok(interactionData(game))
    assert.equal(interactionData({ ...game, code: game.code + '\n// revision' }), undefined)
    const config = game.systems![1]
    assert.throws(
      () => withSystem(game, config, reviseSystem(config, change('Fruit', { needs: 'Gate' }, gated))),
      /loop/,
    )
    const edited = withSystem(game, config, reviseSystem(config, gated))
    const project = createConcept('Orchard', 'Practice collecting apples')
    const reopened = parseProject(JSON.stringify({ ...project, ...gamePatch(project, edited) }))
    assert.deepEqual(reopened.cartridges?.[0], edited)
    assert.equal(edited.code, game.code)
    const noFruit = layout.value.filter((o) => o.role !== 'Fruit')
    assert.throws(() => withSystem(edited, layout, reviseSystem(layout, noFruit)), /requires/)
  }
})
test('role names and messages remain data, even when they look like source or builtin names', () => {
  const layout = orchard()
  if (layout.kind !== 'stage') throw Error()
  const roles = ['No requirement', '__proto__', 'constructor', '"` stop()']
  const test = {
    ...layout,
    key: 'objectActions',
    roles,
    value: layout.value.map((r, i) => ({ ...r, role: roles[i % roles.length] })),
  }
  const seed = startInteraction(test)
  assert.ok(!roles.includes(openLabel(test)))
  seed.rules.value[0].message = 'throw Error(1)'
  const game = makeInteraction('Offer', 'local-layout', seed)
  assert.notEqual(seed.rules.key, test.key)
  assert.doesNotMatch(game.code, /stop\(\)|throw Error\(1\)/)
  assert.ok(readCartridge(game))
})
