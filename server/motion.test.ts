import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  motionAt,
  motionFrame,
  readMotion,
  ease,
  endTime,
  destination,
  span,
  type Motion,
} from '../src/engine/cartridge/motion.ts'
import { readSystems, reviseEditor, reviseSystem, systemSummary } from '../src/engine/cartridge/systems.ts'
import {
  insertPoint,
  motionPreset,
  movePoint,
  setPoint,
  locate,
  withMotion,
  pointTime,
} from '../src/workshop/motionPlan.ts'
import { systemDiff, withSystem } from '../src/workshop/systems.ts'
import { recoverDraft } from '../src/workshop/drafts.ts'
import { createConcept, gamePatch } from '../src/model.ts'
import { parseProject } from '../src/ai/backup.ts'
import { lights, game2d } from '../tests/fixtures/stage.ts'
import { harbor } from '../tests/fixtures/layout.ts'

const route = {
  mode: 'once',
  delay: 0.3,
  points: [
    { x: 120, y: -30, turn: 90, seconds: 0.2 },
    { x: 300, seconds: 0.1, curve: 'hold' },
  ],
}
const track = readMotion(route, true)!
const home = { id: 'coral', x: 180, y: 300, rotation: 15 }
test('motion reads finite offsets and rejects malformed, oversize and misplaced paths', () => {
  assert.deepEqual(track.points[0], { x: 120, y: -30, z: 0, turn: 90, seconds: 0.2, curve: 'linear' })
  assert.equal(readMotion({ mode: 'loop', points: [{ seconds: 1 }] }, true)?.delay, 0)
  for (const invalid of [
    { mode: 'warp' },
    { delay: 601 },
    { delay: -0.01 },
    { delay: 0.001 },
    { later: 1 },
    { points: [] },
    { points: Array(17).fill(route.points[0]) },
  ])
    assert.equal(readMotion({ ...route, ...invalid }, true), undefined)
  for (const invalid of [
    { z: 1 },
    { x: 3.14 },
    { x: 961 },
    { y: -541 },
    { y: NaN },
    { x: Infinity },
    { turn: 1800 },
    { seconds: 0.001 },
    { seconds: 0 },
    { seconds: 700 },
    { curve: 'bezier' },
    { offset: 1 },
    JSON.parse('{"__proto__":{}}'),
  ])
    assert.equal(readMotion({ ...route, points: [{ seconds: 1, ...invalid }] }, true), undefined)
  assert.ok(readMotion({ mode: 'bounce', points: [{ x: 1024, y: -1024, z: 8.55, seconds: 0.01 }] }, false))
  assert.equal(readMotion({ mode: 'bounce', points: [{ z: 8.555, seconds: 1 }] }, false), undefined)
  assert.equal(readSystems([{ ...lights, value: [{ ...lights.value[2], motion: {} }] }]), undefined)
  assert.equal(
    readSystems([
      {
        kind: 'fields',
        key: 't',
        title: 'T',
        fields: [{ key: 'turn', label: 'Turn', type: 'number', min: 0, max: 20, step: 1 }],
        value: { turn: track },
      },
    ]),
    undefined,
  )
})
test('sample delayed segments at boundaries, jumps, repeats and mirrored return trips', () => {
  const at = (t: number, mode: Motion['mode'] = 'once') => motionAt(home, { ...track, mode }, t)
  assert.equal(span(track), 0.3)
  assert.deepEqual(at(0), destination(home))
  assert.deepEqual(at(0.3), destination(home))
  assert.equal(at(0.4).x, 240)
  assert.ok(Math.abs(at(0.4).turn - 60) < 1e-10)
  assert.deepEqual(at(0.5), { x: 300, y: 270, z: 0, turn: 105 })
  assert.deepEqual(at(0.59), at(0.5))
  assert.deepEqual(at(0.6), { x: 480, y: 300, z: 0, turn: 15 })
  assert.deepEqual(at(3000), at(0.6))
  assert.deepEqual(at(0.6, 'loop'), destination(home))
  assert.deepEqual(at(0.6, 'bounce'), at(0.6))
  assert.deepEqual(at(0.7, 'bounce'), at(0.5))
  assert.deepEqual(at(0.9, 'bounce'), destination(home))
  assert.equal(endTime({ ...track, mode: 'bounce' }).toFixed(2), '0.90')
  assert.equal(ease('in', 0.5), 0.25)
  assert.equal(ease('out', 0.5), 0.75)
  assert.equal(ease('ease', 0.25), 0.15625)
  assert.equal(ease('linear', 0.25), 0.25)
  assert.equal(ease('hold', 0.9999), 0)
  assert.equal(ease('hold', 1), 1)
})
test('layout edits shift the route, clamp endpoints, preserve identity and never leak the track to play', () => {
  const row = { ...home, motion: track }
  assert.deepEqual(motionFrame(row, 0.5), { id: home.id, x: 300, y: 270, rotation: 105 })
  assert.deepEqual(motionFrame({ ...row, x: 940, y: 5 }, 0.5), { id: home.id, x: 960, y: 0, rotation: 105 })
  assert.deepEqual(motionFrame({ ...row, x: 940 }, 0.4).x, 950)
  assert.equal(motionFrame(home, 1), home)
  assert.equal(row.motion, track)
  const obj = { id: 'arch', x: 2, y: -1, z: 3, yaw: -45 }
  const path = readMotion({ mode: 'once', points: [{ x: -2, y: 1.5, z: -3, seconds: 1, turn: 540 }] }, false)!
  assert.deepEqual(motionFrame({ ...obj, motion: path }, 1), { id: 'arch', x: 0, y: 0.5, z: 0, yaw: 495 })
  assert.deepEqual(locate(obj, 565, 2.126, -528), { x: 510, y: 3.13, z: -515 })
  assert.deepEqual(locate(home, 12.6, -12, 60), { x: -167, y: -300, z: 0 })
})
test('motion editing tools keep independent steps and bound point counts for both layout kinds', () => {
  for (const obj of [home, { id: 'arch', x: 509, y: 511, z: 510, yaw: 0 }]) {
    const circuit = motionPreset(obj, 'square')
    assert.equal(pointTime(circuit, 3), 6)
    assert.deepEqual(motionAt(obj, circuit, 6), destination(obj))
    const lifted = motionPreset(obj, 'lift')
    assert.equal(lifted.points[0].y, 'z' in obj ? -2 : -120)
    const two = insertPoint(lifted, obj, 0, true)
    const earlier = movePoint(two, 1, 0)
    assert.deepEqual(earlier.points[0], two.points[1])
    assert.equal(earlier.points[0].y, 0)
    assert.equal(setPoint(earlier, 0, { seconds: 3 }).points[0].seconds, 3)
    assert.equal(earlier.points[0].seconds, 1.5)
    let many = motionPreset(obj, 'slide')
    for (let i = 0; i < 20; i++) many = insertPoint(many, obj, 0, false)
    assert.equal(many.points.length, 16)
    assert.equal(motionPreset(obj, 'spin').points[0].turn, 360)
  }
})
test('legacy connected tools preserve motion by ID, reviews flag path edits, history round-trips both layouts', () => {
  for (const game of [game2d, harbor]) {
    const base = game.systems![0]
    if (base.kind !== 'stage' && base.kind !== 'scene') throw Error()
    const item = base.value[0]
    const animated = reviseSystem(base, withMotion(base.value, item, track))
    if (animated.kind !== 'stage' && animated.kind !== 'scene') throw Error()
    assert.match(systemSummary(animated), /1 animated/)
    assert.match(systemDiff(base, animated).join(' '), /Motion · Still → Once/)
    const rows = base.value
      .slice()
      .reverse()
      .map((r) => ({ ...r, color: '#acf113' }))
    const tool = reviseEditor({ gameId: game.id, system: animated }, { key: base.key, value: rows }).system
    if (tool.kind !== 'stage' && tool.kind !== 'scene') throw Error()
    assert.deepEqual(tool.value.at(-1)?.motion, track)
    assert.equal(tool.value[0].motion, undefined)
    assert.throws(() =>
      reviseEditor(
        { gameId: game.id, system: animated },
        { key: base.key, value: [{ ...item, motion: { mode: 'bad' } }] },
      ),
    )
    const next = withSystem(game, base, animated)
    const project = createConcept('Motion test', 'Catch the light')
    const copy = parseProject(JSON.stringify({ ...project, ...gamePatch(project, next) }))
    assert.deepEqual(copy.cartridges?.[0].systems, [animated])
    const changed = reviseSystem(base, withMotion(base.value, item, setPoint(track, 0, { turn: 180 })))
    assert.match(systemDiff(animated, changed).join(' '), /Updated path/)
    const conflict = recoverDraft(changed, { base: animated, value: withMotion(animated.value, item) }).review
    assert.match(conflict!.conflicts.join(' '), /Motion/)
    assert.doesNotMatch(conflict!.conflicts.join(' '), /\[object Object\]/)
    const combined = recoverDraft(reviseSystem(base, rows), { base, value: animated.value }).review?.combined
    assert.deepEqual(combined, tool)
  }
})
