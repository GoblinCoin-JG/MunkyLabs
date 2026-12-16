import assert from 'node:assert/strict'
import { test } from 'node:test'
import { settingsFor, readFeel, nearby, profiled, feelBrief } from '../src/custom/feel.ts'
import { farm, weather } from '../tests/fixtures/systems.ts'
import { proposeFeel } from './feel.ts'
import type { Backend } from './openai.ts'
const game = { ...farm, controls: [{ key: 'pull', label: 'Pull', min: 0, max: 4, step: 0.25, value: 1 }] }
const values = { 'settings.pull': 2.5, 'data.rules.double': true, 'data.rules.mode': 'New moon' }
const profile = { title: 'Brisk', reason: 'Try one tap to watch the change.', values }
test('feel profiles vary compatible scalar settings independently without changing code, art or other data', () => {
  const available = settingsFor(game)
  assert.deepEqual(
    available.map((s) => s.id),
    ['settings.pull', 'data.rules.mode', 'data.rules.double'],
  )
  const plans = nearby(game, available[0])
  assert.deepEqual(
    plans.map((p) => p.values['settings.pull']),
    [0.25, 1.75],
  )
  assert.equal(nearby(game, available[2])[0].values['data.rules.double'], true)
  assert.deepEqual(readFeel({ profiles: [profile] }, game), { profiles: [profile] })
  const next = profiled(game, profile)
  assert.equal(next.controls[0].value, 2.5)
  assert.equal(game.controls[0].value, 1)
  assert.equal(next.code, game.code)
  assert.equal(next.systems![0], game.systems![0])
  assert.deepEqual(next.systems![2].value, { ...weather.value, double: true, mode: 'New moon' })
  assert.equal(next.id, game.id)
})
test('settings guard rejects invented parameters, extra instructions, out-of-range values and duplicate results', () => {
  for (const values of [
    { 'settings.notHere': 3 },
    { 'settings.pull': 1.1 },
    { 'settings.pull': 50 },
    { 'settings.pull': '2' },
    { 'settings.pull': 1 },
    { 'data.rules.double': 'false' },
    { 'data.rules.mode': 'sun' },
    { 'data.rules.message': 'edited' },
    { 'data.crops.price': 7 },
    {},
  ])
    assert.equal(readFeel({ profiles: [{ ...profile, values }] }, game), undefined)
  for (const bad of [
    { profiles: [profile, { ...profile, title: 'Same' }] },
    { profiles: [profile], revision: 'extra' },
    { profiles: [{ ...profile, code: 'action' }] },
    { profiles: [] },
    { revision: '' },
  ])
    assert.equal(readFeel(bad, game), undefined)
  const revision = 'Expose a new control for glide time.'
  assert.deepEqual(readFeel({ revision }, game), { revision })
  assert.match(feelBrief('Keep coasting.', revision), /glide time/)
})
test('a feel request includes the saved game rules but strips attachment contents and rejects bad proposals', async () => {
  let calls = 0
  const backend = {
    codex: {
      run: async ({ text }: { text: string }) => {
        calls++
        const payload = JSON.parse(text)
        assert.equal(payload.game.assets, undefined)
        assert.equal(payload.game.sounds, undefined)
        assert.equal(payload.game.models, undefined)
        assert.equal(payload.game.code, game.code)
        assert.equal(payload.allowed[0].id, 'settings.pull')
        assert.equal(payload.goal, 'More lift')
        return JSON.stringify({
          profiles: [calls === 1 ? profile : { ...profile, values: { 'data.other.bad': 1 } }],
        })
      },
    },
  } as unknown as Backend
  const signal = new AbortController().signal
  const request = {
    game: { ...game, assets: [{ image: 'data:NEVER' }], models: [{}], sounds: [{}] },
    goal: 'More lift',
  }
  assert.deepEqual(await proposeFeel(backend, request, signal), { profiles: [profile] })
  await assert.rejects(proposeFeel(backend, request, signal), /did not fit/)
  await assert.rejects(proposeFeel(backend, { ...request, goal: ' ' }, signal))
  await assert.rejects(proposeFeel(backend, { ...request, game: { ...game, systems: [], controls: [] } }, signal))
  assert.equal(calls, 2)
})
