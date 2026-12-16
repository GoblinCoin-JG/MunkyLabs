import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  readSystems,
  readEditor,
  reviseSystem,
  systemData,
  sameSchema,
  type GameSystem,
} from '../src/engine/cartridge/systems.ts'
import { applySystem, resolveEditor, suggestions, systemDiff } from '../src/workshop/systems.ts'
import { withGameValues } from '../src/custom/bindings.ts'
import { readCartridgeRequest } from '../src/ai/cartridge.ts'
import { parseProject } from '../src/ai/backup.ts'
import { createConcept, gamePatch, currentGame } from '../src/model.ts'
import { crops, weather, board, farm, route, puzzle, visual } from '../tests/fixtures/systems.ts'
import { sourceContext } from '../src/custom/context.ts'
import { gameFields, toolDetails } from '../src/book/model.ts'
const idea = createConcept('Juniper Market', 'Grow fresh herbs')
const editor = { gameId: farm.id, system: crops }
const bound = { ...visual, editor }
const project = { ...idea, ...gamePatch(idea, farm), cartridges: [farm, bound] }

test('structured game data is bounded, exact and stable through backup import', () => {
  const systems = [crops, board, weather, route]
  assert.deepEqual(readSystems(systems), systems)
  assert.deepEqual(systemData(systems), {
    crops: crops.value,
    board: board.value,
    rules: weather.value,
    road: route.value,
  })
  assert.equal(systemData(undefined), undefined)
  const backup = parseProject(JSON.stringify(project))
  assert.deepEqual(backup.cartridges, [farm, bound])
  assert.equal(gameFields(backup).find((f) => f.label === 'Festival rules · Event')?.value, 'Harvest fair')
  assert.match(toolDetails(backup)[0].connections[0], /Edits Crop catalog/)
  assert.equal(JSON.parse(sourceContext(project)).currentGame.systems.length, 3)
  const bad = [
    { ...farm, editor },
    { ...visual, systems: [weather] },
    { ...farm, systems: [crops, crops] },
    { ...visual, editor: { ...editor, gameId: '../out' } },
  ]
  for (const data of bad) assert.throws(() => parseProject(JSON.stringify({ ...project, cartridges: [data] })))
})
test('rejected tool edits cannot change the schema, inject keys, widen values or resize maps', () => {
  if (crops.kind !== 'table' || weather.kind !== 'fields' || route.kind !== 'path' || board.kind !== 'grid')
    throw Error()
  const row = crops.value[0]
  for (const data of [
    undefined,
    {},
    [],
    ['x'],
    null,
    Array(65).fill(row),
    [{ price: 3 }],
    [{ ...row, extra: true }],
    [{ ...row, season: 'New sky' }],
    [{ ...row, price: 4.5 }],
    [{ ...row, price: 31 }],
    [{ ...row, price: NaN }],
    [{ ...row, color: '#123' }],
    [{ ...row, sell: 1 }],
  ])
    assert.throws(() => reviseSystem(crops, data))
  for (const key of ['constructor', '__proto__', 'prototype', 'valueOf', 'a.b', '1name', 'a'.repeat(33)]) {
    assert.equal(readSystems([{ ...weather, key }]), undefined)
    assert.equal(
      readSystems([{ ...weather, fields: [{ key, type: 'text', label: 'Bad' }], value: { [key]: 'x' } }]),
      undefined,
    )
  }
  assert.equal(readSystems([{ ...route, fields: route.fields.filter((f) => f.key !== 'y') }]), undefined)
  assert.equal(readSystems([{ ...route, value: [route.value[0]] }]), undefined)
  assert.equal(readSystems([{ ...crops, fields: [...crops.fields, crops.fields[0]] }]), undefined)
  assert.equal(readSystems([...Array(7)].map((_, i) => ({ ...crops, key: 'c' + i }))), undefined)
  assert.throws(() => reviseSystem(board, ['GG', 'GG']))
  for (const value of [['GG', 'B'], ['X'], [], ['G'.repeat(49)], Array(33).fill('G')])
    assert.equal(readSystems([{ ...board, value }]), undefined)
  const size = Array.from({ length: 64 }, () => ({ ...row, name: 'b'.repeat(180) }))
  assert.equal(
    readSystems(Array.from({ length: 4 }, (_, n) => ({ ...crops, key: 'crop' + n, value: size }))),
    undefined,
  )
})
test('a linked editor can apply only to its own current, unchanged system', () => {
  if (crops.kind !== 'table') throw Error()
  const proposed = reviseSystem(crops, [{ ...crops.value[0], price: 7 }, ...crops.value.slice(1)])
  const patch = applySystem(project, editor, proposed)
  const changed = { ...project, ...patch }
  assert.deepEqual(currentGame(changed)?.systems, [proposed, route, weather])
  assert.equal(currentGame(changed)?.code, farm.code)
  assert.equal(crops.value[0].price, 4)
  assert.deepEqual(systemDiff(crops, proposed), ['Row 1 · Sale price · 4 → 7'])
  assert.equal(resolveEditor(changed, editor)?.key, 'crops')
  assert.deepEqual(withGameValues(changed, bound).editor.system, proposed)
  assert.throws(() => applySystem(project, editor, route))
  assert.throws(() => applySystem(changed, editor, crops))
  assert.throws(() => applySystem({ ...project, activeGameId: 'other' }, editor, proposed))
  const altered: GameSystem = {
    ...crops,
    fields: crops.fields.map((f) => (f.type === 'number' ? { ...f, max: 10 } : f)),
  }
  assert.equal(sameSchema(crops, altered), false)
  assert.equal(
    resolveEditor({ ...project, cartridges: [{ ...farm, systems: [altered] }, bound] }, editor),
    undefined,
  )
  assert.ok(sameSchema(crops, { ...crops, title: 'My new prices' }))
  assert.equal(readEditor({ ...editor, gameId: '../../bad' }), undefined)
})
test('tool suggestions use current mechanics and skip editors that already exist', () => {
  assert.equal(suggestions({ ...farm, systems: [] })[0].name, 'Crop catalog')
  assert.ok(!suggestions(farm).some((s) => s.kind === 'table' || s.kind === 'path' || s.kind === 'fields'))
  assert.equal(suggestions({ ...puzzle, systems: [] })[0].name, 'Board painter')
  assert.equal(suggestions({ ...puzzle, systems: [], description: 'Win a kart race' })[0].name, 'Track designer')
  const input = { kind: 'tool', message: 'Make a visual editor', context: '', system: crops, previous: bound }
  assert.equal(readCartridgeRequest({ ...input, kind: 'game' }), undefined)
  assert.equal(readCartridgeRequest({ ...input, system: { ...crops, value: [] } }), undefined)
  assert.deepEqual(readCartridgeRequest(input)?.system, crops)
  assert.equal(readCartridgeRequest(input)?.previous?.editor, undefined)
})

test('a game tool reads selected inputs and can only propose changes to its primary data', () => {
  const link = { ...editor, inputs: [weather, route] }
  const live = { ...project, cartridges: [farm, { ...bound, editor: link }] }
  assert.deepEqual(readEditor(link), link)
  assert.equal(readEditor({ ...editor, inputs: [weather, weather] }), undefined)
  assert.equal(readEditor({ ...editor, inputs: [crops] }), undefined)
  assert.equal(readEditor({ ...editor, inputs: [undefined] }), undefined)
  assert.equal(readEditor({ ...editor, inputs: weather }), undefined)
  const request = { kind: 'tool', message: 'Simulate', context: '', system: crops, inputs: [weather, route] }
  assert.deepEqual(readCartridgeRequest(request)?.inputs, [weather, route])
  assert.equal(readCartridgeRequest({ ...request, system: undefined }), undefined)
  assert.equal(readCartridgeRequest({ ...request, kind: 'game' }), undefined)
  assert.equal(readCartridgeRequest({ ...request, inputs: [crops] }), undefined)
  assert.deepEqual(parseProject(JSON.stringify(live)).cartridges![1].editor, link)
  assert.match(toolDetails(live)[0].connections.at(-1) ?? '', /Reads Festival rules, Market route/)
  if (weather.kind !== 'fields') throw Error()
  const doubled = reviseSystem(weather, { ...weather.value, double: true })
  const changed = { ...live, ...applySystem(live, { gameId: farm.id, system: weather }, doubled) }
  assert.throws(() => applySystem(live, link, doubled))
  assert.throws(() => applySystem(changed, link, crops), /input data changed/)
  const old = { ...bound, editor: link }
  const tool = withGameValues(changed, old)
  assert.deepEqual(tool.editor?.inputs, [doubled, route])
  assert.equal(resolveEditor(changed, link)?.key, 'crops')
  const disconnected = { ...changed, cartridges: [{ ...farm, systems: [crops, doubled] }, old] }
  assert.equal(resolveEditor(disconnected, link), undefined)
  assert.equal(withGameValues(disconnected, old).editor, link)
})

test('game logic reaches linked tools with only the current source and control declarations', () => {
  const request = {
    kind: 'tool',
    message: 'Calculate the actual payout',
    context: '',
    system: crops,
    gameSource: {
      ...farm,
      assets: [{ key: 'art1', image: 'local' }],
      models: [{}],
      sounds: [{}],
      private: 'drop',
    },
  }
  const { systems: _, kind: _kind, ...source } = farm
  assert.deepEqual(readCartridgeRequest(request)?.gameSource, source)
  assert.equal(readCartridgeRequest({ ...request, system: undefined }), undefined)
  assert.equal(readCartridgeRequest({ ...request, gameSource: { ...farm, code: '' } }), undefined)
  assert.equal(readEditor({ ...editor, logicVersion: 'foo' }), undefined)
})
