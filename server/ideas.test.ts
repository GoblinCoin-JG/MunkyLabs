import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readIdeas, localIdeas, ideaBrief } from '../src/workshop/ideas.ts'
import { proposeIdeas } from './ideas.ts'
import type { Backend } from './openai.ts'
import { farm, crops } from '../tests/fixtures/systems.ts'
import { harbor } from '../tests/fixtures/layout.ts'

const content = {
  title: 'Festival projection',
  purpose: 'Compare a week of sales.',
  brief: 'Compare festival and regular payouts.',
}
const idea = { type: 'tool' as const, ...content, system: 'crops', inputs: ['rules'] }
test('local workshop suggestions use the actual table columns, routes and scene objects', () => {
  const items = localIdeas(farm)
  assert.match(items[0].purpose, /Sale price/)
  assert.match(items[1].purpose, /stops/)
  assert.match(localIdeas(harbor)[0].purpose, /overlap/)
  assert.match(ideaBrief(idea), /Festival projection/)
  assert.equal(
    localIdeas({ ...farm, systems: [] }).some((r) => r.type === 'tool'),
    false,
  )
})
test('tool ideas name real systems and reject duplicate access, code, unknown fields and nonexistent editors', () => {
  const editor = { type: 'editor', ...content, title: 'Calendar', kind: 'fields' }
  assert.deepEqual(readIdeas([idea, editor], farm), [idea, editor])
  for (const invalid of [
    { ...idea, system: 'absent' },
    { ...idea, inputs: ['crops'] },
    { ...idea, inputs: ['rules', 'rules'] },
    { ...idea, inputs: ['absent'] },
    { ...idea, code: 'do it' },
    { ...editor, inputs: ['rules'] },
    { ...editor, kind: 'constructor' },
    { ...editor, kind: 'system' },
  ])
    assert.equal(readIdeas([invalid], farm), undefined)
  assert.equal(readIdeas([idea, idea], farm), undefined)
  assert.equal(
    readIdeas([editor], {
      ...farm,
      systems: Array(6)
        .fill(null)
        .map((_, i) => ({ ...crops, key: 'k' + i })),
    }),
    undefined,
  )
})
test('the opt-in workshop review strips media and keeps game details and the focus', async () => {
  let calls = 0
  const backend = {
    codex: {
      run: async ({ text }: { text: string }) => {
        calls++
        const payload = JSON.parse(text)
        assert.equal(payload.game.assets, undefined)
        assert.equal(payload.game.models, undefined)
        assert.equal(payload.game.sounds, undefined)
        assert.equal(payload.game.code, harbor.code)
        assert.equal(payload.focus, 'How much space?')
        return JSON.stringify({ ideas: [{ ...idea, system: harbor.systems![0].key, inputs: [] }] })
      },
    },
  } as unknown as Backend
  const signal = new AbortController().signal
  const request = { game: harbor, focus: 'How much space?', context: '{}' }
  assert.equal((await proposeIdeas(backend, request, signal))[0].title, idea.title)
  await assert.rejects(proposeIdeas(backend, { ...request, focus: 'A'.repeat(1201) }, signal))
  assert.equal(calls, 1)
})
