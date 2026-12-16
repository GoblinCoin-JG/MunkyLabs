import { test } from 'node:test'
import assert from 'node:assert/strict'
import { crops, board, weather } from '../tests/fixtures/systems.ts'
import { recoverDraft } from '../src/workshop/drafts.ts'

test('Draft recovery combines independent fields and grid cells and offers both resolutions for a conflict', () => {
  assert.ok(weather.kind === 'fields' && board.kind === 'grid')
  const forecast = { ...weather, value: { ...weather.value, banner: '#ffeedd' } }
  const merged = recoverDraft(forecast, { base: weather, value: { ...weather.value, double: true } }).review
  assert.ok(merged && merged.combined?.kind === 'fields')
  assert.deepEqual(merged.combined.value, { ...forecast.value, double: true })
  assert.deepEqual(merged.conflicts, [])
  const paint = { ...board, value: ['GGBBB....B', ...board.value.slice(1)] }
  const mine = ['PBPBB....B', ...board.value.slice(1)]
  const result = recoverDraft(paint, { base: board, value: mine }).review
  assert.ok(result?.combined?.kind === 'grid' && result?.savedFirst?.kind === 'grid')
  assert.equal(result.combined.value[0], 'PGPBB....B')
  assert.equal(result.savedFirst.value[0], 'GGPBB....B')
  assert.equal(result.conflicts.length, 1)
  assert.equal(board.value[0], 'BBBBB....B')
})
test('Tool drafts follow identified rows and keep conflicting changes independent from the current game', () => {
  assert.ok(crops.kind === 'table')
  const draft = structuredClone(crops.value)
  draft[0].price = 9
  draft[1].price = 13
  const current = structuredClone(crops)
  current.value[0].price = 6
  current.value.reverse()
  const result = recoverDraft(current, { base: crops, value: draft }).review
  assert.ok(result?.combined?.kind === 'table' && result.savedFirst?.kind === 'table')
  assert.deepEqual(
    result.combined.value.map((r) => r.price),
    [6, 13, 9],
  )
  assert.deepEqual(
    result.savedFirst.value.map((r) => r.price),
    [6, 13, 6],
  )
  assert.equal(current.value[2].price, 6)
  assert.equal(result.conflicts[0], 'Mint · Sale price · Saved 6 · Yours 9')
  current.value[2].name = 'Plum'
  const ambiguous = recoverDraft(current, { base: crops, value: draft })
  assert.ok(ambiguous.review?.draft && !ambiguous.review.combined)
  const different = { ...current, fields: current.fields.filter((f) => f.key !== 'season') }
  assert.equal(recoverDraft(different, { base: crops, value: draft }).review?.canReplace, undefined)
  assert.equal(recoverDraft(crops, { base: crops, value: draft }).value?.kind, 'table')
  assert.deepEqual(recoverDraft(crops, { base: crops, value: 'broken' }), {})
  assert.deepEqual(recoverDraft({ ...crops, value: draft }, { base: crops, value: draft }), {})
})
