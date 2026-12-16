import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readCartridge } from '../src/ai/cartridge.ts'
import { readSystems, reviseSystem, systemSummary } from '../src/engine/cartridge/systems.ts'
import { stageTarget, inside, drawStage } from '../src/engine/cartridge/stage.ts'
import { targetAt } from '../src/engine/cartridge/targets.ts'
import {
  offsetGroup,
  arrangeLayers,
  begin,
  changeLayer,
  transform,
  wrapAngle,
  originalRatio,
} from '../src/workshop/placement.ts'
import { systemDiff, withSystem } from '../src/workshop/systems.ts'
import { lights, game2d } from '../tests/fixtures/stage.ts'
import { screenLink, resolveScreen } from '../src/director/links.ts'
import { worldIndex } from '../src/book/world.ts'
import { createConcept, gamePatch } from '../src/model.ts'
import { projectIndex } from '../src/workspaces/search.ts'
import { colorCells } from '../src/art/palette.ts'

const stage = game2d.systems![0]
if (stage.kind !== 'stage') throw Error()
const rows = stage.value,
  item = rows[2]
test('2D layouts validate object IDs, dimensions, layer roles and images before editing', () => {
  assert.deepEqual(readCartridge(game2d)?.systems, game2d.systems)
  assert.match(systemSummary(stage), /5 objects/)
  assert.equal(colorCells(stage).length, 4)
  for (const patch of [
    { x: -1 },
    { y: 541 },
    { rotation: 180.5 },
    { opacity: 0 },
    { width: 961 },
    { height: 0 },
    { x: 0.1 },
    { role: 'wrong' },
    { id: 'gold' },
    { shape: 'art9' },
    { shape: 'model1' },
    { color: '#foo' },
    { foo: 0 },
  ]) {
    const value = rows.map((r) => (r === item ? { ...r, ...patch } : r))
    assert.equal(readSystems([{ ...lights, value }]), undefined, JSON.stringify(patch))
    assert.throws(() => reviseSystem(stage, value))
  }
  assert.equal(readCartridge({ ...game2d, assets: [] }), undefined)
  const orphan = reviseSystem(
    stage,
    rows.map((r) => (r === item ? { ...r, shape: 'art2' } : r)),
  )
  assert.throws(() => withSystem(game2d, stage, orphan), /art2/)
  assert.throws(() => drawStage({} as CanvasRenderingContext2D, 'x', rows, new Map(), 0, ['x'.repeat(60)]), /Hide/)
  assert.throws(() => drawStage({} as CanvasRenderingContext2D, 'x', rows, new Map(), 0), /needs art1/)
})
test('Hit testing, snapped motion, rotation and centered resize use the selected object’s own coordinate system', () => {
  const turned = { ...item, rotation: 90 }
  assert.equal(inside(turned, item.x + 45, item.y), true)
  assert.equal(inside(turned, item.x, item.y + 42), false)
  assert.equal(inside(turned, item.x + 30, item.y + 30), false)
  assert.equal(begin(rows, item, item, 12)?.item.id, item.id)
  const resized = transform(
    { start: item, item: turned, grip: 'resize' },
    { x: item.x + 12, y: item.y + 8 },
    1,
    false,
  )
  assert.equal(resized.height, item.height - 24)
  assert.equal(resized.width, item.width + 16)
  const moved = transform({ start: item, item, grip: 'move' }, { x: 2000, y: 218 }, 20, true)
  assert.equal(moved.x, 960)
  assert.equal(moved.y, item.y)
  assert.equal(wrapAngle(-720), 0)
  assert.equal(
    transform(
      { start: { x: item.x, y: item.y - 40 }, item, grip: 'rotate' },
      { x: item.x + 44, y: item.y },
      10,
      true,
    ).rotation,
    90,
  )
  assert.deepEqual(originalRatio({ width: 30, height: 60 }, item), { width: item.width, height: item.width * 2 })
  const rotatedTarget = stageTarget('lights', 2, turned)
  assert.ok(Math.abs(rotatedTarget.w - item.height) < 0.001)
  assert.equal(targetAt([rotatedTarget], item.x + 20, item.y)?.row, 2)
})
test('Reordering 2D layers preserves stable search, artwork and storyboard links', () => {
  const source = createConcept('Lanterns', '')
  const link = screenLink(game2d, stageTarget(stage.key, 2, item))
  const reordered = reviseSystem(stage, changeLayer(rows, item, rows.length - 1))
  assert.deepEqual(
    systemDiff(stage, reordered).map((c) => c.split(' · ')[0]),
    ['Layer order'],
  )
  const next = withSystem(game2d, stage, reordered)
  const project = { ...source, ...gamePatch(source, next) }
  const world = worldIndex(project)
  const resolved = resolveScreen(
    next,
    { game: next.id, object: 'lights/coral', screen: { x: item.x, y: item.y, entry: link!.entry } },
    world,
  )
  assert.equal(resolved?.jump, item.id)
  assert.equal(
    projectIndex(project).find((x) => x.entry.label === item.label && x.entry.group === '2D object')?.entry.item,
    item.id,
  )
  assert.ok(world.edges.some((e) => e.label === 'Uses artwork'))
})

test('Moving a selection clips the group together and alignment preserves IDs and layer order', () => {
  const selected = rows.slice(2)
  const moved = offsetGroup(selected, 800, -900)
  assert.deepEqual(
    moved.map((r) => r.x),
    [370, 670, 960],
  )
  assert.deepEqual(
    moved.map((r) => r.y),
    [120, 0, 160],
  )
  const spaced = arrangeLayers(selected, 'x', 'spread')
  assert.deepEqual(
    spaced.map((r) => r.x),
    [180, 475, 770],
  )
  assert.ok(arrangeLayers(spaced, 'y', 'center').every((r) => r.y === 260))
  assert.deepEqual(
    spaced.map((r) => r.id),
    ['coral', 'jade', 'gold'],
  )
  assert.equal(selected[1].x, 480)
})
