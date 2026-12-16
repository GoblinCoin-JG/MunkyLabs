import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  readEditor,
  reviseEditor,
  editableExtras,
  readOnlyExtras,
  readSystems,
} from '../src/engine/cartridge/systems.ts'
import { readCartridgeRequest } from '../src/ai/cartridge.ts'
import { parseProject } from '../src/ai/backup.ts'
import { toolDetails } from '../src/book/model.ts'
import { readAdjustments } from '../src/custom/adjustments.ts'
import { applySystem, withProposal } from '../src/workshop/systems.ts'
import { createConcept, gamePatch, currentGame } from '../src/model.ts'
import { farm, crops, route, weather, visual } from '../tests/fixtures/systems.ts'
const link = { gameId: farm.id, system: crops, inputs: [weather, route], editableInputs: ['rules'] }
const tool = { ...visual, editor: link }
const idea = createConcept('Market', '')
const project = { ...idea, ...gamePatch(idea, farm), cartridges: [farm, tool] }
const before = structuredClone(link)
const price = {
  key: 'crops',
  value: (crops.kind === 'table' ? crops.value : []).map((r, i) => (i ? r : { ...r, price: 7 })),
}
const bonus = { key: 'rules', value: { ...weather.value, double: true } }
const road = { key: 'road', value: route.value }
test('Additional edits require an explicit subset of the connected data in both the request and tool', () => {
  assert.deepEqual(readEditor(link), link)
  assert.deepEqual(editableExtras(link), [weather])
  assert.deepEqual(readOnlyExtras(link), [route])
  const req = {
    kind: 'tool',
    message: 'Make a balancing tool',
    context: '',
    system: crops,
    inputs: link.inputs,
    editableInputs: ['rules'],
  }
  assert.deepEqual(readCartridgeRequest(req), req)
  assert.deepEqual(parseProject(JSON.stringify(project)).cartridges![1].editor, link)
  for (const invalid of [null, 'rules', [true], ['crops'], ['else'], ['rules', 'rules'], ['rules', 'toString']]) {
    assert.equal(readEditor({ ...link, editableInputs: invalid }), undefined)
    assert.equal(readCartridgeRequest({ ...req, editableInputs: invalid }), undefined)
  }
  assert.match(toolDetails(project)[0].connections.join(' '), /Also edits Festival rules.*Reads Market route/)
})
test('A bad edit or duplicate invalidates a whole gesture without mutating any original values', () => {
  const change = reviseEditor(link, [price, bonus])
  assert.deepEqual(change.system.value, price.value)
  assert.deepEqual(change.inputs![0].value, bonus.value)
  for (const invalid of [
    [price, { key: 'rules', value: { double: 't' } }],
    [price, road],
    [bonus, bonus],
    [],
    null,
  ]) {
    assert.throws(() => reviseEditor(link, invalid))
    assert.deepEqual(link, before)
  }
  const regular = { ...link, editableInputs: undefined }
  assert.throws(() => reviseEditor(regular, [price, bonus]), /only propose changes to Crop catalog/)
  assert.throws(() => applySystem(project, regular, change.system, editableExtras(change)), /not connected/)
  assert.throws(() => applySystem(project, link, change.system, [route]))
  assert.throws(() => applySystem(project, link, change.system, [weather, weather]))
  assert.throws(() =>
    applySystem(project, link, change.system, [{ ...weather, value: { double: 0 } } as typeof weather]),
  )
  assert.deepEqual(currentGame(project), farm)
  const patch = applySystem(project, link, change.system, editableExtras(change))
  const next = currentGame({ ...project, ...patch })!
  assert.deepEqual(
    next.systems!.map((s) => s.value),
    [price.value, route.value, bonus.value],
  )
  assert.equal(next.code, farm.code)
  assert.throws(() => applySystem({ ...project, ...patch }, link, crops, [weather]), /input data changed/)
})
test('An additional edit alone can resume, while unapproved keys cannot', () => {
  const json = JSON.stringify({ controls: {}, value: crops.value, extras: [bonus] })
  const restored = readAdjustments(tool, json, false)
  assert.deepEqual(restored?.proposal?.value, crops.value)
  assert.deepEqual(restored?.extras?.[0].value, bonus.value)
  assert.equal(
    readAdjustments({ ...tool, editor: { ...link, editableInputs: undefined } }, json, false),
    undefined,
  )
  assert.equal(
    readAdjustments(tool, JSON.stringify({ controls: {}, value: price.value, extras: [bonus, road] }), false),
    undefined,
  )
  const proposed = reviseEditor(link, bonus)
  const updated = reviseEditor(proposed, price)
  assert.deepEqual(updated.inputs![0].value, bonus.value)
  assert.deepEqual(updated.system.value, price.value)
})
test('A swap is budgeted as the final set of values, with no intermediate oversized game', () => {
  function group(key: string, n: number) {
    return {
      kind: 'table',
      key,
      title: key,
      fields: [
        { key: 'text', type: 'text', label: 'Text' },
        { key: 'note', type: 'text', label: 'Note' },
      ],
      value: Array.from({ length: 60 }, () => ({ text: 'a'.repeat(n), note: 'b'.repeat(n) })),
    }
  }
  const systems = readSystems([group('a', 15), group('b', 170)])!
  const editor = { gameId: farm.id, system: systems[0], inputs: systems.slice(1), editableInputs: ['b'] }
  const game = { ...farm, systems }
  const swap = reviseEditor(editor, [
    { key: 'a', value: systems[1].value },
    { key: 'b', value: systems[0].value },
  ])
  assert.throws(() => withProposal(game, editor, swap.system))
  const result = withProposal(game, editor, swap.system, editableExtras(swap))
  assert.deepEqual(
    result.systems.map((s) => s.value),
    [systems[1].value, systems[0].value],
  )
})
