import test from 'node:test'
import assert from 'node:assert/strict'
import {
  validCheckpoint,
  saveRules,
  writeSave,
  readSave,
  checkResumed,
} from '../src/engine/cartridge/playerSave.ts'
import { buildFlow } from '../src/engine/cartridge/missionFlow.ts'
import { behaviorRunner } from '../src/engine/cartridge/behavior.ts'
import { bakery } from '../tests/fixtures/behavior.ts'
import { harbor } from '../tests/fixtures/harbor.ts'
import { walkStory } from '../src/canvas/paths.ts'
import { buildStory } from '../src/canvas/game.ts'
import { isCanvasGame } from '../src/canvas/connection.ts'
import { previousStory } from '../src/canvas/source.ts'

const game = { ...bakery, controls: [{ key: 'tip', label: 'Tip', min: 0, max: 10, step: 1, value: 3 }] }
const code = saveRules(game)
const controls = { tip: 3 }
const status = { hint: 'Counter', won: false, score: 4, goal: 8 }
const data = { order: 1, items: ['Bread', 'Tea'], ready: true }
const timer = behaviorRunner(game.systems)!
timer.input(0, true)
timer.input(2)
timer.listen({ shop: 'Ring bell' })
const flow = buildFlow([
  { requires: [], match: 'All' },
  { requires: [1], match: 'All' },
])!
const raw = writeSave(game, code, controls, status, 2, data, [1], timer.save())
const change = (patch: object) => JSON.stringify({ ...JSON.parse(raw), ...patch })
const read = (raw: string) => readSave(raw, game, code, controls, flow)

test('checkpoints are bounded plain game data', () => {
  assert.ok(validCheckpoint(data))
  for (const bad of [
    true,
    'hello',
    [1],
    null,
    { value: Infinity },
    { q: '✦'.repeat(513) },
    { a: Array(257).fill(1) },
    JSON.parse('{"part":{"__proto__":{}}}'),
    { constructor: 'x' },
    { a: { a: { a: { a: { a: { a: { a: true } } } } } } },
    { rows: Array(100).fill('x'.repeat(100)) },
  ]) {
    assert.equal(validCheckpoint(bad), false)
  }
  assert.throws(() => read(' '.repeat(25 * 1024)), /24 KB/)
  assert.throws(() => read('{broken'), /MunkyLabs/)
  assert.ok(!raw.includes(game.code))
})
test('validated mission order, behavior time, pending event, and control settings resume together', () => {
  const { point, mission, behaviors, states } = read(raw)
  assert.deepEqual(point.checkpoint, data)
  assert.deepEqual(mission?.ready, [2])
  assert.equal(states?.shop.elapsed, 2)
  assert.equal(states?.shop.id, 'baking')
  assert.equal(behaviors?.input(0.01).shop.id, 'open')
  assert.equal(behaviors?.input(0.01).shop.entered, false)
  assert.equal(behaviors?.input(12).shop.id, 'sale')
  const before = timer.save()
  assert.throws(() => timer.restore([{ ...before[0], id: 'wrong' }]))
  assert.deepEqual(timer.save(), before)
  assert.throws(() => readSave(raw, game, code, { tip: 8 }, flow), /Set Tip to 3/)
})
test('save compatibility tracks game logic, with no allowance for malformed host progress', () => {
  assert.equal(saveRules({ ...game, title: 'Autumn' }), code)
  assert.notEqual(saveRules({ ...game, code: 'function frame(){return {}}' }), code)
  assert.notEqual(saveRules({ ...game, systems: [] }), code)
  for (const patch of [
    { game: 'not-this-one' },
    { version: 2 },
    { seconds: -1 },
    { controls: { tip: '3' } },
    { rules: 'old' },
    { behaviors: [] },
    { done: [2] },
    { done: [1, 1] },
    { done: [1, 2, 3] },
    { checkpoint: [] },
    { score: null },
    { time: 'today' },
  ]) {
    assert.throws(() => read(change(patch)))
  }
  for (const patch of [
    { key: 'other' },
    { elapsed: -1 },
    { signal: 'unknown' },
    { id: 'missing' },
    { previous: 'wrong' },
  ]) {
    assert.throws(() => read(change({ behaviors: [{ ...timer.save()[0], ...patch }] })))
  }
})
test('a resumed frame must reproduce the checkpoint and progress before replacing the live session', () => {
  const { point } = read(raw)
  checkResumed(point, status, { items: data.items, order: 1, ready: true })
  for (const patch of [{ score: 0 }, { goal: 0 }, { won: true }]) {
    assert.throws(() => checkResumed(point, { ...status, ...patch }, data))
  }
  assert.throws(() => checkResumed(point, status, { ...data, order: 2 }))
  assert.throws(() => checkResumed(point, status, undefined))
})
test('both new and legacy canvas sources remain editable after progress support', () => {
  const p = harbor()
  const { game } = buildStory(p, walkStory(p), new Map())
  assert.ok(isCanvasGame(game))
  assert.ok(isCanvasGame({ ...game, code: previousStory }))
  assert.equal(isCanvasGame({ ...game, code: 'function frame(){}' }), false)
})
