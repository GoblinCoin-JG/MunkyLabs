import { test } from 'node:test'
import assert from 'node:assert/strict'
import { firstStudy, studyRoute, terrain, connectRoute, patterns } from '../src/workshop/mapStudy.ts'
import { readSystems, reviseSystem } from '../src/engine/cartridge/systems.ts'
import { routeCheck } from '../src/workshop/routeCheck.ts'
import { board } from '../tests/fixtures/systems.ts'
if (board.kind !== 'grid') throw Error('Grid fixture required')
const sample = board
const plan = firstStudy(board.value, board.tiles)
test('board planning keeps special cells, dimensions, seeds, the schema and the original game intact', () => {
  const rows = sample.value
  const saved = [...rows]
  for (const pattern of patterns) {
    const config = { ...plan, pattern }
    const result = terrain(rows, config)
    assert.deepEqual(result, terrain(rows, config))
    assert.deepEqual(rows, saved)
    assert.ok(readSystems([reviseSystem(sample, result)]))
    for (const [i, tile] of [...rows.join('')].entries()) {
      if (tile === 'G' || tile === 'P') assert.equal(result.join('')[i], tile)
    }
    if (pattern === 'Islands' || pattern === 'Scatter') {
      assert.equal(
        result.join('').split('.').length - 1,
        Math.round(rows.join('').replace(/[GP]/g, '').length * 0.58),
      )
      assert.notDeepEqual(result, terrain(rows, { ...config, seed: 87 }))
    }
  }
})
test('route length and stranded cells respect tile types and diagonal corners', () => {
  const rows = ['.B..', 'B...', '....']
  const input = { ...plan, start: 0, end: 11, diagonal: true }
  const a = studyRoute(rows, input)
  assert.equal(a.total, 10)
  assert.equal(a.isolated, 9)
  assert.deepEqual(a.path, [])
  const b = studyRoute(rows, { ...input, walkable: ['.', 'B'] })
  assert.equal(b.isolated, 0)
  assert.equal(b.path.length, 4)
  assert.equal(studyRoute(rows, { ...input, walkable: ['.', 'B'], diagonal: false }).path.length, 6)
  assert.equal(studyRoute(rows, { ...input, start: 1 }).reached.size, 0)
  assert.deepEqual(studyRoute(['.'], { ...input, start: 0, end: 0 }).path, [0])
})
test('connecting a route prefers a long open passage to removing walls and never replaces a protected tile', () => {
  const input = { ...plan, start: 0, end: 4 }
  const rows = ['.BBB.', '..G..', '.B...']
  const proposal = connectRoute(rows, input)
  assert.ok(proposal)
  assert.deepEqual([...proposal.changes], [11])
  assert.deepEqual(proposal.rows, ['.BBB.', '..G..', '.....'])
  assert.equal(studyRoute(proposal.rows, input).path.length, 9)
  assert.equal(connectRoute(['..G..'], input), undefined)
  assert.equal(connectRoute(['G....'], input), undefined)
  assert.deepEqual(connectRoute(['...GB'], { ...input, walkable: ['.', 'G'] })?.rows, ['...G.'])
  assert.deepEqual(connectRoute(['B'], { ...input, start: 0, end: 0 })?.rows, ['.'])
})
test('the largest supported map and thin boards generate and navigate without wrapping edges', () => {
  for (const [width, height] of [
    [1, 1],
    [1, 20],
    [22, 1],
    [3, 4],
    [5, 5],
    [12, 10],
    [48, 32],
  ]) {
    const rows = Array.from({ length: height }, () => '.'.repeat(width))
    for (const pattern of patterns) {
      const input = { ...plan, start: 0, end: width * height - 1, pattern }
      const result = terrain(rows, input)
      assert.equal(result.length, height)
      assert.ok(result.every((s) => s.length === width && /^[.B]+$/.test(s)))
      const passage = connectRoute(result, input)
      assert.ok(passage)
      const { path } = studyRoute(passage.rows, input)
      assert.ok(path.length >= width + height - 1)
      for (let i = 1; i < path.length; i++) {
        assert.equal(
          Math.abs((path[i] % width) - (path[i - 1] % width)) +
            Math.abs(Math.floor(path[i] / width) - Math.floor(path[i - 1] / width)),
          1,
        )
      }
    }
  }
})

test('route input sequences preserve key chords and timing and fit playtest budgets', () => {
  const tapped = routeCheck([0, 1, 2, 6, 10, 16], 5, 2, false)
  assert.deepEqual(
    tapped.check?.steps.map((s) => s.keys),
    [
      ['ArrowRight'],
      ['ArrowRight'],
      ['ArrowLeft', 'ArrowDown'],
      ['ArrowLeft', 'ArrowDown'],
      ['ArrowRight', 'ArrowDown'],
    ],
  )
  assert.equal(tapped.check?.expect.kind, 'win')
  const held = routeCheck([0, 1, 2, 6, 10, 16], 5, 4, true)
  assert.deepEqual(
    held.check?.steps.map((s) => s.frames),
    [8, 8, 4],
  )
  assert.ok(routeCheck([0, 4], 5, 1, false).error)
  assert.ok(routeCheck([0, 1], 5, 31, false).error)
  assert.ok(
    routeCheck(
      Array.from({ length: 45 }, (_, i) => i),
      48,
      1,
      false,
    ).error,
  )
  assert.ok(
    routeCheck(
      Array.from({ length: 45 }, (_, i) => i),
      48,
      1,
      true,
    ).check,
  )
  assert.ok(
    routeCheck(
      Array.from({ length: 64 }, (_, i) => i),
      1,
      30,
      true,
    ).error,
  )
})
