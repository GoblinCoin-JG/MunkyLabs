import test from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, currentGame, gamePatch } from '../src/model.ts'
import { worldIndex, worldKey } from '../src/book/world.ts'
import { trace, describePath } from '../src/book/trace.ts'
import { addFestival } from '../tests/fixtures/trace.ts'
import { farm } from '../tests/fixtures/systems.ts'
import { bakery } from '../tests/fixtures/behavior.ts'
import { orchard } from '../tests/fixtures/interactions.ts'
import { makeInteraction, startInteraction } from '../src/workshop/interactions.ts'
import { parseProject } from '../src/ai/backup.ts'

function fixture(game: typeof farm) {
  const p = createConcept('Harbor', 'Open the market')
  return { ...p, ...gamePatch(p, structuredClone(game)) }
}
function festival() {
  const p = fixture(farm)
  addFestival(p)
  return parseProject(JSON.stringify(p))
}
const byTitle = (guide: ReturnType<typeof worldIndex>, title: string) => guide.all.find((x) => x.title === title)!
test('trace uses shortest paths, preserves arrows, respects edge filters and includes only public subject titles', () => {
  const g = worldIndex(festival())
  const s = (t: string) => byTitle(g, t).id
  const start = s('Crop catalog')
  const paths = trace(g, start)
  assert.deepEqual(
    paths.path(s('Stage the festival')).map((v) => v.edge.label),
    ['Tracks', 'Linked to', 'Depends on'],
  )
  assert.deepEqual(
    paths.path(s('Mint sale')).map((v) => v.edge.label),
    ['Tracks', 'Tracks'],
  )
  assert.equal(paths.path(s('Rita')).length, 1)
  assert.equal(trace(g, start, 'both', false).path(s('Rita')).length, 0)
  assert.equal(trace(g, start, 'incoming').path(s('Mint')).length, 0)
  assert.equal(trace(g, start, 'outgoing').path(s('Market bar chart')).length, 0)
  assert.equal(paths.results.length, new Set(paths.results.map((i) => i.item.id)).size)
  const description = describePath(g, paths.path(s('Stage the festival')))
  assert.match(description, /Season prices.*Tracks.*Crop catalog/)
  assert.match(description, /Stage the festival.*Depends on.*Tune the harvest/)
  assert.doesNotMatch(description, /frame\(i\)|Open the market|Owns a fruit stand/)
})

test('a missing input leaves no live edit edges and a removed task link is flagged', () => {
  const p = festival()
  const links = () => worldIndex(p).edges.filter((e) => e.from === worldKey('tool', 'editor'))
  assert.deepEqual(
    links().map((l) => l.label),
    ['Edits', 'Edits', 'Reads'],
  )
  const game = currentGame(p)!
  game.systems = game.systems!.filter((s) => s.key !== 'road')
  p.sections = p.sections.filter((s) => s.id !== 'price')
  assert.equal(links().length, 0)
  const g = worldIndex(p)
  assert.equal(byTitle(g, 'Market bar chart').group, 'Reconnect')
  assert.match(byTitle(g, 'Tune the harvest').summary, /Missing links · Season prices/)
})

test('an experiment follows a unique row across sorting and asks to reconnect when the row disappears', () => {
  const p = festival()
  const table = currentGame(p)!.systems![0]
  if (table.kind !== 'table') throw Error('Expected crops')
  table.value.reverse()
  let g = worldIndex(p)
  const edge = g.edges.find((e) => e.label === 'Varies')!
  assert.equal(edge.to, byTitle(g, 'Mint').id)
  assert.equal(byTitle(g, 'Mint').open?.[2], 'row/2')
  table.value.pop()
  g = worldIndex(p)
  assert.equal(byTitle(g, 'Mint price study').group, 'Reconnect')
  assert.equal(
    g.edges.some((e) => e.label === 'Varies'),
    false,
  )
  assert.ok(g.edges.some((e) => e.label === 'Replays'))
})
test('checks follow behavior IDs, and removed final states cannot be guessed', () => {
  const p = fixture(bakery)
  const expect = { kind: 'state' as const, system: 'shop', state: 'open' }
  p.playtests = [{ gameId: bakery.id, id: 'ring', name: 'Ring bell', steps: [{ frames: 2 }], expect }]
  const g = worldIndex(p)
  assert.equal(g.edges.find((e) => e.label === 'Expects')?.to, byTitle(g, 'Open for sale').id)
  expect.state = 'missing'
  const next = worldIndex(p)
  assert.equal(byTitle(next, 'Ring bell').group, 'Missing state')
  assert.equal(
    next.edges.some((e) => e.label === 'Expects'),
    false,
  )
})
test('local layouts expose real object roles and prerequisites only while the player still matches', () => {
  for (const spatial of [true, false]) {
    const setup = startInteraction(orchard(spatial))
    Object.assign(
      setup.rules.value.find((r) => r.id === 'Gate')!,
      { action: 'Visit', needs: 'Fruit' },
    )
    const p = fixture(makeInteraction('Orchard', 'fruits', setup))
    const g = worldIndex(p)
    assert.ok(g.edges.some((e) => e.label === 'Applies to' && e.to === byTitle(g, 'Apple').id))
    assert.ok(g.edges.some((e) => e.label === 'Requires' && e.to === byTitle(g, 'Fruit').id))
    currentGame(p)!.code += '\n// New player'
    assert.equal(
      worldIndex(p).edges.some((e) => e.label === 'Applies to'),
      false,
    )
  }
})
