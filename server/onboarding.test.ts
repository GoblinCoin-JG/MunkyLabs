import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readPitches, readBlueprint, readRequest, type Blueprint } from '../src/onboarding/brief.ts'
import { empty, freeName, projectFrom } from '../src/onboarding/project.ts'
import { localPitches } from '../src/onboarding/sparks.ts'
import { parseProject } from '../src/ai/backup.ts'
import { planKinds, starter } from '../src/workshop/plannerModel.ts'
import { planProject } from './onboarding.ts'
import type { Backend } from './openai.ts'

const pitches = localPitches('cozy', [])
const table = starter('table')
const path = starter('path')
const plan: Blueprint = {
  ...pitches[0],
  loop: 'Choose a route and collect dew.',
  feel: 'Unhurried.',
  art: 'Paper clouds.',
  first: { title: 'Collect dew', details: 'Add one route.', goal: 'Gather three drops.' },
  question: 'How should moving feel?',
  options: ['Glide', 'Bounce'],
  editors: [table, path],
}
const input = { action: 'develop', name: plan.name, brief: 'Sail the clouds', preferences: 'No timers' }

test('discovery returns three distinct directions and local refresh offers three different ones', () => {
  assert.deepEqual(readPitches(pitches), pitches)
  const more = localPitches(
    '',
    pitches.map((p) => p.name),
  )
  assert.ok(more.every((p) => !pitches.some((prev) => prev.name === p.name)))
  assert.equal(readPitches([pitches[0], ...pitches.slice(0, 2)]), undefined)
  assert.equal(readPitches([...pitches.slice(0, 2), { ...pitches[2], scene: 'unknown' }]), undefined)
  assert.equal(readPitches(pitches.slice(0, 2)), undefined)
})

test('all native editors round trip as data and unsafe or malformed proposals are rejected', () => {
  for (const { kind } of planKinds) {
    const draft = { ...plan, editors: [starter(kind)] }
    assert.deepEqual(readBlueprint(draft), draft)
  }
  for (const change of [
    { code: 'run()' },
    { first: { ...plan.first, links: [] } },
    { options: [] },
    { editors: [] },
    { editors: [table, table] },
    { editors: [{ ...path, actions: [] }] },
    { editors: [{ ...path, key: 'storyScenes' }] },
    { editors: [{ ...path, value: [] }] },
  ]) {
    assert.equal(readBlueprint({ ...plan, ...change }), undefined)
  }
})

test('requests contain only bounded user input and pair each revision with a checked proposal', () => {
  assert.deepEqual(readRequest(input), input)
  const revise = { ...input, prior: plan, feedback: 'Add flowers.' }
  assert.deepEqual(readRequest(revise), revise)
  for (const change of [
    { brief: '  ' },
    { preferences: 'a'.repeat(1201) },
    { image: 'data' },
    { prior: plan },
    { feedback: 'redo' },
    { prior: {}, feedback: 'redo' },
  ]) {
    assert.equal(readRequest({ ...input, ...change }), undefined)
  }
  assert.equal(readRequest({ action: 'explore', preferences: '', avoid: [], prior: plan }), undefined)
})

test('workspace creation links notes, docs and the first task, honors selection, and survives backup', () => {
  const draft = {
    ...empty(),
    brief: input.brief,
    preferences: input.preferences,
    plan,
    pitches,
    selected: pitches[0],
    omit: [path.key],
  }
  const p = parseProject(JSON.stringify(projectFrom(draft, 'A new name')))
  assert.ok(p.concept && !p.activeGameId && !p.cartridges?.length)
  assert.equal(p.name, 'A new name')
  assert.equal(p.backdrop, plan.scene)
  assert.equal(p.artNotes, plan.art)
  assert.equal(p.cards.length, 4)
  for (const [i, c] of p.cards.entries()) {
    assert.deepEqual(p.sections[i].cardIds, [c.id])
    assert.equal(p.sections[i].body, c.text)
  }
  assert.deepEqual(
    p.sections.slice(4).map((s) => s.body),
    [input.brief, input.preferences],
  )
  assert.deepEqual(p.editorPlans, [table])
  assert.equal(p.tasks?.[0].links[0].key, 'section/' + p.sections[1].id)
  assert.equal(p.tasks?.[0].goal, plan.first.goal)
  assert.notEqual(p.id, projectFrom(draft, p.name).id)
})

test('blank and manual starts need no generated content and never reuse an occupied name', () => {
  const blank = projectFrom(empty(), freeName('', ['UNTITLED PROJECT', 'Untitled  project 2']))
  assert.equal(blank.name, 'Untitled project 3')
  assert.ok(blank.concept && !blank.cards.length && !blank.sections.length && !blank.tasks && !blank.editorPlans)
  const manual = projectFrom({ ...empty(), brief: 'An idea' }, 'Uncharted')
  assert.equal(manual.cards[0].text, 'An idea')
  assert.equal(manual.sections[0].body, 'An idea')
  assert.equal(freeName('Uncharted', ['uncharted']), 'Uncharted 2')
})

test('the planning endpoint rejects bad requests before contacting Codex and checks model replies', async () => {
  const calls: unknown[] = []
  const signal = new AbortController().signal
  const explore = { action: 'explore', preferences: 'Gentle games', avoid: [] }
  const backend = {
    codex: {
      run: async ({ text }: { text: string }) => {
        calls.push(JSON.parse(text))
        return ['invalid', JSON.stringify(pitches), JSON.stringify(plan)][calls.length - 1]
      },
    },
  } as unknown as Backend
  await assert.rejects(planProject(backend, { ...input, project: 'private' }, signal), /Check the new project/)
  await assert.rejects(planProject(backend, input, signal), /incomplete/)
  assert.deepEqual(await planProject(backend, explore, signal), pitches)
  assert.deepEqual(await planProject(backend, input, signal), plan)
  assert.deepEqual(calls, [input, explore, input])
})
