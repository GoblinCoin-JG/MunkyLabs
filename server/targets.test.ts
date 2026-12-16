import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, gamePatch } from '../src/model.ts'
import { readTargets, targetAt } from '../src/engine/cartridge/targets.ts'
import { screenLink, resolveScreen, describePin } from '../src/director/links.ts'
import { worldIndex } from '../src/book/world.ts'
import { parseProject } from '../src/ai/backup.ts'
import { objectiveFor } from '../src/director/mission.ts'
import { farm, crops, weather, route, puzzle } from '../tests/fixtures/systems.ts'

const area = { id: 'Mint box', x: 20, y: 25, w: 80, h: 55, system: 'crops', row: 0 }
const back = { id: 'Market', x: 0, y: 0, w: 900, h: 430 }
test('2D director resolves the topmost hit and rejects invalid metadata', () => {
  const targets = readTargets([back, area])
  assert.equal(targetAt(targets, 20, 25)?.id, area.id)
  assert.equal(targetAt(targets, 100, 25)?.id, back.id)
  assert.equal(targetAt(targets, 910, 37), undefined)
  assert.deepEqual(readTargets(undefined), [])
  for (const value of [
    { x: NaN },
    { w: 0 },
    { h: -48 },
    { row: 64 },
    { column: 48 },
    { field: 'name' },
    { system: '' },
    { id: ' ' },
    { column: 3.1 },
  ])
    assert.throws(() => readTargets([{ ...area, ...value }]))
  assert.throws(() => readTargets([area, area]))
  assert.throws(() => readTargets(Array(161).fill(back)))
  assert.equal(screenLink(farm, { ...area, row: 8 }), undefined)
  assert.equal(screenLink(farm, { ...area, system: 'unknown' }), undefined)
  assert.equal(screenLink(farm, { ...area, system: 'rules' }), undefined)
  assert.equal(screenLink(puzzle, { ...area, system: 'board', column: 17 }), undefined)
})
test('a 2D selection follows a named row rather than its position after a sort', () => {
  if (crops.kind !== 'table') throw Error()
  const link = screenLink(farm, area)!
  const idea = createConcept('Market', 'Example')
  const subject = { object: area.id, game: farm.id, screen: { x: 33, y: 42, entry: link.entry } }
  const beat = {
    id: 'harvest',
    title: 'Harvest',
    notes: describePin({ x: 33, y: 42, area, link }),
    image: '',
    subject,
  }
  const game = { ...farm, systems: [{ ...crops, value: [...crops.value].reverse() }, weather, route] }
  const project = { ...idea, ...gamePatch(idea, game), beats: [beat] }
  const world = worldIndex(project)
  assert.equal(resolveScreen(game, subject, world)?.jump, 'row/2')
  assert.ok(world.edges.some((e) => e.label === 'Captured' && e.to === link.entry))
  assert.equal(objectiveFor(beat).target, 'Mint box')
  assert.match(beat.notes, /Crop catalog/)
  assert.deepEqual(parseProject(JSON.stringify(project)).beats[0].subject, subject)
  const other = { ...game, id: 'other' }
  assert.equal(resolveScreen(other, subject, world), undefined)
  const removed = { ...game, systems: [weather] }
  assert.equal(resolveScreen(removed, subject, world), undefined)
  const ambiguous = { ...game, systems: [{ ...crops, value: [crops.value[0], crops.value[0]] }] }
  assert.equal(screenLink(ambiguous, area)?.entry, JSON.stringify(['system', 'farm', 'crops']))
})
