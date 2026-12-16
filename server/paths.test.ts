import type { Row } from '../src/engine/cartridge/systems.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  advanceMission,
  missionProgress,
  buildFlow,
  flowFromRows,
  hasPaths,
} from '../src/engine/cartridge/missionFlow.ts'
import { missionData, mergeMission, readMission, plannedFlow } from '../src/director/mission.ts'
import type { Beat, Unlock } from '../src/director/types.ts'
import { readCartridgeRequest } from '../src/ai/cartridge.ts'
import { parseProject } from '../src/ai/backup.ts'
import { createConcept } from '../src/model.ts'
import { farm } from '../tests/fixtures/systems.ts'

const step = (id: string, unlock?: Unlock): Beat => ({
  id,
  title: id,
  notes: '',
  image: '',
  objective: { goal: id, trigger: 'Visit ' + id, target: '', outcome: 'Collected', ...(unlock ? { unlock } : {}) },
})
const first = step('map')
const bird = step('bird')
const boat = step('boat', { mode: 'all', after: ['map'] })
const finish = step('dock', { mode: 'any', after: ['bird', 'boat'] })
const beats = [first, bird, boat, finish]
test('branching steps unlock together, require any or all and reject skipped triggers', () => {
  const flow = plannedFlow(beats).flow!
  assert.deepEqual(flow.levels, [[1], [2, 3], [4]])
  const initial = missionProgress(flow)
  assert.deepEqual(initial.ready, [1])
  assert.equal(advanceMission(flow, initial, 4), initial)
  const fork = advanceMission(flow, initial, 1)
  assert.deepEqual(fork.ready, [2, 3])
  assert.equal(advanceMission(flow, fork, 1), fork)
  assert.equal(advanceMission(flow, fork, '2'), fork)
  for (const route of [2, 3]) {
    const next = advanceMission(flow, fork, route)
    assert.ok(next.ready.includes(4))
    assert.deepEqual(advanceMission(flow, next, 4), { ready: [], finished: true, ends: [4], done: [1, route, 4] })
  }
  const both = plannedFlow([...beats.slice(0, 3), step('dock', { mode: 'all', after: ['bird', 'boat'] })]).flow!
  const partial = advanceMission(both, fork, 2)
  assert.deepEqual(partial.ready, [3])
  assert.deepEqual(advanceMission(both, partial, 3).ready, [4])
  assert.deepEqual(missionProgress(flow), initial)
  const independent = plannedFlow([first, step('camp', { mode: 'start', after: [] })]).flow!
  assert.equal(advanceMission(independent, missionProgress(independent), 2).finished, false)
  assert.equal(missionProgress(independent, [1, 2]).finished, true)
})
test('missing prerequisites, cycles and invalid rules never form a playable mission', () => {
  const loop = [step('map', { mode: 'any', after: ['bird'] }), bird]
  assert.match(plannedFlow(loop).error!, /Circular/)
  assert.match(plannedFlow([first, bird, finish]).error!, /missing step/)
  assert.equal(missionData(loop), undefined)
  assert.equal(buildFlow([{ requires: [1], match: 'All' }]), undefined)
  const table = missionData(beats)!
  if (table.kind !== 'table') throw Error()
  for (const requires of ['1,1', '3', '0', '5', '-1', '1, 2', '2.0', 'A', '1,4']) {
    const changed: Row[] = table.value.map((r, i) => (i === 2 ? { ...r, requires } : r))
    assert.equal(flowFromRows(changed), undefined)
    assert.equal(readMission({ ...table, value: changed }), undefined)
  }
})
test('storyboard IDs survive reload and reordering, and a linear table can upgrade in a source preview', () => {
  const copy = parseProject(JSON.stringify({ ...createConcept('A map', 'Find a path'), beats }))
  assert.deepEqual(copy.beats, beats)
  const linear = missionData([first, bird])!
  assert.ok(!hasPaths(linear))
  const previous = mergeMission(farm, linear)
  const mission = missionData(beats)!
  assert.deepEqual(readMission(mission), mission)
  assert.ok(hasPaths(mission))
  assert.deepEqual(
    readCartridgeRequest({ kind: 'game', message: 'Follow either route', previous, mission, context: '' })
      ?.mission,
    mission,
  )
  const next = mergeMission(previous, mission)
  assert.equal(next.systems!.length, previous.systems!.length)
  assert.deepEqual(next.systems!.at(-1), mission)
  const moved = missionData([first, boat, finish, step('bird', { mode: 'all', after: ['map'] })])!
  if (moved.kind !== 'table') throw Error()
  assert.equal(moved.value[2].requires, '2,4')
  assert.equal(moved.value[2].match, 'Any')
  assert.ok(hasPaths(missionData([first, bird], mission)))
})
