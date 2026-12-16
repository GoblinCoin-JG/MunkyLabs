import test from 'node:test'
import assert from 'node:assert/strict'
import { readTurn, readMove } from '../src/checks/turn.ts'
import { proposeCheck } from './checks.ts'
import type { Backend } from './openai.ts'
const state = { hint: 'Press Space', goal: 2, score: 0, won: false }
const first = { goal: 'Visit the garden', limit: 2, round: 1, expect: { kind: 'win' }, states: [state], steps: [] }
const step = { frames: 1, keys: ['Space'] }
const signal = new AbortController().signal

test('guided play forwards only what the player can report and accounts for release frames', async () => {
  const turn = {
    ...first,
    code: 'private',
    round: 2,
    steps: [step],
    states: [
      state,
      {
        ...state,
        score: 1,
        measurements: { seeds: 4 },
        hint: 'Go left',
        scene: { mesh: 'private' },
        checkpoint: { secret: 'private' },
        progress: 'ready',
      },
    ],
  }
  let calls = 0
  const backend = {
    codex: {
      run: async ({ text, image }: { text: string; image?: string }) => {
        calls++
        const prompt = JSON.parse(text)
        assert.equal(image, undefined)
        assert.equal(prompt.states[1].measurements.seeds, 4)
        assert.equal(prompt.remainingFrames, 1798)
        assert.doesNotMatch(text, /private|progress|checkpoint|mesh|code/)
        return JSON.stringify({ note: 'Turn west', steps: [{ frames: 2, keys: ['ArrowLeft'] }] })
      },
    },
  } as unknown as Backend
  const reply = await proposeCheck(backend, { action: 'play', turn, game: 'private' }, signal)
  assert.deepEqual(reply, { note: 'Turn west', steps: [{ frames: 2, keys: ['ArrowLeft'] }] })
  await assert.rejects(proposeCheck(backend, { action: 'play', turn, image: 'invalid' }, signal), /current frame/)
  assert.equal(calls, 1)
})

test('guided play refuses completed, impossible and over-budget requests before sending', () => {
  assert.deepEqual(readTurn(first), first)
  for (const change of [
    { limit: 0 },
    { limit: 6 },
    { limit: 1.1 },
    { round: 3 },
    { round: 2 },
    { round: 0 },
    { goal: ' ' },
    { expect: { kind: 'score', minimum: 0 } },
    { expect: { kind: 'playing' } },
    { expect: { kind: 'render' } },
    { states: [{ ...state, won: true }] },
    { states: [] },
    { states: [{ ...state, hint: 'x'.repeat(501) }] },
    { steps: [step], states: [state, state] },
    { round: 2, steps: [{ ...step, resume: true }], states: [state, state] },
    { round: 2, steps: Array(6).fill({ frames: 300 }), states: Array(7).fill(state) },
  ])
    assert.equal(readTurn({ ...first, ...change }), undefined)
})

test('a move may stop explicitly or use a bounded sequence of approved controls', () => {
  const turn = readTurn(first)!
  const answer = { note: 'No more moves', steps: [] }
  assert.deepEqual(readMove(answer, turn), answer)
  for (const steps of [
    [{ ...step, trace: { moves: [[0, 22, 23]] } }],
    [{ ...step, resume: true }],
    [{ ...step, code: 'change' }],
    Array(7).fill(step),
    Array(6).fill({ ...step, frames: 300 }),
    [{ frames: 1, keys: ['Tab'] }],
    [{ frames: 1, tap: [972, 550] }],
  ])
    assert.equal(readMove({ ...answer, steps }, turn), undefined)
  assert.equal(readMove({ ...answer, code: 'change' }, turn), undefined)
  assert.equal(readMove({ ...answer, note: ' ' }, turn), undefined)
  assert.deepEqual(readMove({ ...answer, steps: Array(6).fill({ frames: 300 }) }, turn)?.steps.length, 6)
})

test('malformed move responses cannot fall back to an automatic second request', async () => {
  let calls = 0
  const backend = {
    codex: {
      run: async () => {
        calls++
        return JSON.stringify({ note: 'Move', steps: [step, { frames: 0 }] })
      },
    },
  } as unknown as Backend
  await assert.rejects(proposeCheck(backend, { action: 'play', turn: first }, signal), /valid move/)
  assert.equal(calls, 1)
})
