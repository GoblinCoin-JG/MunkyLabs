import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adaptTool, controlsOnly, initialTool, snapshot } from './tools.ts'

test('tools adapt to a new game type without overwriting unrelated data', () => {
  const tool = {
    id: 'flight',
    title: 'Time trial',
    keys: ['speed', 'timeOfDay', 'seed', 'timeOfDay', 'boost', 'kind'],
    presets: [
      { label: 'Dusk', settings: { speed: 2, seed: 17, timeOfDay: 'sunset', title: 'Renamed', kind: 'flight2d' } },
      { label: 'Full throttle', settings: { speed: 3, boost: 3 } },
    ],
  }
  const imported = adaptTool(tool, 'puzzle')
  assert.deepEqual(imported?.keys, ['timeOfDay', 'seed'])
  assert.deepEqual(imported?.presets, [{ label: 'Dusk', settings: { timeOfDay: 'sunset', seed: 17 } }])
  assert.equal(tool.presets.length, 2)
  assert.equal(adaptTool({ ...tool, keys: ['boost'] }, 'platformer'), undefined)
})

test('generated controls only accept valid settings in supported ranges', () => {
  const patch = controlsOnly(['goal', 'speed', 'gravity', 'seed', 'accent', 'sky', 'timeOfDay'], {
    goal: 2.6,
    speed: -1,
    gravity: 90,
    seed: Infinity,
    accent: '#0d85eb',
    sky: 'inherit',
    timeOfDay: 'fog',
    kind: 'flight3d',
  })
  assert.deepEqual(patch, { goal: 3, speed: 0.3, gravity: 3, accent: '#0d85eb' })
})

test('preset snapshots include defaults so a tool can move between projects', () => {
  const starter = initialTool('flight3d')
  const settings = snapshot(starter.keys, {
    kind: 'flight3d',
    title: 'Windward',
    speed: 1,
    gravity: 0.95,
    seed: 123,
    goal: 5,
    sky: '#bbeeff',
    accent: '#c83507',
  })
  assert.deepEqual(settings, { speed: 1, turning: 1, boost: 1, gravity: 0.95, timeOfDay: 'day', density: 1 })
})
