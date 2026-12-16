import test from 'node:test'
import assert from 'node:assert/strict'
import { parseCheck, totalFrames, passes } from '../src/checks/model.ts'
import { parseProject } from '../src/ai/backup.ts'
import { createConcept, gamePatch } from '../src/model.ts'
import { harbor } from '../tests/fixtures/layout.ts'
import { designMarkdown } from '../src/book/model.ts'
import { assessment, evidenceMarks, observation, regions } from '../src/checks/evidence.ts'
import { proposeCheck } from './checks.ts'
import type { Backend } from './openai.ts'

const check = {
  name: 'At the dock',
  steps: [{ frames: 10, keys: ['Space'] }, { frames: 20, tap: [737, 109] }, { frames: 43 }],
  expect: { kind: 'win' },
}
const win = { score: 4, goal: 4, won: true, hint: 'Dock reached' }
test('checks have a bounded input language, total time and objective', () => {
  const parsed = parseCheck(check)!
  assert.deepEqual(parsed, check)
  const saved = { ...check, steps: [{ frames: 2, resume: true }] }
  assert.deepEqual(parseCheck(saved), saved)
  assert.equal(parseCheck({ ...check, steps: [{ frames: 2, resume: {} }] }), undefined)
  assert.equal(totalFrames(parsed.steps), 75)
  for (const step of [
    { frames: 1, keys: ['ArrowLeft', 'ArrowLeft'] },
    { frames: 2, tap: [980, 500] },
    { frames: 301 },
    { frames: 0 },
    { frames: 1.3 },
    { frames: 1, keys: ['Delete'] },
    { frames: 1, code: 'extra' },
    { frames: 1, tap: [0, NaN] },
  ])
    assert.equal(parseCheck({ ...check, steps: [step] }), undefined)
  assert.equal(parseCheck({ ...check, steps: Array(7).fill({ frames: 300 }) }), undefined)
  assert.equal(parseCheck({ ...check, steps: Array(41).fill({ frames: 1 }) }), undefined)
  assert.equal(parseCheck({ ...check, expect: { kind: 'hint', text: '  ' } }), undefined)
  assert.equal(passes({ kind: 'hint', text: 'REACHED' }, win), true)
  assert.equal(passes({ kind: 'score', minimum: 5 }, win), false)
  assert.equal(passes({ kind: 'win' }, { ...win, won: false }), false)
  assert.equal(passes({ kind: 'playing' }, win), false)
})
test('a check belongs to a game, survives backups and appears in the design document', async () => {
  const start = createConcept('Water', 'Visit the lighthouse')
  const game = { ...start, ...gamePatch(start, harbor) }
  const stored = { id: 'arrive', gameId: harbor.id, ...check }
  const imported = parseProject(JSON.stringify({ ...game, playtests: [stored] }))
  assert.deepEqual(imported.playtests, [stored])
  assert.match((await designMarkdown(imported, true)).markdown, /At the dock/)
  assert.throws(() => parseProject(JSON.stringify({ ...game, playtests: [stored, stored] })))
  assert.throws(() => parseProject(JSON.stringify({ ...game, playtests: [{ ...stored, gameId: 'other' }] })))
})
test('Codex test proposals receive a source projection and cannot execute arbitrary responses', async () => {
  let sent = ''
  const backend = {
    codex: {
      run: async ({ text }: { text: string }) => {
        sent = text
        return JSON.stringify({ ...check, steps: [{ frames: 1, script: 'not an action' }] })
      },
    },
  } as unknown as Backend
  const request = { goal: 'Win', game: harbor }
  const signal = new AbortController().signal
  await assert.rejects(proposeCheck(backend, request, signal), /valid sequence/)
  const payload = JSON.parse(sent)
  assert.equal(payload.game.models, undefined)
  assert.equal(payload.game.sounds, undefined)
  assert.equal(payload.game.code, harbor.code)
  await assert.rejects(proposeCheck(backend, { goal: 'Win', game: null }, signal), /Choose a game/)
})

test('playtest review validates the timeline, recomputes results, and refuses invented evidence links', async () => {
  const focus = { run: 0, action: 1 }
  const states = [{ ...win, won: false, score: 2 }, win]
  const runs = [{ title: 'Saved game', passed: false, states, interrupted: false }]
  const input = { action: 'review', evidence: { check, runs, focus, code: 'discard me' } }
  let action = 1,
    calls = 0
  const backend = {
    codex: {
      run: async ({ text, image }: { text: string; image?: string }) => {
        calls++
        const body = JSON.parse(text)
        assert.equal(image, undefined)
        assert.equal(body.runs[0].passed, true)
        assert.equal(body.code, undefined)
        return JSON.stringify({
          summary: 'Reached the dock.',
          findings: [{ run: 0, action, note: 'Arrived', suggestion: 'Add a bell' }],
          next: 'Reach it twice.',
        })
      },
    },
  } as unknown as Backend
  const signal = new AbortController().signal
  assert.ok(await proposeCheck(backend, input, signal))
  action = 3
  await assert.rejects(proposeCheck(backend, input, signal), /connect its feedback/)
  await assert.rejects(proposeCheck(backend, { ...input, image: 'not an image' }, signal), /valid playtest/)
  states.push(win)
  await assert.rejects(proposeCheck(backend, input, signal), /valid playtest/)
  assert.equal(calls, 2)
})

test('review highlights must refer to a shared frame and fit inside it', () => {
  const evidence = observation({
    check,
    runs: [{ states: [{ ...win, won: false }, win], title: 'One', interrupted: false }],
    focus: { run: 0, action: 1 },
  })!
  const finding = {
    run: 0,
    action: 1,
    note: 'Visible exit',
    suggestion: 'Make it brighter',
    box: [0.2, 0.3, 0.6, 0.5],
  }
  const input = { summary: 'Reached the dock', findings: [finding], next: 'Try again' }
  assert.deepEqual(regions(assessment(input, evidence), 0, 1), [])
  const review = assessment(input, evidence, true)
  assert.deepEqual(regions(review, 0, 1), [finding.box])
  assert.deepEqual(regions(review, 0, 0), [])
  assert.deepEqual(
    regions(assessment({ ...input, findings: [{ ...finding, action: 0 }] }, evidence, true), 0, 0),
    [],
  )
  for (const box of [
    [0, 0, 1.2, 1],
    [0.1, 0.2, 0.1, 0.4],
    [0.4, 0.3, 0.1, 0.5],
    [0, 1, 1],
    [0, 0, 'x', 1],
    null,
  ]) {
    const result = assessment({ ...input, findings: [{ ...finding, box }] }, evidence, true)
    assert.ok(result?.findings[0].note)
    assert.deepEqual(regions(result, 0, 1), [])
  }
  const marks = evidenceMarks(regions(review, 0, 1), [
    [0, 0],
    [960, 540],
  ])
  assert.deepEqual(
    marks.map((m) => m.kind),
    ['box', 'pen', 'circle'],
  )
  assert.deepEqual(marks[1].points, [0, 0, 1, 1])
  assert.ok(marks.every((m) => m.points.every((n) => n >= 0 && n <= 1)))
})
