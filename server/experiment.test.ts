import test from 'node:test'
import { storeExperiment, resolveExperiment, removeExperiment } from '../src/custom/savedExperiments.ts'
import { shortcuts } from '../src/workshop/sidebar.ts'
import assert from 'node:assert/strict'
import {
  currentValue,
  defaultRange,
  experimentCSV,
  experimentValues,
  initialOptions,
  measurements,
  outcome,
  positionCount,
  positionName,
  reading,
  runExperiment,
  valueLabel,
  variableName,
  variables,
  variant,
  type Experiment,
} from '../src/custom/experiment.ts'
import type { StoredCheck } from '../src/checks/model.ts'
import type { Run } from '../src/checks/run.ts'
import { farm, puzzle } from '../tests/fixtures/systems.ts'
import { game2d } from '../tests/fixtures/stage.ts'
import { harbor } from '../tests/fixtures/layout.ts'
import { currentGame, createConcept, gamePatch } from '../src/model.ts'
import { parseProject } from '../src/ai/backup.ts'
import type { Build } from '../src/workshop/systems.ts'
const by = (g: Build, id: string) => variables(g).find((v) => v.id === id)!
const variable = by(farm, 'data/crops/price')
const checks: StoredCheck[] = [
  {
    id: 'ten',
    gameId: farm.id,
    name: 'Pay ten',
    expect: { kind: 'score', minimum: 10 },
    steps: [{ keys: ['Space'], frames: 1 }],
  },
  {
    id: 'eight',
    gameId: farm.id,
    name: 'Pay eight',
    expect: { kind: 'score', minimum: 8 },
    steps: [{ keys: ['Space'], frames: 1 }],
  },
]
const range = { start: '2', end: '14', count: 5 }
function saved(g: Build) {
  const p = createConcept('Study', 'Balance the game.')
  const after = currentGame(parseProject(JSON.stringify({ ...p, ...gamePatch(p, g) })))
  assert.ok(after)
  return after
}
test('experiments vary one verified scalar, row, waypoint or tile without changing source, references or other values', () => {
  assert.deepEqual(experimentValues(variable, 0, range, []), [2, 4, 5, 8, 11, 14])
  assert.equal(variableName(variable, 0), 'Crop catalog / Row 1 · Mint / Sale price')
  const mint = variant(variable, 0, 14)
  assert.equal(currentValue(by(mint, variable.id), 0), 14)
  assert.equal(mint.code, farm.code)
  assert.deepEqual(mint.systems!.slice(1), farm.systems!.slice(1))
  assert.equal(currentValue(variable, 0), 4)
  assert.equal(variant(variable, 0, 4), farm)
  assert.equal(positionCount(variable), 3)
  assert.throws(() => variant(variable, 4, 5))
  assert.throws(() => variant(variable, 0, 1.5))
  const active = by(farm, 'data/rules/double')
  assert.deepEqual(experimentValues(active, 0, range, []), [false, true])
  assert.equal(currentValue(by(variant(active, 0, true), active.id), 0), true)
  const choice = by(farm, 'data/rules/mode')
  assert.deepEqual(initialOptions(choice, 0), ['Market day', 'New moon'])
  assert.deepEqual(experimentValues(choice, 0, range, ['New moon']), ['Harvest fair', 'New moon'])
  assert.throws(() => variant(choice, 0, 'New event'))
  assert.throws(() => experimentValues(choice, 0, range, []))
  const road = by(farm, 'data/road/x')
  assert.equal(positionName(road, 1), 'Point 2 · River')
  assert.equal(currentValue(by(variant(road, 1, 77), road.id), 1), 77)
  const board = by(puzzle, 'data/board/tile')
  assert.equal(positionCount(board), 70)
  assert.equal(positionName(board, 13), 'Column 4 · Row 2')
  assert.equal(currentValue(board, 13), '.')
  assert.equal(valueLabel(board, 'P'), 'Petal')
  assert.equal(currentValue(by(saved(variant(board, 13, 'P')), board.id), 13), 'P')
  assert.ok(!variables(farm).some((v) => v.field.type === 'text' || v.field.type === 'color'))
})
test('stage and world variables keep object identities, models, art and playback constraints', () => {
  for (const game of [game2d, harbor]) {
    const v = variables(game).find((v) => v.field.key === 'x')!
    assert.ok(!variables(game).some((v) => ['shape', 'id', 'clip'].includes(v.field.key)))
    assert.match(positionName(v, 0), /Object 1/)
    const result = saved(variant(v, 0, 1))
    assert.equal(currentValue(by(result, v.id), 0), 1)
    assert.deepEqual(result.models, game.models)
    assert.deepEqual(result.assets, game.assets)
  }
})
test('small numeric ranges snap and deduplicate. The baseline survives even for custom controls between steps', () => {
  const game = { ...farm, controls: [{ key: 'wind', label: 'Wind', min: 1, max: 12, step: 3, value: 5 }] }
  const v = by(game, 'control/wind')
  assert.equal(variant(v, 0, 5), game)
  assert.deepEqual(experimentValues(v, 0, { start: '1', end: '12', count: 8 }, []), [1, 4, 5, 7, 10, 12])
  assert.throws(() => variant(v, 0, 6))
  assert.throws(() => experimentValues(v, 0, { ...range, start: '' }, []))
  for (const value of [1, 2, 30]) {
    const b = by(variant(variable, 0, value), variable.id)
    assert.ok(experimentValues(b, 0, defaultRange(b, 0), []).includes(value))
  }
})
const fake = (n: number, pass = false): Run => ({
  pass,
  complete: true,
  frames: [
    {
      image: 'unused',
      state: { score: n, goal: 10, won: false, hint: '  =Test, "note"', measurements: { Net: n - 7 } },
    },
  ],
})
test('saved value runs first. Invalid builds and errors stay separate from scores in partial and completed results', async () => {
  const samples: Experiment[] = []
  const order: number[] = []
  const finished = await runExperiment(
    { variable, checks, values: [1, 4, 8, 10, 31], at: 0 },
    new AbortController().signal,
    async (game, c) => {
      const n = Number(currentValue(by(game, variable.id), 0))
      order.push(n)
      if (n === 1) throw Error('Unable to start')
      return fake(n, n >= (c.expect.kind === 'score' ? c.expect.minimum : 0))
    },
    (data) => samples.push(data),
  )
  assert.deepEqual(order, [4, 4, 1, 1, 8, 8, 10, 10])
  assert.equal(samples.length, 11)
  assert.equal(samples[1].rows[1].results.length, 1)
  assert.equal(samples[1].rows[0].results.length, 0)
  assert.deepEqual(
    finished.rows.map((r) => r.results.filter((x) => x.pass).length),
    [0, 0, 1, 2, 0],
  )
  assert.equal(finished.rows[4].build, undefined)
  assert.equal(finished.rows[0].results[1].error, 'Unable to start')
  assert.equal(reading(finished.rows[0].results[1], 'score'), undefined)
  assert.equal(reading(finished.rows[1].results[1], 'm/Net'), -3)
  assert.equal(reading(finished.rows[2].results[0], 'm/Other'), undefined)
  assert.deepEqual(measurements(finished.rows), ['Net'])
  const csv = experimentCSV(finished)
  assert.equal(csv.trim().split('\r\n').length, 11)
  assert.match(csv, /"'  =Test, ""note"""/)
  assert.match(csv, /,-3\r\n/)
  assert.doesNotMatch(csv, /unused|function frame/)
  assert.equal(outcome({ ...fake(4, true), error: 'Error' }).state, undefined)
})
test('cancellation interrupts the active replay. Cross-game, incomplete and repeated plans do not start', async () => {
  const ctrl = new AbortController(),
    signal = ctrl.signal
  let attempts = 0
  const play = async () => {
    attempts++
    ctrl.abort()
    return fake(3)
  }
  const input = { variable, checks, at: 0, values: [1, 4] }
  for (const patch of [
    { values: [4] },
    { values: [4, 1, 1] },
    { values: [1, 2] },
    { checks: [checks[0], checks[0]] },
    { checks: [{ ...checks[0], gameId: 'other' }] },
  ]) {
    await assert.rejects(runExperiment({ ...input, ...patch }, signal, play, () => {}))
  }
  assert.equal(attempts, 0)
  let reports = 0
  await assert.rejects(
    runExperiment(input, signal, play, () => reports++),
    /abort/i,
  )
  assert.equal(attempts, 1)
  assert.equal(reports, 1)
})

test('saved experiments survive a backup, follow one named row, flag new check content and never guess on a replacement', () => {
  const base = createConcept('Mint study', 'Try a sale')
  const p = { ...base, ...gamePatch(base, farm), playtests: checks }
  const input = { selection: { variable: by(currentGame(p)!, variable.id), at: 0, range, picked: [] }, checks }
  const { preset, experiments } = storeExperiment(p, input, 'Sell mint')
  const saved = parseProject(
    JSON.stringify({ ...p, experiments, toolLayout: { pinned: ['experiment/' + preset.id], hidden: [] } }),
  )
  assert.equal(shortcuts(saved).at(-1)?.label, 'Sell mint')
  assert.equal(resolveExperiment(saved, preset).selection.at, 0)
  assert.throws(() => storeExperiment({ ...p, experiments }, input, 'Sell mint'))
  const reordered = structuredClone(saved)
  const rows = reordered.cartridges![0].systems![0]
  assert.ok(rows.kind === 'table')
  if (rows.kind !== 'table') return
  rows.value.reverse()
  rows.value[2].price = 17
  reordered.playtests![0].steps[0].frames++
  const moved = resolveExperiment(reordered, preset)
  assert.equal(moved.selection.at, 2)
  assert.equal(moved.notes.length, 2)
  const [mint] = rows.value.splice(2)
  const without = { ...reordered, cartridges: structuredClone(reordered.cartridges) }
  assert.throws(() => resolveExperiment(without, preset), /removed/)
  assert.throws(() => resolveExperiment({ ...saved, playtests: [checks[1]] }, preset), /check was removed/)
  const duplicate = structuredClone(without)
  const s = duplicate.cartridges![0].systems![0]
  if (s.kind === 'table') s.value.push(mint, { ...mint, price: 5 })
  assert.throws(() => resolveExperiment(duplicate, preset), /ambiguous/)
  const gone = removeExperiment(saved, preset.id)
  assert.deepEqual(gone.toolLayout?.pinned, [])
  assert.deepEqual(gone.experiments, [])
  assert.throws(() => parseProject(JSON.stringify({ ...p, experiments: [{ ...preset, samples: 100 }] })))
  assert.throws(() => parseProject(JSON.stringify({ ...p, experiments: [{ ...preset, at: -1 }] })))
  assert.throws(() => parseProject(JSON.stringify({ ...p, experiments: [{ ...preset, checks: [] }] })))
})

test('Saving on duplicate names never silently follows the survivor of a deletion', () => {
  const base = createConcept('Twin stalls', 'Compare yields')
  const p = { ...base, ...gamePatch(base, structuredClone(farm)), playtests: checks }
  const rows = p.cartridges[0].systems![0]
  assert.ok(rows.kind === 'table')
  if (rows.kind !== 'table') return
  rows.value[1] = { ...rows.value[1], name: 'Mint' }
  const input = { selection: { variable: by(currentGame(p)!, variable.id), at: 0, range, picked: [] }, checks }
  const { experiments } = storeExperiment(p, input, 'Mint on the left')
  const saved = parseProject(JSON.stringify({ ...p, experiments }))
  const preset = saved.experiments![0]
  assert.equal(preset.fixed, true)
  assert.equal(resolveExperiment(saved, preset).selection.at, 0)
  for (const index of [0, 1]) {
    const changed = structuredClone(saved)
    const next = changed.cartridges![0].systems![0]
    if (next.kind !== 'table') throw Error('Missing test table')
    next.value.splice(index, 1)
    assert.throws(() => resolveExperiment(changed, preset), /ambiguous/)
  }
})
