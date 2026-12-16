import assert from 'node:assert/strict'
import { test } from 'node:test'
import { lightFixes } from '../src/workshop/lightFix.ts'
import { createProject } from '../src/model.ts'
import {
  activeLevel,
  boardFromCells,
  generatedLevel,
  coursePlaces,
  lightCells,
  shuffledBoard,
  platformPosts,
  readLevel,
  solveLights,
  switchLights,
  type Course,
} from '../src/engine/levels.ts'
import { levelId, applyLevel, levelPreview, levelDescription, changePoint } from '../src/workshop/levelDesign.ts'
import { parseProject } from '../src/ai/backup.ts'
import { shortcuts } from '../src/workshop/sidebar.ts'
import { levelNames } from '../src/engine/levels.ts'
import { findResults, projectIndex } from '../src/workspaces/search.ts'
import { follow, preserveReadings } from '../src/book/watch.ts'
import { gameFields } from '../src/book/model.ts'
import { sourceContext } from '../src/custom/context.ts'

test('the light solver gives a shortest sequence on every two and three row board', () => {
  for (const size of [2, 3]) {
    const count = size * size
    const distances = new Map<number, number>()
    const masks = Array.from(
      { length: count },
      (_, j) =>
        (1 << j) ^
        (j % size > 0 ? 1 << (j - 1) : 0) ^
        (j % size < size - 1 ? 1 << (j + 1) : 0) ^
        (j >= size ? 1 << (j - size) : 0) ^
        (j < size * (size - 1) ? 1 << (j + size) : 0),
    )
    for (let set = 0; set < 1 << count; set++) {
      let result = 0,
        n = 0
      for (let i = 0; i < count; i++)
        if (set & (1 << i)) {
          result ^= masks[i]
          n++
        }
      distances.set(result, Math.min(n, distances.get(result) ?? Infinity))
    }
    for (let i = 0; i < 1 << count; i++) {
      const rows = boardFromCells(
        masks.map((_, b) => !!(i & (1 << b))),
        size,
      ).rows
      const presses = solveLights(rows)
      assert.equal(presses?.length, distances.get(i))
      assert.equal(
        presses?.reduce((answer, j) => answer ^ masks[j], i),
        0,
      )
    }
  }
})

test('solvable generated boards repeat at every available size and support replay on the engine', () => {
  for (let n = 2; n <= 5; n++)
    for (const seed of [0, 1, 42, -2147483648, 2147483647]) {
      const level = shuffledBoard(n, seed)
      assert.deepEqual(level, generatedLevel({ kind: 'puzzle', goal: n * n, seed }))
      assert.deepEqual(readLevel(level), level)
      const solution = solveLights(level.rows)!
      assert.ok(solution.length > 0)
      const cells = lightCells(level.rows)
      for (const pos of solution) switchLights(cells, n, pos % n, Math.floor(pos / n))
      assert.ok(!cells.includes(true))
    }
})
test('unsolvable and empty boards can be drafted but never become playable backups', () => {
  const p = createProject('Challenge', 'Paint lights', 'puzzle')
  for (const rows of [
    ['1000', '0000', '0000', '0000'],
    ['00', '00'],
  ]) {
    const level = { kind: 'puzzle' as const, rows }
    assert.deepEqual(readLevel(level, true), level)
    assert.equal(readLevel(level), undefined)
    assert.throws(() => applyLevel(p, level, false))
    assert.throws(() => parseProject(JSON.stringify({ ...p, game: { ...p.game, level } })), /level/)
  }
})
test('level imports enforce shapes, finite coordinates, platform sizes and count limits', () => {
  for (const level of [
    null,
    { kind: 'bad' },
    { kind: 'platformer', points: [{ width: 20, y: 400 }] },
    { kind: 'flight3d', points: [{ y: 0 }] },
    { kind: 'flight3d', points: [{ x: 0, y: 30 }] },
    { kind: 'flight3d', points: [{ x: -91, y: 2 }] },
    { kind: 'flight3d', points: [{ x: NaN, y: 2 }] },
    { kind: 'flight2d', points: [{ y: 80, action: 'bad' }] },
    { kind: 'flight2d', points: Array(31).fill({ y: 100 }) },
    { kind: 'platformer', points: [] },
    { kind: 'flight2d', points: [{ y: 39 }] },
    { kind: 'puzzle', rows: ['1'] },
    { kind: 'puzzle', rows: ['10', '20'] },
    { kind: 'puzzle', rows: ['10', '000'] },
    { kind: 'puzzle', rows: ['11', '10'], code: 'bad' },
  ])
    assert.equal(readLevel(level, true), undefined)
})
test('legacy placement and authored course coordinates match target and landing locations', () => {
  const old = generatedLevel({ kind: 'flight2d', goal: 5, seed: 42 })
  assert.ok(old.kind === 'flight2d')
  assert.deepEqual(coursePlaces(old)[0], { x: 418, y: 270, z: 0 })
  assert.deepEqual(
    platformPosts(42, 5)
      .slice(0, 3)
      .map((p) => p.y),
    [413, 411, 371],
  )
  const level: Course = { kind: 'platformer', points: [{ width: 170, y: 394 }] }
  assert.deepEqual(coursePlaces(level), [{ x: 193, y: 348, z: 0 }])
  assert.deepEqual(platformPosts(42, 1, level)[1], { x: 193, y: 394, w: 170, kind: 1 })
  const flight: Course = {
    kind: 'flight3d',
    points: [
      { x: 1, y: 2 },
      { x: 0, y: 12 },
    ],
  }
  const edit = changePoint(flight, 1, { x: -12 })
  assert.deepEqual(coursePlaces(edit), [
    { x: 1, y: 2, z: -22 },
    { x: -12, y: 12, z: -61 },
  ])
  assert.equal(flight.points[1].x, 0)
})
test('the sidebar, search, history data, app context and backup use the same template level', () => {
  for (const kind of ['puzzle', 'flight3d', 'flight2d', 'platformer'] as const) {
    const p = createProject('Atelier', 'A template project', kind)
    const level = generatedLevel({ ...p.game, goal: 4 })
    const id = levelId(kind)
    const saved = { ...p, ...applyLevel(p, level, false), toolLayout: { pinned: [id], hidden: [] } }
    const reopened = parseProject(JSON.stringify(saved))
    assert.deepEqual(reopened.game.level, level)
    assert.ok(shortcuts(reopened).some((s) => s.id === id))
    assert.ok(findResults(projectIndex(reopened), levelNames[kind]).some((s) => s.tool === id))
    assert.ok(gameFields(reopened).some((f) => /custom|minimum/.test(f.value)))
    assert.equal(reopened.game.goal, 4)
    assert.equal(activeLevel({ ...reopened.game, goal: 9 }), undefined)
    assert.deepEqual(activeLevel({ ...reopened.game, seed: 120 }), level)
    assert.deepEqual(JSON.parse(sourceContext(reopened, '', [])).currentGame.level, level)
    assert.equal(JSON.parse(sourceContext(reopened, '', ['samples'])).currentGame.level, undefined)
    assert.equal(levelPreview(reopened, null).level, undefined)
    assert.ok(levelDescription(level))
  }
})
test('only an explicit review releases this template’s storyboard waypoints and preserves every capture', () => {
  const p = createProject('Routes', 'Two flights', 'flight2d')
  const state = {
    x: 110,
    y: 202,
    z: 0,
    yaw: 0,
    paused: true,
    score: 0,
    goal: 5,
    hint: 'Go',
    target: 'Sky',
    won: false,
  }
  const beat = {
    id: 'a',
    title: 'Arch',
    notes: 'Keep',
    state,
    kind: p.game.kind,
    seed: p.game.seed,
    waypoint: true,
    image: '/art/sky.webp',
  }
  p.beats = [beat, { ...beat, id: 'b', seed: 4999 }]
  p.game.waypoints = [{ x: 110, y: 202, z: 0, label: 'Arch' }]
  const draft = generatedLevel(p.game)
  assert.throws(() => applyLevel(p, draft, false), /waypoints/)
  const applied = applyLevel(p, draft, true)
  assert.deepEqual(applied.beats, [{ ...beat, waypoint: false }, p.beats[1]])
  assert.equal(applied.game?.waypoints, undefined)
  assert.equal(p.beats[0].waypoint, true)
  assert.equal(p.game.waypoints.length, 1)
})

test('an approved rule notices moved rings even with unchanged course length', () => {
  const p = createProject('Flight school', 'Keep the climb gentle.', 'flight3d')
  const flight = generatedLevel(p.game)
  if (flight.kind !== 'flight3d') throw Error()
  p.game.level = flight
  const note = { ...p.sections[0], factKeys: [levelNames.flight3d], status: 'Approved' as const }
  const approved = { ...p, sections: [note] }
  const readings = preserveReadings(p, approved, gameFields)
  const after = { ...approved, readings, game: { ...p.game, level: changePoint(flight, 0, { y: 5 }) } }
  assert.deepEqual(gameFields(after), gameFields(approved))
  assert.deepEqual(follow(after, gameFields(after))(note).changed, ['Flight path · Content changed'])
})

test('one or two changes cover every impossible board, even when one fix switches off every light', () => {
  for (const n of [2, 3, 4, 5]) {
    // Reduce independent player moves over GF(2). Two boards with the
    // same remainder are reachable from one another by legal moves.
    const size = n * n
    const bits = Array.from({ length: size }, (_, i) => 1 << i)
    const basis = new Map<number, number>()
    function reduce(mask: number) {
      for (let i = size - 1; i >= 0; i--) if (mask & bits[i]) mask ^= basis.get(i) ?? 0
      return mask
    }
    for (let i = 0; i < size; i++) {
      const cells = Array<boolean>(size).fill(false)
      switchLights(cells, n, i % n, Math.floor(i / n))
      const row = reduce(cells.reduce((v, on, i) => (on ? v | bits[i] : v), 0))
      if (row) basis.set(31 - Math.clz32(row), row)
    }
    // A single correction could leave all lights off. Two distinct
    // corrections for each remainder guarantee a playable alternative.
    const groups = new Map<number, number[]>()
    for (const a of bits)
      for (const b of [0, ...bits]) {
        if (b >= a) break
        const remainder = reduce(a | b)
        if (!remainder) continue
        groups.set(remainder, [...(groups.get(remainder) ?? []), a | b])
      }
    assert.equal(groups.size, 2 ** (size - basis.size) - 1)
    const pattern = (mask: number) =>
      boardFromCells(
        bits.map((bit) => !!(bit & mask)),
        n,
      )
    for (const [remainder, group] of groups) {
      assert.ok(group.length >= 2)
      for (const mask of new Set([remainder, group[0], group.at(-1)!])) {
        const before = pattern(mask)
        assert.equal(solveLights(before.rows), undefined)
        const choices = lightFixes(before)
        const all = group.filter((edit) => edit !== mask)
        const singles = all.filter((edit) => (edit & (edit - 1)) === 0)
        const nearest = singles.length ? singles : all
        assert.deepEqual(choices.map((f) => f.changed.reduce((m, i) => m | bits[i], 0)).sort(), nearest.sort())
        for (const fix of choices) {
          const changed = fix.changed.reduce((m, i) => m | bits[i], 0)
          assert.deepEqual(fix.board, pattern(mask ^ changed))
          assert.ok(fix.moves > 0)
          assert.equal(fix.moves, solveLights(fix.board.rows)?.length)
        }
        assert.deepEqual(before, pattern(mask))
      }
    }
    assert.deepEqual(lightFixes(shuffledBoard(n, 1)), [])
    assert.deepEqual(lightFixes(pattern(0)), [])
  }
})
