import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readEditorRequest, readEditorDraft } from '../src/workshop/editorDraft.ts'
import { planKinds, starter } from '../src/workshop/plannerModel.ts'
import { draftEditor } from './editorDraft.ts'
import type { Backend } from './openai.ts'

const request = { message: 'Design a tide calendar.', context: '{"project":"Islands"}' }

test('editor proposals support each native editor type and round-trip their starting data', () => {
  for (const { kind } of planKinds) {
    const plan = starter(kind)
    assert.deepEqual(readEditorDraft(plan, request), plan)
    assert.deepEqual(readEditorDraft(plan, { ...request, focus: kind }), plan)
    assert.deepEqual(readEditorRequest({ ...request, focus: kind, plans: [plan] }), {
      ...request,
      focus: kind,
      plans: [plan],
    })
  }
})

test('planning accepts one bounded instruction and a matching single draft for revisions', () => {
  const table = starter('table')
  const input = { ...request, focus: 'table', plans: [table] }
  for (const change of [
    { message: ' ' },
    { message: 'x'.repeat(1801) },
    { context: 'x'.repeat(20001) },
    { focus: 'program' },
    { focus: 'fields' },
    { focus: undefined },
    { plans: [table, starter('path')] },
    { plans: {} },
    { plans: [] },
    { image: 'private' },
    { code: 'run()' },
    { plans: [{ ...table, key: 'storyScenes' }] },
  ]) {
    assert.equal(readEditorRequest({ ...input, ...change }), undefined)
  }
  assert.deepEqual(readEditorRequest({ ...request, message: '\n  ' + request.message + ' ' }), request)
})

test('a proposal is only editable data and stays within its requested type and primitive media', () => {
  const table = starter('table')
  const stage = starter('stage')
  const scene = starter('scene')
  assert.ok(stage.kind === 'stage' && scene.kind === 'scene')
  for (const bad of [
    null,
    {},
    [table],
    { plan: table },
    { ...table, action: 'save' },
    { ...table, code: 'run()' },
    { ...table, key: 'storyChoices' },
    { ...table, fields: [] },
    { ...table, value: [{ name: 'unfinished' }] },
    { ...stage, value: [{ ...stage.value[0], shape: 'art1' }] },
    { ...scene, value: [{ ...scene.value[0], shape: 'model1' }] },
  ]) {
    assert.equal(readEditorDraft(bad, request), undefined)
  }
  assert.equal(readEditorDraft(table, { ...request, focus: 'stage' }), undefined)
})

test('revisions keep the authored name, description and key even when model output changes them', () => {
  const plan = {
    ...starter('table'),
    key: 'tides',
    title: 'Harbor tides',
    description: 'Ferries sail at high tide.',
  }
  assert.ok(plan.kind === 'table')
  const value = [{ ...plan.value[0], name: 'Monday' }]
  const result = readEditorDraft(
    { ...plan, value, title: 'Replace', key: 'calendar', description: 'Overwrite' },
    { ...request, focus: plan.kind, plans: [plan] },
  )
  assert.deepEqual(result, { ...plan, value })
})

test('the server forwards only the selected format examples, rejects malformed output and skips invalid requests', async () => {
  const signal = new AbortController().signal
  const focused = { ...request, focus: 'grid' }
  let calls = 0
  const backend = {
    codex: {
      run: async ({ instructions, text }: { instructions: string; text: string }) => {
        calls++
        assert.deepEqual(JSON.parse(text), focused)
        assert.match(instructions, /grid — Rectangular map/)
        assert.doesNotMatch(instructions, /scene — A 3D layout/)
        return calls === 1 ? 'invalid' : JSON.stringify(starter('grid'))
      },
    },
  } as unknown as Backend
  await assert.rejects(
    draftEditor(backend, { ...focused, plans: [starter('fields')] }, signal),
    /Describe one editor/,
  )
  await assert.rejects(draftEditor(backend, focused, signal), /chosen format/)
  assert.deepEqual(await draftEditor(backend, focused, signal), starter('grid'))
  assert.equal(calls, 2)
})
