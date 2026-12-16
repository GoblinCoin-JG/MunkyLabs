import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseProject } from '../src/ai/backup.ts'
import { windward, createProject, applyPlan } from '../src/model.ts'
import { localReply } from '../src/ai/local.ts'

test('backup parser preserves the sample project and editor data across all game kinds', () => {
  const sample = windward()
  const art = 'data:image/webp;base64,UklGRg=='
  const project = {
    ...sample,
    cover: art,
    theme: 'Studio',
    artNotes: 'Warm sunlight',
    font: 'Caveat',
    references: [{ id: 'concept1', title: 'Sky', image: art, colors: ['#d2f4fc'] }],
    messages: [
      {
        id: 'msg',
        role: 'assistant',
        source: 'codex',
        text: 'A note',
        actions: [{ type: 'note', title: 'Sky', text: 'Sunlight' }],
      },
    ],
    beats: [
      {
        ...sample.beats[0],
        raw: art,
        marks: [{ kind: 'pen', color: '#ff532b', points: [0, 0.2, 0.3, 1] }],
        state: {
          x: 1,
          y: 1,
          z: 32,
          yaw: 1,
          score: 2,
          goal: 5,
          won: false,
          paused: true,
          hint: 'Glide',
          target: 'Home',
        },
        kind: 'flight3d',
        seed: 54,
        waypoint: true,
      },
    ],
  }
  for (const model of [
    sample,
    project,
    ...(['flight3d', 'flight2d', 'puzzle', 'platformer'] as const).map((kind) =>
      createProject('Testing', '', kind),
    ),
  ]) {
    const json = JSON.stringify(model)
    assert.deepEqual(parseProject(json), JSON.parse(json))
  }
})

test('invalid backups cannot attach external content, extra actions, executable keys, or malformed presets', () => {
  const p = windward()
  for (const patch of [
    { cover: 'https://example.com/image.png' },
    { cards: [{ ...p.cards[0], image: '/art/../private.png' }] },
    { beats: [{ ...p.beats[0], raw: 'data:image/svg+xml;base64,AAAA' }] },
    { game: { ...p.game, gravity: 999 } },
    { links: [{ id: 'x', from: 'missing', to: 'missing' }] },
    { tools: [{ ...p.tools[0], keys: ['onclick'] }] },
    { tools: [{ ...p.tools[0], presets: [{ label: 'Bad', settings: { speed: -1 } }] }] },
    { messages: [{ id: 'm', role: 'assistant', text: 'x', actions: [{ type: 'eval', script: 'injected' }] }] },
    { sections: [p.sections[0], p.sections[0]] },
    { board: 'url(fake)' },
  ])
    assert.throws(() => parseProject(JSON.stringify({ ...p, ...patch })), /Invalid project backup/)
  const result = parseProject(JSON.stringify({ ...p, extra: 'hidden', game: { ...p.game, install: 'ignore' } }))
  assert.ok(!('extra' in result) && !('install' in result.game))
  assert.throws(() => parseProject('invalid'))
})

test('quick prompts produce tools, settings, notes, and beats that survive a backup and restore', () => {
  let p = windward()
  for (const message of [
    'Create a flight tuning tool',
    'Try a sunset sky',
    'Add a delivery stop',
    'Give my studio a forest theme',
    'Add a note about the old lighthouse',
    'Add Level design: Deliver the post to the design doc',
  ]) {
    const { actions } = localReply({ message, project: p.name, mode: p.mode, game: p.game })
    assert.ok(actions.length, message)
    const { patch } = applyPlan(p, actions)
    p = { ...p, ...patch }
    p.messages.push({
      id: crypto.randomUUID(),
      role: 'assistant',
      text: message,
      source: 'local',
      actions,
      applied: true,
    })
  }
  const data = parseProject(JSON.stringify(p))
  assert.deepEqual(data, p)
  assert.equal(data.game.timeOfDay, 'sunset')
  assert.equal(data.tools.at(-1)?.title, 'Flight tuning')
  assert.equal(data.sections.at(-1)?.body, 'Deliver the post')
})

test('cartridge backups preserve inert source and discard unknown metadata', () => {
  const entry = {
    id: 'test-cart',
    kind: 'tool',
    title: 'Spectrum',
    description: 'Test the shape.',
    code: 'throw new Error("Backup source must never run")',
    controls: [{ key: 'angle', label: 'Angle', min: -90, max: 90, step: 1, value: 45 }],
  }
  const original = { ...windward(), cartridges: [entry] }
  const loaded = parseProject(JSON.stringify({ ...original, cartridges: [{ ...entry, unsafe: 'ignore' }] }))
  assert.deepEqual(loaded, original)
  const knob = entry.controls[0]
  for (const invalid of [
    { id: '../file' },
    { id: 'new-game' },
    { id: 'new-tool' },
    { kind: 'script' },
    { code: 'x'.repeat(32001) },
    { controls: Array(13).fill(knob) },
    { controls: [knob, knob] },
    { controls: [{ ...knob, key: 'constructor' }] },
    { controls: [{ ...knob, key: '__proto__' }] },
    { controls: [{ ...knob, step: 0 }] },
    { controls: [{ ...knob, value: 110 }] },
    { controls: [{ ...knob, min: 90 }] },
  ]) {
    assert.throws(
      () => parseProject(JSON.stringify({ ...original, cartridges: [{ ...entry, ...invalid }] })),
      /cartridges/,
    )
  }
  assert.throws(() => parseProject(JSON.stringify({ ...original, cartridges: [entry, entry] })), /cartridges/)
})
