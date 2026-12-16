import test from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, gamePatch, section } from '../src/model.ts'
import { harbor } from '../tests/fixtures/layout.ts'
import { findResults, projectIndex } from '../src/workspaces/search.ts'
import { coverColors, ratio, signature, studioColors } from '../src/art/identity.ts'

test('project search favors the object name and searches locked text without including chats or source', () => {
  const start = createConcept('Signal', 'Lighthouse')
  const project = { ...start, ...gamePatch(start, harbor) }
  project.sections.push({ ...section('Café rules', 'Café opens after sunrise'), locked: true })
  project.messages.push({ id: 'message', text: 'privateblue', role: 'user' })
  const index = projectIndex(project)
  assert.deepEqual(
    findResults(index, 'Lighthouse')
      .map((m) => m.group)
      .slice(0, 2),
    ['Scene object', 'Workspace'],
  )
  const light = findResults(index, '  LIGHTHOUSE harbor ')[0]
  assert.equal(light.tool, 'system/coast')
  assert.equal(light.item, 'beacon')
  assert.equal(findResults(index, 'cafe sunrise')[0].info, 'Locked · Proposed')
  for (const query of ['privateblue', 'i.pointer', 'data:audio', 'function frame('])
    assert.deepEqual(findResults(index, query), [])
  assert.equal(findResults(projectIndex(start), 'beacon').length, 0)
})
test('the same brief keeps a stable landscape and readable text with very bright, dark and midrange accents', () => {
  assert.deepEqual(signature('Pier'), signature('Pier'))
  assert.notDeepEqual(signature('Pier'), signature('Beach'))
  assert.equal(coverColors([]), undefined)
  assert.equal(coverColors(['#eeeeee', '#318c52', '#fdfdfd'])?.accent, '#318c52')
  for (let n = 0; n < 256; n += 13) {
    for (const color of [
      '#f26036',
      '#ffff00',
      '#202021',
      '#1166ff',
      '#ffffff',
      '#000000',
      '#' + n.toString(16).padStart(2, '0').repeat(3),
    ]) {
      const vars = studioColors(color, '#ffefcc')
      assert.ok(ratio(color, vars['--accent-ink']) >= 4.5)
      assert.ok(ratio(vars['--accent-text'], vars['--tint']) >= 4.5)
    }
  }
})
