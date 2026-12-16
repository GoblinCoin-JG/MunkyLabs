import { test } from 'node:test'
import assert from 'node:assert/strict'
import { asCheck, createRecording, segments } from '../src/checks/record.ts'
import { parseCheck, stepFrames, totalFrames, type Step } from '../src/checks/model.ts'
import type { FrameInput } from '../src/checks/inputs.ts'

const idle: FrameInput = { keys: [], down: false, tap: false }
const status = { score: 7, goal: 11, hint: '', won: false }
test('playing a trace emits the same chords, drag and time as the recorded game', () => {
  const recorder = createRecording()
  const samples: FrameInput[] = []
  for (let i = 0; i < 471; i++) {
    const input: FrameInput = {
      keys: i > 345 ? ['Space', 'ArrowDown'] : i > 340 ? ['Space'] : [],
      point: i < 3 ? undefined : [Math.min(i, 410), 114],
      down: i >= 10 && i < 400,
      tap: i === 10,
    }
    samples.push(input)
    assert.ok(recorder.append(input))
  }
  const check = parseCheck(asCheck('Test', recorder.steps, status))!
  assert.deepEqual(check.expect, { kind: 'score', minimum: 7 })
  assert.equal(totalFrames(check.steps), samples.length)
  let index = 0
  let last
  for (const step of check.steps)
    for (const { input, frames } of segments(step)) {
      for (let j = 0; j < frames; j++) {
        const sample = samples[index++]
        last = input.point || last
        assert.deepEqual({ ...input, point: last, tap: input.tap && j === 0 }, sample)
      }
    }
  assert.equal(index, samples.length)
  assert.deepEqual(asCheck('Test', [], { ...status, won: true }).expect, { kind: 'win' })
})
test('recording stops before checks would overflow and manual actions still release', () => {
  const full = createRecording()
  for (let i = 0; i < 1800; i++) assert.ok(full.append(idle))
  assert.equal(full.append(idle), false)
  assert.equal(full.steps.length, 6)
  assert.ok(parseCheck(asCheck('Wait', full.steps, status)))
  const chords = createRecording()
  for (let i = 0; i < 40; i++) assert.ok(chords.append({ ...idle, keys: i % 2 ? ['Space'] : [] }))
  assert.equal(chords.append(idle), false)
  const old: Step = { frames: 3, keys: ['Space'] }
  assert.equal(stepFrames(old), 4)
  assert.equal(stepFrames({ ...old, trace: {} }), 3)
  const output = [...segments(old)]
  assert.deepEqual(
    output.map((s) => s.frames),
    [3, 1],
  )
  assert.deepEqual(output[1].input.keys, [])
})
test('recorded movement must be bounded, ordered and inside its own action', () => {
  for (const trace of [
    { held: false },
    { held: true },
    { moves: [] },
    {
      moves: [
        [1, 3, 2],
        [0, 3, 2],
      ],
    },
    { moves: [[0, -1, 2]] },
    { moves: [[0, 0, 550]] },
    { moves: [[0.1, 1, 1]] },
    { moves: [[2, 0, 0]] },
    {
      moves: [
        [1, 0, 0],
        [1, 3, 2],
      ],
    },
    { held: true, moves: [[1, 2, 3]] },
    { extra: 1 },
    null,
  ]) {
    assert.equal(
      parseCheck({ name: 'Example', steps: [{ frames: 2, trace }], expect: { kind: 'render' } }),
      undefined,
    )
  }
  assert.equal(
    parseCheck({
      name: 'Example',
      steps: [{ frames: 1, tap: [50, 10], trace: { moves: [[0, 5, 4]] } }],
      expect: { kind: 'win' },
    }),
    undefined,
  )
})
