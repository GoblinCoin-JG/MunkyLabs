import test from 'node:test'
import assert from 'node:assert/strict'
import { harbor } from '../tests/fixtures/harbor.ts'
import { walkStory, withoutCard, suggestedStart, pathBrief } from '../src/canvas/paths.ts'
import { canvasConnection, canvasVersion, pathPatch, planPaths } from '../src/canvas/connection.ts'
import { storyTables, validateStory, storyGraph, shiftChoice } from '../src/canvas/storyData.ts'
import { withSystem, withProposal } from '../src/workshop/systems.ts'
import { buildStory, pathCheck } from '../src/canvas/game.ts'
import { parseProject } from '../src/ai/backup.ts'
import { projectIndex } from '../src/workspaces/search.ts'
import { designMarkdown } from '../src/book/model.ts'
import { worldIndex } from '../src/book/world.ts'
import { parseCheck } from '../src/checks/model.ts'
import { readCartridge } from '../src/ai/cartridge.ts'
import { cartridgeSource } from '../src/engine/cartridge/guide.ts'
import { gamePatch } from '../src/model.ts'

test('canvas branches account for loops and remember only genuine prerequisite visits', () => {
  const p = harbor()
  const graph = walkStory(p)
  assert.equal(suggestedStart(p, 'shop'), 'pier')
  assert.equal(graph.issue, '')
  assert.equal(graph.scenes.length, 4)
  assert.equal(graph.unusable.length, 0)
  assert.deepEqual(
    graph.routes.get('island')?.map((l) => l.id),
    ['a', 'b', 'c'],
  )
  assert.deepEqual(
    graph.routes.get('home')?.map((l) => l.id),
    ['d'],
  )
  assert.equal(graph.reached.has('extra'), false)
  assert.match(pathBrief(graph, true), /visit 2 first/)
  assert.doesNotMatch(pathBrief(graph, true), /Unrelated/)
  p.links[0].skip = true
  const cut = walkStory(p)
  assert.equal(cut.routes.has('island'), false)
  assert.equal(cut.unusable[0].label, 'Take the ferry')
  assert.throws(() => buildStory(p, cut, new Map()), /outside this path/)
  p.links[3].skip = true
  assert.match(walkStory(p).issue, /No ending/)
  p.links[2].skip = true
  p.links[0].skip = false
  assert.match(walkStory(p).issue, /Every path continues/)
})
test('choice links stay with the project, documentation and search. Removing a required card cleans the link', async () => {
  const p = harbor()
  p.links[2].pin = { x: 40, y: 60 }
  const parsed = parseProject(JSON.stringify(p))
  assert.deepEqual(parsed.links, p.links)
  assert.equal(parsed.storyStart, 'pier')
  assert.match((await designMarkdown(parsed, true)).markdown, /Take the ferry.*Island.*Ticket office.*40%, 60%/)
  assert.match(JSON.stringify(projectIndex(parsed)), /Take the ferry/)
  assert.match(JSON.stringify(worldIndex(parsed)), /Take the ferry/)
  const next = { ...parsed, ...withoutCard(parsed, 'shop') }
  assert.equal(next.links.length, 2)
  assert.equal(next.links[0].requires, undefined)
  assert.equal(parseProject(JSON.stringify({ ...p, ...withoutCard(p, 'pier') })).storyStart, undefined)
  assert.equal(walkStory(next).routes.get('island')?.length, 1)
  for (const patch of [
    { pin: { x: 200, y: 12 } },
    { pin: { x: 4.5, y: 60 } },
    { requires: 'missing' },
    { label: 'm'.repeat(81) },
  ]) {
    assert.throws(() => parseProject(JSON.stringify({ ...p, links: [{ ...p.links[0], ...patch }] })), /links/)
  }
  assert.throws(() => parseProject(JSON.stringify({ ...p, storyStart: 'missing' })), /storyStart/)
})
test('the story builder turns scenes into typed data with distinct route checks and inert text', () => {
  const p = harbor()
  p.cards[1].text = 'This is a note.\n </script> function attack(){}'
  const { game, checks } = buildStory(p, walkStory(p), new Map())
  const src = cartridgeSource(game)
  assert.doesNotMatch(src, /attack|Get a ticket|Unrelated/)
  assert.match(JSON.stringify(game.systems), /function attack/)
  assert.doesNotMatch(JSON.stringify(game.systems), /Unrelated/)
  assert.equal(readCartridge(game)?.systems?.length, 2)
  assert.equal(checks.length, 2)
  assert.ok(checks.every((c) => parseCheck(c)))
  assert.deepEqual(
    checks.find((c) => c.name.includes('Island'))?.steps.map((s) => s.tap),
    [
      [682, 244],
      [682, 244],
      [682, 292],
    ],
  )
  assert.equal(parseProject(JSON.stringify({ ...p, ...gamePatch(p, game) })).activeGameId, game.id)
})
test('oversized or ornate idea boards are kept editable and have a bounded preview', () => {
  const p = harbor()
  p.cards = Array.from({ length: 260 }, (_, i) => ({ ...p.cards[0], id: 's' + i, text: 'abc'.repeat(600) }))
  p.links = p.cards.slice(1).map((c, i) => ({ id: 'l' + i, from: 's' + i, to: c.id }))
  p.storyStart = 's0'
  const map = walkStory(p)
  assert.match(map.issue, /up to/)
  assert.ok(map.limited)
  assert.ok(pathBrief(map, false).length <= 6000)
  p.cards = p.cards.slice(0, 23)
  p.links = p.links.slice(0, 22)
  const { game, checks } = buildStory(p, walkStory(p), new Map())
  assert.equal(checks[0].steps.length, 22)
  assert.equal(game.systems?.length, 2)
})

test('path updates recognize independent game changes, ignore canvas panning and keep edited checks', () => {
  const p = harbor()
  const { game, checks } = buildStory(p, walkStory(p), new Map())
  const base = { version: canvasVersion(p), illustrations: true }
  const saved = parseProject(
    JSON.stringify({ ...p, ...gamePatch(p, game), ...pathPatch(p, game, base, checks, true) }),
  )
  assert.equal(canvasConnection(saved)?.current, true)
  assert.equal(canvasConnection(saved)?.changed, false)
  const [one, two] = saved.playtests!
  const versioned = {
    ...saved,
    playtests: [{ ...one, name: 'My personal test' }, two, { ...two, id: 'unrelated' }],
  }
  const plan = planPaths(versioned, checks)
  assert.deepEqual(
    plan.retained.map((t) => t.id),
    [one.id, 'unrelated'],
  )
  assert.equal(plan.replaced, 1)
  assert.equal(pathPatch(versioned, game, base, checks, true).playtests?.length, 4)
  assert.equal(pathPatch(versioned, game, base, checks, false).playtests, undefined)
  const moved = { ...saved, cards: saved.cards.map((c) => ({ ...c, x: c.x + 92 })) }
  assert.equal(canvasConnection(moved)?.changed, false)
  const changed = { ...moved, links: moved.links.map((l) => ({ ...l, label: 'Different' })) }
  assert.equal(canvasConnection(changed)?.changed, true)
  assert.equal(
    canvasConnection({ ...changed, cartridges: [{ ...game, description: 'A separate change' }] })?.current,
    false,
  )
})

test('the canvas player requires resolvable scene references, unique keys and a reachable ending', () => {
  const p = harbor()
  const { game } = buildStory(p, walkStory(p), new Map())
  const { scenes, choices } = storyTables(game)!
  const change = (value: typeof choices.value) => withSystem(game, choices, { ...choices, value })
  assert.doesNotThrow(() => validateStory(game))
  assert.throws(
    () => withSystem(game, scenes, { ...scenes, value: [scenes.value[0], ...scenes.value] }),
    /reuses the key/,
  )
  assert.throws(
    () => withSystem(game, scenes, { ...scenes, value: scenes.value.slice(0, 3) }),
    /missing destination/,
  )
  assert.throws(() => change([...choices.value, ...Array(4).fill(choices.value[0])]), /more than 6 choices/)
  assert.throws(() => change(choices.value.filter((_, i) => i === 0 || i === 3)), /Every path continues/)
  assert.throws(() => change(choices.value.map((v) => ({ ...v, requires: '4 · Home' }))), /No ending/)
  const free = { ...game, code: game.code + '\n// custom' }
  assert.equal(storyTables(free), undefined)
  assert.doesNotThrow(() => withSystem(free, scenes, { ...scenes, value: scenes.value.slice(0, 3) }))
  // The two tied rows can be removed in one deliberate proposal.
  const pair = withProposal(
    game,
    { gameId: game.id, system: scenes, inputs: [choices], editableInputs: [choices.key] },
    { ...scenes, value: scenes.value.slice(0, 3) },
    [{ ...choices, value: choices.value.filter((v) => v.to !== '4 · Home') }],
  )
  assert.equal(storyGraph(pair, storyTables(pair)!).map.routes.size, 1)
})
test('a reordered route generates a matching test and reveals overlapping markers', () => {
  const p = harbor()
  const { game, checks } = buildStory(p, walkStory(p), new Map())
  const tables = storyTables(game)!
  const first = storyGraph(game, tables)
  const island = '3 · Island'
  const original = pathCheck(first.map, island)
  assert.deepEqual(
    original,
    checks.find((c) => c.name.endsWith(island)),
  )
  const rows = shiftChoice(tables.choices.value, 0, 1).map((c) => ({ ...c, mark: true }))
  const edited = storyGraph(game, { ...tables, choices: { ...tables.choices, value: rows } })
  assert.match(edited.notes[0], /overlap/)
  assert.notDeepEqual(pathCheck(edited.map, island), original)
  assert.equal(pathCheck(edited.map, '2 · Ticket office'), undefined)
  assert.equal(pathCheck(edited.map, island)?.steps.length, 3)
})
