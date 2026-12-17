import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readCatalog } from './codexModels.ts'
import { codexSummary, effortFor, validPreference, type CodexCatalog } from '../src/ai/codexModels.ts'

const catalog: CodexCatalog = {
  model: 'primary',
  effort: 'xhigh',
  models: [
    { id: 'primary', name: 'Primary', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'medium' },
    { id: 'other', name: 'Other', efforts: ['medium', 'high'], defaultEffort: 'medium' },
  ],
}

test('automatic shows each actual task level, including a first build followed by a revision', () => {
  assert.equal(codexSummary(catalog), 'Primary · Extra high')
  assert.equal(codexSummary(catalog, {}, 'low', true), 'Primary · Low → Medium')
  assert.equal(codexSummary(catalog, { model: 'other' }, 'low', true), 'Other · Medium')
  assert.equal(codexSummary(catalog, { effort: 'high' }, 'low', true), 'Primary · High')
  assert.equal(effortFor(catalog, { model: 'other' }), 'medium')
  assert.equal(effortFor(catalog, { model: 'other', effort: 'high' }, 'low'), 'high')
})

test('unavailable choices require a new selection, unsupported options cannot be sent', () => {
  for (const pick of [{ model: 'missing' }, { model: 'other', effort: 'xhigh' }, { effort: 'unknown' }]) {
    assert.equal(validPreference(catalog, pick), false)
    assert.equal(codexSummary(catalog, pick), 'Review Codex settings')
  }
  for (const pick of [{}, { effort: 'high' }, { model: 'other' }, { model: 'primary', effort: 'xhigh' }])
    assert.ok(validPreference(catalog, pick))
})

test('catalog output is limited to visible models and supported effort values', async () => {
  const item = {
    model: 'primary',
    displayName: 'Primary',
    isDefault: true,
    defaultReasoningEffort: 'medium',
    supportedReasoningEfforts: [
      { reasoningEffort: 'medium', description: 'private' },
      { reasoningEffort: 'medium' },
      { reasoningEffort: 'bad value' },
    ],
  }
  const list = await readCatalog({ private: 'private' }, async (method) => {
    assert.equal(method, 'model/list')
    return {
      data: [null, { ...item, model: 'bad choice' }, { ...item, hidden: true, model: 'other' }, item, item],
    }
  })
  assert.deepEqual(list, {
    model: 'primary',
    effort: 'medium',
    models: [{ id: 'primary', name: 'Primary', efforts: ['medium'], defaultEffort: 'medium' }],
  })
})
