import assert from 'node:assert/strict'
import { test } from 'node:test'
import { outcome, comparison, sourceRepair, repairPrompt, type Replay } from '../src/checks/repair.ts'
import { farm } from '../tests/fixtures/systems.ts'

const checks: Replay[] = [true, false, true].map((pass, i) => ({
  check: {
    id: 'check-' + i,
    gameId: 'farm',
    name: 'Sale ' + i,
    steps: [{ frames: 2, tap: [180, 180] }],
    expect: { kind: 'score', minimum: 4 },
  },
  outcome: { pass, detail: pass ? '4 coins' : '0 coins' },
}))
test('A fix keeps saved settings, art and systems intact even if Codex returns new defaults', () => {
  const proposed = {
    ...farm,
    code: 'function frame(i){return {commands:[]}}',
    title: 'Unrelated',
    systems: undefined,
    controls: [{ key: 'cheat', min: 1, max: 4, step: 1, value: 4, label: 'Win' }],
  }
  assert.deepEqual(sourceRepair(farm, proposed), { ...farm, code: proposed.code })
  assert.throws(() => sourceRepair(farm, { ...proposed, id: 'different' }))
  assert.equal(
    sourceRepair({ ...farm, modules: [{ name: 'prior.js', code: 'const price=4' }] }, proposed).modules,
    undefined,
  )
})
test('Repair reports name regressions, guard against reordering and limit evidence to bounded text', () => {
  const worse = structuredClone(checks)
  worse[0].outcome.pass = false
  worse[1].outcome.pass = true
  const review = comparison(checks, worse)
  assert.equal(review.count, 2)
  assert.equal(review.fixed[0].check.name, 'Sale 1')
  assert.equal(review.broken[0].check.name, 'Sale 0')
  assert.throws(() => comparison(checks, worse.slice().reverse()))
  const prompt = repairPrompt(checks, 'Preserve the farm.', worse)
  assert.match(prompt, /New failures to avoid.*Sale 0/)
  assert.match(prompt, /Tap 180, 180/)
  assert.doesNotMatch(prompt, /check-1|gameId/)
  assert.equal(outcome(checks[0].check, { frames: [], pass: true }).pass, false)
  assert.throws(() =>
    repairPrompt(
      checks.filter((r) => r.outcome.pass),
      '',
    ),
  )
  const many = Array.from({ length: 24 }, (_, i) => ({
    check: {
      ...checks[1].check,
      id: String(i),
      name: 'X'.repeat(80),
      steps: Array.from({ length: 40 }, () => checks[0].check.steps[0]),
    },
    outcome: { pass: false, detail: 'X'.repeat(360) },
  }))
  for (const value of [many, many.map((r) => ({ ...r, outcome: { pass: false, detail: '\n\t"'.repeat(115) } }))]) {
    const prompt = repairPrompt(value, 'X'.repeat(1000), value)
    assert.ok(prompt.length <= 6000)
    assert.equal(prompt.split('\n').filter((l) => l.startsWith('{"name":')).length, 24)
  }
})
