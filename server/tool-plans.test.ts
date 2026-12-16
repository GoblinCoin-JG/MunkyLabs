import { test } from 'node:test'
import assert from 'node:assert/strict'
import { checkPlan, makePlan, planKey } from '../src/custom/toolPlans.ts'
import { farm } from '../tests/fixtures/systems.ts'

test('unfinished connections are scoped by project, target, game, logic, schema and allowed access', () => {
  const plan = makePlan(farm, 'crops', ['road', 'rules'], ['rules'])
  const saved = JSON.stringify(plan)
  assert.notEqual(planKey('one', 'new-tool'), planKey('two', 'new-tool'))
  assert.notEqual(planKey('one', 'new-tool'), planKey('one', 'chart'))
  assert.equal(saved.includes('Mint'), false)
  assert.equal(saved.includes('frame('), false)
  assert.deepEqual(checkPlan(farm, saved, 'crops'), plan)
  assert.equal(checkPlan(farm, saved, 'road'), undefined)
  assert.equal(checkPlan({ ...farm, id: 'elsewhere' }, saved), undefined)
  assert.equal(checkPlan({ ...farm, code: farm.code + ' ' }, saved), undefined)
  assert.equal(checkPlan({ ...farm, systems: farm.systems!.slice(1) }, saved), undefined)
  const changed = structuredClone(farm)
  const prices = changed.systems![0]
  assert.equal(prices.kind, 'table')
  if (prices.kind === 'table') prices.value[0].price = 8
  assert.deepEqual(checkPlan(changed, saved), plan)
  for (const invalid of [
    { edit: ['crops'] },
    { edit: ['other'] },
    { edit: ['road', 'road'] },
    { read: ['crops'] },
    { read: ['rules', 'rules'] },
    { read: [] },
    { primary: 'road' },
    { game: 'foreign' },
  ]) {
    assert.equal(checkPlan(farm, JSON.stringify({ ...plan, ...invalid })), undefined)
  }
})
