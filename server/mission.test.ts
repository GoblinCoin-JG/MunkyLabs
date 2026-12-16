import assert from 'node:assert/strict'
import test from 'node:test'
import { readCartridgeRequest } from '../src/ai/cartridge.ts'
import {
  missionData,
  mergeMission,
  objectiveFor,
  readMission,
  missionKey,
  missionLimit,
} from '../src/director/mission.ts'
import type { Beat } from '../src/director/types.ts'
import { harbor } from '../tests/fixtures/layout.ts'

const bare: Beat = {
  id: 'beacon',
  title: 'Light the beacon',
  image: '',
  notes: '',
  subject: { object: 'beacon', layout: 'coast', game: harbor.id },
}
const first = { ...bare, objective: objectiveFor(bare) }
const second = {
  ...first,
  id: 'other',
  objective: { goal: 'Look for boats', trigger: 'Wait for sunrise', outcome: 'Safe!', target: '' },
}
const mission = missionData([first, second])!
const request = { kind: 'game', message: 'Play this plan', context: '', mission }

test('only selected beats appear in story order and the scene link supplies a default target', () => {
  assert.equal(mission.kind, 'table')
  if (mission.kind !== 'table') return
  assert.equal(mission.value[0].target, 'beacon')
  assert.equal(mission.value[0].trigger, 'Reach beacon')
  assert.deepEqual(missionData([bare, first, second]), mission)
  assert.deepEqual(readCartridgeRequest(request)?.mission, mission)
  assert.deepEqual(readMission(mission), mission)
  assert.equal(readCartridgeRequest({ ...request, kind: 'tool' }), undefined)
})
test('rejects empty goals, excess steps, duplicate IDs and schema or key conflicts', () => {
  assert.equal(readMission(missionData([first, first])), undefined)
  assert.equal(
    readMission(missionData([{ ...first, objective: { ...first.objective, trigger: ' ' } }])),
    undefined,
  )
  assert.equal(readMission(missionData([{ ...first, objective: { ...first.objective, goal: '' } }])), undefined)
  assert.equal(
    missionData(Array.from({ length: missionLimit + 1 }, (_, i) => ({ ...first, id: String(i) }))),
    undefined,
  )
  assert.equal(readMission({ ...mission, key: 'wrong' }), undefined)
  assert.equal(readMission({ ...mission, kind: 'fields' }), undefined)
  const previous = { ...harbor, systems: [{ ...harbor.systems![0], key: missionKey }] }
  assert.equal(readCartridgeRequest({ ...request, previous }), undefined)
  assert.throws(() => mergeMission(previous, mission), /key/)
})
test('mission changes replace the linked table in place and do not touch unrelated systems or source', () => {
  const firstPass = mergeMission(harbor, mission)
  const reordered = missionData([second, first])!
  const next = mergeMission(firstPass, reordered)
  assert.deepEqual(next.systems, [harbor.systems![0], reordered])
  assert.equal(next.code, harbor.code)
  assert.equal(harbor.systems!.length, 1)
  assert.deepEqual(firstPass.systems[1], mission)
  assert.throws(
    () =>
      mergeMission(
        { ...harbor, systems: Array.from({ length: 6 }, (_, i) => ({ ...harbor.systems![0], key: 'scene' + i })) },
        mission,
      ),
    /room/,
  )
})
