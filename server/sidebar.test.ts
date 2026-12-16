import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createConcept, gamePatch } from '../src/model.ts'
import { validateProject } from '../src/ai/backup.ts'
import { farm, visual, crops, weather, route } from '../tests/fixtures/systems.ts'
import { shortcuts, organize, positionTool } from '../src/workshop/sidebar.ts'
import { toolConnections, relatedTools } from '../src/workshop/connections.ts'
import { projectIndex } from '../src/workspaces/search.ts'
import { logicVersion } from '../src/workshop/systems.ts'
const concept = createConcept('Sidebar', 'Organizing the studio.')
const tool = {
  ...visual,
  editor: {
    gameId: farm.id,
    system: crops,
    inputs: [weather, route],
    editableInputs: [weather.key],
    logicVersion: logicVersion(farm),
  },
}
const project = { ...concept, ...gamePatch(concept, farm), cartridges: [farm, tool] }
test('Shortcut preferences are local to the game and survive temporary editor removal', () => {
  const items = shortcuts(project)
  assert.equal(items.length, 4)
  const pinned = ['system/farm/rules', 'visual/editor']
  const hidden = ['system/farm/road']
  const layout = { pinned, hidden }
  const checked = validateProject({ ...project, toolLayout: layout })
  assert.deepEqual(checked.toolLayout, layout)
  const sorted = organize(items, checked.toolLayout)
  assert.deepEqual(
    sorted.shown.map((i) => i.label),
    ['Crop catalog'],
  )
  assert.deepEqual(
    sorted.pinned.map((i) => i.key),
    pinned,
  )
  const missing = organize(
    items.filter((i) => i.key !== pinned[0]),
    layout,
  )
  assert.deepEqual(
    missing.pinned.map((i) => i.key),
    [pinned[1]],
  )
  assert.deepEqual(positionTool(layout, pinned[1], 'up').pinned, pinned.slice().reverse())
  assert.deepEqual(positionTool(layout, pinned[0], 'hide'), {
    pinned: [pinned[1]],
    hidden: [...hidden, pinned[0]],
  })
  assert.deepEqual(positionTool(layout, hidden[0], 'pin'), { pinned: [...pinned, hidden[0]], hidden: [] })
  const next = { ...farm, id: 'second' }
  const other = { ...project, activeGameId: 'second', cartridges: [tool, next] }
  assert.equal(organize(shortcuts(other), layout).shown.length, 3)
  assert.deepEqual(shortcuts(concept), [])
  for (const bad of ['visual/editor', 'system/farm/road', 'visual/../../x', 'system/farm', 'anything', 'built/'])
    assert.throws(
      () => validateProject({ ...project, toolLayout: { pinned: [...pinned, bad], hidden } }),
      /toolLayout/,
    )
})
test('The workshop and search report live, read-only, outdated and disconnected inputs', () => {
  assert.deepEqual(toolConnections(project, tool).access, [
    'Edits Crop catalog, Festival rules',
    'Reads Market route',
  ])
  assert.equal(relatedTools(project, weather.key)[0].editable, true)
  assert.equal(relatedTools(project, route.key)[0].editable, false)
  assert.match(projectIndex(project).find((r) => r.entry.view === 'visual')!.entry.info, /Reads Market route/)
  assert.equal(toolConnections(project, visual).state, 'Independent')
  const changed = { ...project, cartridges: [{ ...farm, code: farm.code + ' ' }, tool] }
  assert.equal(toolConnections(changed, tool).state, 'Check calculations')
  const disconnected = { ...project, cartridges: [{ ...farm, systems: [weather, crops] }, tool] }
  assert.equal(toolConnections(disconnected, tool).state, 'Reconnect')
  assert.equal(relatedTools(disconnected, crops.key).length, 0)
  const knob = { key: 'fee', label: 'Fee', step: 1, min: 0, max: 10, value: 3 }
  const dial = { ...visual, controls: [knob] }
  const paired = {
    ...project,
    cartridges: [{ ...farm, controls: [knob] }, dial],
    toolBindings: [{ gameId: farm.id, toolId: visual.id, setting: 'fee', control: 'fee' }],
  }
  assert.deepEqual(toolConnections(paired, dial).access, ['Settings Fee'])
  assert.equal(toolConnections(paired, visual).state, 'Reconnect')
})
