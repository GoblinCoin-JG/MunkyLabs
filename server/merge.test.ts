import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createConcept, gamePatch, note, section } from '../src/model.ts'
import { compareValues } from '../src/workspaces/mergeDetails.ts'
import { projectMerge } from '../src/workspaces/merge.ts'
import { WorkspaceStore } from './workspaces.ts'
import type { Workspace, Loaded } from '../src/workspaces/types.ts'
import { farm, puzzle } from '../tests/fixtures/systems.ts'
import { parseProject } from '../src/ai/backup.ts'

function sample(build = farm) {
  const brief = createConcept('Garden', 'Keep the stall open')
  const p = parseProject(JSON.stringify({ ...brief, ...gamePatch(brief, structuredClone(build)) }))
  return { base: p, tab: structuredClone(p), disk: structuredClone(p) }
}
test('two writers add notes, reorder existing cards, edit different decisions and preserve both sources in one project', () => {
  const { base, tab, disk } = sample()
  base.cards.push(note('Signs', 'Visit'), note('Melon', 'Green'))
  tab.cards = [...base.cards].reverse()
  disk.cards = [...base.cards]
  tab.cards.splice(1, 0, note('Rain', 'Weather'))
  disk.cards.push(note('Sun', 'Daylight'))
  tab.sections[0].body = 'Start at dawn'
  disk.sections.push(section('Location', 'The orchard'))
  const plan = projectMerge(tab, disk, base)
  assert.ok(plan.differences.every((d) => !!d.suggested))
  const p = plan.assemble(plan.initial, 123)
  assert.deepEqual(
    p.cards.map((c) => c.title),
    ['Melon', 'Rain', 'Signs', 'The idea', 'Sun'],
  )
  assert.deepEqual(
    p.sections.map((s) => s.body),
    ['Start at dawn', 'The orchard'],
  )
  assert.equal(p.id, disk.id)
  assert.deepEqual(p.cartridges, disk.cartridges)
  assert.equal(p.log[0].at, 123)
  assert.equal(p.log.length, base.log.length + 1)
  assert.equal(base.sections.length, 1)
})
test('a competing edit or deletion is never resolved implicitly and game code and data travel together', () => {
  const { base, tab, disk } = sample()
  tab.cards[0].text = 'Red'
  disk.cards = []
  tab.cartridges![0].code += '\n// local'
  disk.cartridges![0].systems!.pop()
  const plan = projectMerge(tab, disk, base)
  assert.equal(plan.differences.filter((d) => !d.suggested).length, 2)
  assert.throws(() => plan.assemble(plan.initial, 1), /Choose/)
  const choices = Object.fromEntries(
    plan.differences.map((d) => [d.key, d.key.startsWith('cards/') ? 'disk' : 'tab'] as const),
  )
  const merged = plan.assemble(choices, 1)
  assert.equal(merged.cards.length, 0)
  assert.deepEqual(merged.cartridges, tab.cartridges)
  assert.equal(projectMerge(tab, disk).differences.length, 2)
  assert.throws(() => plan.assemble({ ...choices, extra: 'disk' }, 1))
  assert.throws(() => projectMerge(tab, { ...disk, id: 'bad' }))
})
test('one side can rename and the other change the game, while broken references block a combined save', () => {
  const { base, tab, disk } = sample()
  tab.name = tab.game.title = 'Dawn'
  disk.cartridges![0].code += '\n// disk'
  let plan = projectMerge(tab, disk, base)
  const p = plan.assemble(plan.initial, 100)
  assert.equal(p.game.title, 'Dawn')
  assert.deepEqual(p.cartridges, disk.cartridges)
  tab.cards = []
  disk.cards.push(note('Tree', 'Oak'))
  disk.links = [{ id: 'edge', from: disk.cards[0].id, to: disk.cards[1].id }]
  plan = projectMerge(tab, disk, base)
  assert.throws(() => plan.assemble(plan.initial, 100))
  assert.deepEqual(
    plan.assemble({ ...plan.initial, ['cards/' + base.cards[0].id]: 'disk' }, 100).links,
    disk.links,
  )
})
test('workspace merge is revision checked, validated, and publishes two checkpoints with the new head', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'ml-combine-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  await writeFile(join(root, 'cartridge.js'), '// test')
  await writeFile(join(root, 'engine.js'), '// test')
  const store = new WorkspaceStore(join(root, 'games'), root)
  const { base, tab, disk } = sample(),
    id = base.id
  const initial = (await store.request({ action: 'save', id, revision: null, project: base })) as Workspace
  tab.description = 'Local'
  disk.cards.push(note('Later', 'Extra'))
  const saved = (await store.request({
    action: 'save',
    id,
    revision: initial.revision,
    project: disk,
  })) as Workspace
  const { initial: choices } = projectMerge(tab, disk, base)
  const request = { action: 'combine' as const, id, revision: saved.revision, project: tab, choices }
  await assert.rejects(store.request({ ...request, revision: initial.revision }), /changed on disk/)
  await assert.rejects(store.request({ ...request, choices: {} }), /valid project/)
  await assert.rejects(store.request({ ...request, project: { ...tab, id: 'wrong' } }))
  const untouched = (await store.list()).projects[0]
  assert.equal(untouched.revision, saved.revision)
  assert.deepEqual(untouched.versions, [])
  const result = (await store.request(request)) as Loaded
  assert.deepEqual(result.project.cartridges, disk.cartridges)
  assert.equal(result.project.description, 'Local')
  assert.deepEqual(result.project.cards, disk.cards)
  assert.equal(result.workspace.versions.length, 2)
  for (const v of result.workspace.versions) {
    const loaded = (await store.request({ action: 'load', id, version: v.id })) as Loaded
    assert.deepEqual(loaded.project, v.label.startsWith('On disk') ? disk : tab)
  }
  await assert.rejects(store.request(request), /changed on disk/)
  assert.equal((await store.list()).projects.length, 1)
  assert.deepEqual(((await store.request({ action: 'load', id })) as Loaded).project, result.project)
})

test('review explains moved and locked cards, long text differences and program changes without inline source', () => {
  const { base, tab, disk } = sample()
  tab.cards[0].x += 5
  tab.cards[0].locked = true
  disk.cards[0].color = '#123456'
  tab.sections[0].body = 'far away '.repeat(48) + 'town fair'
  disk.sections[0].body = 'far away '.repeat(48) + 'farm stand'
  tab.cartridges![0].code += '\n// local original program'
  const plan = projectMerge(tab, disk, base)
  const byKey = (k: string) => plan.differences.find((d) => d.key.startsWith(k))!
  const card = byKey('cards/')
  assert.match(card.tab, /Locked/)
  const { fields } = compareValues(card)
  assert.equal(fields.find((f) => f.name === 'Color')?.disk.color, '#123456')
  assert.ok(fields.some((f) => f.name === 'Horizontal position'))
  assert.ok(compareValues(card, 1).more)
  const note = byKey('sections/')
  assert.equal(note.tab, note.disk)
  const {
    fields: [field],
  } = compareValues(note)
  assert.match(field.tab.text, /town fair$/)
  assert.match(field.disk.text, /farm stand$/)
  const source = compareValues(byKey('group/concept'))
  assert.equal(source.fields.length, 1)
  assert.match(source.fields[0].tab.text, /lines · Revision/)
  assert.doesNotMatch(JSON.stringify(source), /original program/)
})
test('concurrent insertions keep their own order and a custom template title survives a name change', () => {
  const { base, tab, disk } = sample()
  const entry = (id: string) => ({ id, role: 'user' as const, text: id })
  const start = entry('first'),
    end = entry('end')
  base.messages = [start, end]
  tab.messages = [start, entry('one'), entry('two'), end]
  disk.messages = [start, entry('three'), entry('four'), end]
  tab.game.title = 'Named template'
  disk.name = disk.game.title = 'New project'
  const plan = projectMerge(tab, disk, base)
  const result = plan.assemble(plan.initial, 1)
  assert.equal(result.name, disk.name)
  assert.equal(result.game.title, tab.game.title)
  assert.deepEqual(
    result.messages.map((m) => m.text),
    ['first', 'three', 'four', 'one', 'two', 'end'],
  )
})

test('matching programs combine individual prices and settings with the same keys on the client and service', () => {
  const { base, tab, disk } = sample()
  const changes = (project: typeof base) => {
    const [crops, , rules] = project.cartridges![0].systems!
    assert.ok(crops.kind === 'table' && rules.kind === 'fields')
    return { mint: crops.value[0], plum: crops.value[1], rules: rules.value }
  }
  changes(tab).mint.price = 7
  changes(disk).mint.price = 11
  changes(tab).plum.price = 19
  changes(disk).mint.color = '#aa2255'
  changes(disk).rules.double = true
  const plan = projectMerge(tab, disk, base)
  assert.equal(plan.differences.length, 4)
  const conflicts = plan.differences.filter((d) => !d.suggested)
  assert.equal(conflicts.length, 1)
  assert.equal(conflicts[0].title, 'Crop catalog · Mint · Sale price')
  const choices = { ...plan.initial, [conflicts[0].key]: 'tab' as const }
  const candidate = plan.assemble(choices, 45)
  assert.deepEqual(projectMerge(tab, disk).assemble(choices, 45), candidate)
  assert.equal(changes(candidate).mint.price, 7)
  assert.equal(changes(candidate).mint.color, '#aa2255')
  assert.equal(changes(candidate).plum.price, 19)
  assert.equal(changes(candidate).rules.double, true)
  assert.deepEqual(candidate.cartridges![0].code, base.cartridges![0].code)
  changes(tab).plum.name = 'Berry'
  const next = projectMerge(tab, disk, base)
  assert.equal(next.differences.filter((d) => !d.suggested)[0].title, 'Crop catalog · Entire editor')
  disk.cartridges![0].code += '\n// changed'
  assert.equal(projectMerge(tab, disk, base).differences[0].title, 'Game and tools')
})
test('a map can keep tiles painted in different windows and groups widespread changes', () => {
  const { base, tab, disk } = sample(puzzle)
  function map(p: typeof base) {
    const board = p.cartridges![0].systems![0]
    assert.ok(board.kind === 'grid')
    return board.value
  }
  map(tab)[0] = '.BBBB....B'
  map(disk)[0] = 'B.BBB....B'
  const plan = projectMerge(tab, disk, base)
  assert.equal(plan.differences.length, 2)
  assert.equal(map(plan.assemble(plan.initial, 1))[0], '..BBB....B')
  map(tab).fill('PPPPPPPPPP')
  const again = projectMerge(tab, disk, base)
  assert.equal(again.differences.length, 1)
  assert.equal(again.differences[0].title, 'Mosaic painter · Entire editor')
})

test('new notes from different tabs can share the original slot or use adjacent free space without changing history', () => {
  const { tab, disk, base } = sample()
  const a = note('Snow', '', 315, 0)
  const b = note('Strawberries', '', 315, 0)
  const c = note('Late arrival', '', 630, 0)
  tab.cards.push(a)
  disk.cards.push(b, c)
  const plan = projectMerge(tab, disk, base)
  const noMove = plan.assemble(plan.initial, 10)
  const current = projectMerge(tab, disk).assemble(plan.initial, 10, [a.id, b.id])
  const locate = (p: typeof base, id: string) => p.cards.find((card) => card.id === id)!
  assert.equal(locate(noMove, a.id).y, 0)
  assert.equal(locate(current, a.id).y, a.h + 40)
  assert.equal(locate(current, b.id).y, 0)
  assert.equal(locate(current, c.id).x, 630)
  assert.equal(a.y, 0)
  assert.equal(locate(tab, a.id).y, 0)
  assert.throws(() => plan.assemble(plan.initial, 10, [a.id, 0] as string[]))
})

test('new note placement leaves authored layers, drawings and locked cards intact', () => {
  for (const kind of ['layer', 'locked', 'rotated', 'drawing', 'old']) {
    const { tab, disk, base } = sample()
    const a = note('Top note', '', 315, 0)
    const b = note('Bottom note', '', 315, 0)
    if (kind === 'locked') a.locked = true
    if (kind === 'rotated') a.rotate = 20
    if (kind === 'drawing') {
      a.kind = 'drawing'
      a.text = '0,0 10,10 15,5'
    }
    if (kind === 'layer') tab.cards.push(note('Layer', '', 400, 100))
    tab.cards.push(a)
    disk.cards.push(b)
    const plan = projectMerge(tab, disk, base)
    const result = plan.assemble(plan.initial, 20, kind === 'old' ? [b.id] : [a.id, b.id])
    assert.equal(result.cards.find((c) => c.id === a.id)?.x, 315, kind)
    assert.equal(result.cards.find((c) => c.id === a.id)?.y, 0, kind)
  }
})
