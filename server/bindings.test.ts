import test from 'node:test'
import assert from 'node:assert/strict'
import type { Project } from '../src/types.ts'
import { createConcept, gamePatch, applyPlan } from '../src/model.ts'
import { applyTool, connectControls, resolveLinks, brokenLink, withGameValues } from '../src/custom/bindings.ts'
import { localReply } from '../src/ai/local.ts'

const control = (key: string, max = 10) => ({ key, label: key, min: 0, max, value: 3, step: 1 })
const game = {
  id: 'market',
  title: 'Roof',
  description: 'Trade',
  code: 'function frame(){}',
  kind: 'game' as const,
  controls: [control('price'), control('stock')],
}
const tool = {
  ...game,
  kind: 'tool' as const,
  id: 'forecast',
  controls: [control('testPrice', 5), control('testStock')],
}
const concept = createConcept('Rooftop Harvest', 'Grow herbs')
const project: Project = { ...concept, ...gamePatch(concept, game), cartridges: [game, tool] }
const mappings = tool.controls.map((c, i) => ({
  gameId: game.id,
  toolId: tool.id,
  control: c.key,
  setting: game.controls[i].key,
}))

test('concept mode protects against stray template edits and local flight suggestions', () => {
  assert.throws(() => applyPlan(concept, [{ type: 'game', settings: { gravity: 1 } }]))
  for (const message of ['Create a flight tool', 'summarize my game', 'make the sky blue', 'suggest ideas']) {
    const result = localReply({
      concept: true,
      mode: 'Collaborator',
      message,
      project: concept.name,
      game: concept.game,
      context: concept.description,
    })
    assert.ok(!result.actions.some((a) => a.type === 'game' || a.type === 'tool'))
    assert.doesNotMatch(result.reply, /glider|flight|takeoff/i)
  }
})

test('tool changes update the current game only after applying, with independent slider names', () => {
  const p = { ...project, ...connectControls(project, tool, mappings) }
  const controls = tool.controls.map((c, i) => ({ ...c, value: i ? 8 : 4 }))
  const patch = applyTool(p, { ...tool, controls })
  assert.deepEqual(
    p.cartridges[0].controls.map((c) => c.value),
    [3, 3],
  )
  assert.deepEqual(
    patch.cartridges[0].controls.map((c) => c.value),
    [4, 8],
  )
  assert.equal(patch.cartridges[0].code, game.code)
  assert.deepEqual(withGameValues({ ...p, ...patch }, tool).controls, controls)
  const disconnected = connectControls(p, tool, [])
  assert.deepEqual(disconnected.toolBindings, [])
  assert.throws(() => applyTool({ ...p, ...disconnected }, tool))
})

test('outdated, duplicated and out-of-range links never overwrite a changed game', () => {
  assert.throws(() => connectControls(project, tool, [mappings[0], { ...mappings[1], setting: 'price' }]))
  const p = { ...project, ...connectControls(project, tool, mappings) }
  const moved = { ...game, controls: [{ ...game.controls[0], value: 9 }, game.controls[1]] }
  const stale = { ...p, cartridges: [moved, tool] }
  const reopened = withGameValues(stale, tool)
  assert.ok(resolveLinks(stale, reopened).some(brokenLink))
  assert.throws(() =>
    applyTool(stale, { ...reopened, controls: [reopened.controls[0], { ...reopened.controls[1], value: 4 }] }),
  )
  assert.equal(stale.cartridges[0].controls[0].value, 9)
  assert.throws(() => applyTool({ ...p, cartridges: [{ ...game, controls: [] }, tool] }, tool))
  assert.throws(() => applyTool(p, { ...tool, controls: [{ ...tool.controls[0], value: 1.5 }, tool.controls[1]] }))
  assert.throws(() => connectControls(project, tool, [{ ...mappings[0], gameId: 'other' }]))
})
