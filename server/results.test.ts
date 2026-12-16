import test from 'node:test'
import assert from 'node:assert/strict'
import { gamePatch, createConcept, section } from '../src/model.ts'
import { farm } from '../tests/fixtures/systems.ts'
import { game2d } from '../tests/fixtures/stage.ts'
import type { SuiteResult } from '../src/checks/Suite.tsx'
import type { StoredCheck } from '../src/checks/model.ts'
import { gameFields, designMarkdown } from '../src/book/model.ts'
import { follow, preserveReadings } from '../src/book/watch.ts'
import { impact } from '../src/book/continuity.ts'
import { linkedChecks, recordedText, recordSuite, evidenceFor, checkLink } from '../src/book/results.ts'
import { parseProject } from '../src/ai/backup.ts'

const concept = createConcept('Orchard', 'Run a stall.')
const check: StoredCheck = {
  id: 'win',
  gameId: farm.id,
  name: 'Mint earnings',
  steps: [{ keys: ['Space'], frames: 1 }],
  expect: { kind: 'score', minimum: 4 },
}
const rule = { ...section('Prices', 'Pay four coins.', 'Approved'), locked: true, factKeys: [checkLink(check)] }
const p = {
  ...concept,
  ...gamePatch(concept, farm),
  playtests: [check],
  sections: [rule, { ...rule, id: 'other', locked: false }],
}
const frame = { image: '', state: { score: 4, goal: 24, won: false, hint: 'Mint' } }
const run = { complete: true, pass: true, frames: [frame] }
const suite: SuiteResult = {
  rows: [{ check, runs: [run] }],
  count: 1,
  titles: ['Saved game'],
  game: farm.title,
  time: new Date().toISOString(),
}

test('checks shared by decisions run once and stay linked after backup, while stale evidence stays distinct from current results', async () => {
  assert.equal(linkedChecks(p).length, 1)
  assert.equal(linkedChecks(p)[0].decisions.length, 2)
  assert.equal(recordedText(p, check), 'No recorded run')
  const stored = parseProject(JSON.stringify({ ...p, ...recordSuite(p, p, suite, 0) }))
  assert.equal(evidenceFor(stored, check).status, 'Passed')
  assert.match(recordedText(stored, check), /Passed · 1970-01-01 00:00 UTC · In play · 4 \/ 24 · Mint/)
  assert.match((await designMarkdown(stored, true)).markdown, /Recorded playtest · Mint earnings · Passed/)
  const changed = { ...stored, ...gamePatch(stored, { ...farm, code: farm.code + '\n//new' }) }
  assert.match(recordedText(changed, check), /Game changed · Run again/)
  const warnings = impact(stored, changed)
  assert.equal(warnings.filter((w) => w.kind === 'Locked decision').length, 1)
  assert.ok(warnings.some((w) => w.detail.includes('Mint earnings')))
  assert.equal(impact(stored, { ...stored, ...gamePatch(stored, structuredClone(farm)) }).length, 0)
  const updated = { ...check, steps: [{ frames: 2 }] }
  assert.equal(evidenceFor(stored, updated).status, 'Check changed')
  const newTest = { ...stored, playtests: [updated] }
  const readings = preserveReadings(stored, newTest, gameFields)
  assert.match(follow({ ...newTest, readings }, gameFields(newTest))(rule).changed[0], /Content changed/)
  assert.match(
    follow({ ...newTest, readings }, gameFields({ ...newTest, playtests: [] }))(rule).missing[0],
    /Mint earnings/,
  )
  assert.equal(linkedChecks({ ...p, activeGameId: 'unrelated' }).length, 0)
  assert.throws(() =>
    parseProject(JSON.stringify({ ...stored, checkResults: [{ ...stored.checkResults![0], time: 9e15 }] })),
  )
})
test('unfinished, stale, substituted, duplicated and comparison results cannot be saved as a current playtest', () => {
  assert.throws(() => recordSuite(p, { ...p }, suite))
  for (const s of [
    { ...suite, count: 0 },
    { ...suite, titles: ['Saved', 'Proposed'] },
    { ...suite, rows: [...suite.rows, ...suite.rows], count: 2 },
    { ...suite, error: 'stop' },
    { ...suite, rows: [{ check: { ...check }, runs: [run] }] },
    { ...suite, rows: [{ check, runs: [{ ...run, complete: false }] }] },
    { ...suite, rows: [{ check, runs: [run, run] }] },
  ])
    assert.throws(() => recordSuite(p, p, s))
  const failure = recordSuite(p, p, {
    ...suite,
    rows: [{ check, runs: [{ ...run, complete: false, pass: false, error: 'No startup' }] }],
  })
  assert.equal(failure.checkResults![0].passed, false)
  assert.equal(failure.checkResults![0].detail, 'No startup')
  const retry = { ...p, ...failure }
  assert.equal(recordSuite(retry, retry, suite).checkResults!.length, 1)
})
test('a replacement for linked art is detected even if the title, key and file count stay the same', () => {
  const mark = { ...rule, factKeys: ['art/' + game2d.id + '/art1'] }
  const start = { ...concept, ...gamePatch(concept, game2d), sections: [mark] }
  const changed = {
    ...start,
    ...gamePatch(start, { ...game2d, assets: [{ ...game2d.assets![0], image: 'data:image/webp;base64,AAAA' }] }),
  }
  assert.match(impact(start, changed)[0].detail, /artwork or animation/)
  const readings = preserveReadings(start, changed, gameFields)
  assert.match(follow({ ...changed, readings }, gameFields(changed))(mark).changed[0], /Content changed/)
})
