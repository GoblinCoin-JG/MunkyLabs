import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, createProject, gamePatch, section, note } from '../src/model.ts'
import { chatRequest } from '../src/ai/chat.ts'
import { categoryKeys, readExclusions, rememberExclusions } from '../src/ai/sharing.ts'
import { prepareChat, prepareGeneration } from '../src/ai/index.ts'
import { generationInputs } from '../src/ai/cartridge.ts'
import { chatInputs } from '../src/ai/validate.ts'
import { sourceContext } from '../src/custom/context.ts'
import { farm, visual } from '../tests/fixtures/systems.ts'
import type { Project } from '../src/types.ts'
import { ping } from '../tests/fixtures/media.ts'

const pixel =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
function populated() {
  const project = createConcept('A trading town', 'Small-town friends')
  const p: Project = {
    ...project,
    ...gamePatch(project, farm),
    description: 'Private premise',
    artNotes: 'Private art',
  }
  p.messages = [
    { id: 'a', role: 'user', text: 'Private chat' },
    { id: 'b', role: 'assistant', text: 'An idea' },
  ]
  p.log = [{ at: 5, reason: 'Private change' }]
  p.cards = [note('Private note', 'Private notes')]
  p.references = [{ id: 'pic', title: 'Private portrait', image: pixel, colors: [] }]
  p.beats = [{ id: 'b', title: 'Private scene', notes: 'A scene', image: pixel }]
  p.playtests = [
    {
      id: 'test',
      name: 'Private test',
      gameId: 'farm',
      steps: [{ frames: 1 }],
      expect: { kind: 'score', minimum: 2 },
    },
  ]
  p.sections = [
    {
      ...section('Private decision', 'Private wording'),
      locked: true,
      cardIds: [p.cards[0].id],
      factKeys: ['field/farm/rules/message', 'check/farm/test'],
    },
  ]
  p.cartridges!.push(visual)
  return p
}
const args = { space: 'tools' as const, q: { text: 'Set the price.' }, keep: false, retry: false, connected: true }

test('Summary choices exclude optional groups and linked excerpts while retaining game identity', () => {
  const p = populated()
  const raw = sourceContext(p, 'price')
  for (const term of [
    'Private premise',
    'Private note',
    'Private portrait',
    'Private chat',
    'Private change',
    'Private scene',
    'Private decision',
    'Private art',
    'Private test',
    'The Orchard',
    'Market bar chart',
  ])
    assert.ok(raw.includes(term), term)
  const minimal = sourceContext(p, 'price', categoryKeys)
  for (const term of ['Private', 'The Orchard', 'Mint', 'Market bar chart', 'function frame', '"editable"', pixel])
    assert.ok(!minimal.includes(term), term)
  assert.equal(JSON.parse(minimal).currentGame.title, 'Juniper Market')
  const sample = JSON.parse(sourceContext(p, 'price', ['samples', 'checks']))
  assert.equal(sample.editable, undefined)
  assert.equal(sample.design[0].locked, true)
  assert.doesNotMatch(JSON.stringify(sample), /The Orchard|Private test|Game value unavailable/)
  assert.deepEqual(JSON.parse(raw).design[0].linkedValues.length, 2)
})
test('Model chat excludes both history copies, retains an explicit attachment or focus and skips the inactive template', async () => {
  const p = populated()
  const req = chatRequest(p, {
    ...args,
    current: p.cards[0],
    q: { text: ' Examine the reference. ', image: pixel },
    exclude: categoryKeys,
  })
  const { fields, image } = chatInputs(await prepareChat(req))
  assert.equal(image, pixel)
  assert.ok(!('game' in fields))
  assert.equal(fields.message, 'Examine the reference.')
  assert.ok(fields.focus?.includes('Private note'))
  assert.deepEqual(fields.history, [])
  assert.deepEqual(JSON.parse(fields.context!).discussion, [])
  assert.ok(!JSON.stringify(fields).includes('Private chat'))
  const template = createProject('Run', 'A home for cats', 'platformer')
  assert.ok('game' in chatInputs(await prepareChat(chatRequest(template, args))).fields)
  assert.ok(!('game' in chatInputs(await prepareChat(chatRequest(createConcept('Run', ''), args))).fields))
})
test('Same-prompt retries remove the unanswered message before both bounds', async () => {
  const p = populated()
  p.messages = Array.from({ length: 11 }, (_, n) => ({
    id: String(n),
    role: 'assistant',
    text: 'Reminder ' + n + ' ' + 'A'.repeat(3000),
  }))
  p.messages.push({ id: 'next', role: 'user', text: args.q.text })
  const { fields } = chatInputs(await prepareChat(chatRequest(p, { ...args, retry: true })))
  assert.equal(fields.history?.length, 10)
  assert.equal(fields.history?.[0].text.length, 2000)
  assert.ok(fields.history?.[0].text.startsWith('Reminder 1 '))
  assert.ok(!fields.context?.includes(args.q.text))
  assert.ok(!fields.history?.some((x) => x.text === args.q.text))
})
test('An explicit tool request shares selected tables and source while keeping uploaded media local', async () => {
  const p = populated()
  const game = {
    ...farm,
    assets: [{ key: 'art1', title: 'Flag', image: pixel }],
    sounds: [{ key: 'sound1', title: 'Sales', audio: ping, gain: 1 }],
  }
  const prepared = await prepareGeneration({
    kind: 'tool',
    message: 'Draw prices.',
    context: sourceContext(p, undefined, categoryKeys),
    media: game,
    assets: game.assets,
    gameSource: game,
    editor: { gameId: farm.id, system: farm.systems![0], inputs: [farm.systems![2]] },
  })
  const { fields } = generationInputs(prepared)
  assert.equal(fields.system?.key, 'crops')
  assert.equal(fields.inputs?.[0].key, 'rules')
  assert.equal(fields.gameSource?.code, farm.code)
  assert.equal(fields.gameSource?.systems, undefined)
  assert.deepEqual(fields.sounds, [{ key: 'sound1', title: 'Sales' }])
  assert.ok(!JSON.stringify(fields).includes(ping))
  assert.ok(!JSON.stringify(fields).includes(pixel))
  assert.ok(!JSON.stringify(fields).includes('Quarry'))
  const alt = generationInputs(prepared, 'One stall')
  assert.deepEqual(alt.fields, { ...fields, approach: 'One stall' })
})
test('Unavailable tab storage keeps the choice in memory and separate between projects', () => {
  const a = populated(),
    b = populated()
  rememberExclusions(a.id, ['project', 'discussion', 'discussion'])
  assert.deepEqual(readExclusions(a.id), ['project', 'discussion'])
  assert.deepEqual(readExclusions(b.id), [])
  assert.doesNotMatch(JSON.stringify(chatRequest(a, args)), /Private chat|Private premise/)
  assert.match(JSON.stringify(chatRequest(b, args)), /Private premise/)
  assert.match(JSON.stringify(chatRequest(a, { ...args, connected: false })), /Private premise/)
  rememberExclusions(a.id, [])
  assert.match(JSON.stringify(chatRequest(a, args)), /Private chat/)
})
