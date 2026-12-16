import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, gamePatch, currentGame } from '../src/model.ts'
import { parseProject } from '../src/ai/backup.ts'
import { harbor } from '../tests/fixtures/layout.ts'
import {
  worldIndex,
  worldDescription,
  subject,
  emptyWorld,
  addRelationship,
  reconnect,
} from '../src/book/world.ts'
import { impact } from '../src/book/continuity.ts'
import { sourceContext } from '../src/custom/context.ts'
import { designMarkdown } from '../src/book/model.ts'
import { readSystems } from '../src/engine/cartridge/systems.ts'
import { projectIndex, findResults } from '../src/workspaces/search.ts'
import type { Project } from '../src/types.ts'
function fixture(): Project {
  const project = createConcept('Garden', 'Sell flowers')
  const table = {
    key: 'plants',
    title: 'Garden',
    kind: 'table',
    fields: [
      { key: 'name', label: 'Name', type: 'text' },
      { key: 'price', type: 'number', label: 'Price', min: 0, max: 50, step: 1 },
    ],
    value: [
      { name: 'Orange', price: 5 },
      { name: 'Peony', price: 2 },
    ],
  }
  const game = structuredClone(harbor)
  game.systems = readSystems([table, ...game.systems!])!
  return { ...project, ...gamePatch(project, game) }
}
function item(p: Project, name: string) {
  const x = worldIndex(p).all.find((i) => i.title === name)
  assert.ok(x, name)
  return x
}
test('World relationships follow a row across ordering and an object across moves and renames', async () => {
  const p = fixture()
  const flower = item(p, 'Peony'),
    landmark = item(p, 'Lighthouse')
  const lore = { ...subject(flower), body: 'The customs fee buys a ferry pass.', kind: flower.kind }
  p.world = addRelationship({ ...emptyWorld, notes: [lore] }, flower, 'Delivered to', landmark)
  const newer = structuredClone(p)
  const [table, scene] = currentGame(newer)!.systems!
  if (table.kind !== 'table' || scene.kind !== 'scene') throw Error('Missing data')
  table.value.reverse()
  table.value[0].price = 12
  scene.value[1].x = 1
  scene.value[1].label = 'East light'
  assert.equal(item(newer, 'Peony').note?.body, lore.body)
  assert.equal(item(newer, 'Peony').open?.[2], 'row/0')
  assert.match(item(newer, 'Peony').summary, /Price 12/)
  assert.equal(worldIndex(newer).missing.length, 0)
  assert.equal(impact(p, newer).filter((i) => i.kind === 'World guide').length, 0)
  const restored = parseProject(JSON.stringify(newer))
  assert.deepEqual(restored.world, p.world)
  const text = worldDescription(restored)
  assert.ok(text.includes('Peony → Delivered to → East light'))
  assert.match((await designMarkdown(restored, true)).markdown, /Peony → Delivered to → East light/)
  assert.match(JSON.parse(sourceContext(restored)).world.join('\n'), /ferry pass/)
  assert.equal(findResults(projectIndex(restored), 'customs fee')[0].item, flower.id)
})
test('Duplicate names, deletion, manual reconnection and invalid links', () => {
  const p = fixture()
  const plant = item(p, 'Orange'),
    other = item(p, 'Peony')
  p.world = addRelationship(emptyWorld, plant, 'Grows beside', other)
  const next = structuredClone(p)
  const table = currentGame(next)!.systems![0]
  if (table.kind !== 'table') throw Error('Missing data')
  table.value.push({ ...table.value[0] })
  const guide = worldIndex(next)
  assert.equal(guide.missing.length, 1)
  assert.equal(guide.all.filter((i) => i.ambiguous).length, 2)
  assert.equal(impact(p, next).filter((i) => i.kind === 'World guide').length, 1)
  assert.throws(() => reconnect(p.world!, plant.id, other), /itself/)
  assert.throws(() => addRelationship(p.world!, plant, 'GROWS BESIDE', other), /already/)
  assert.throws(
    () =>
      parseProject(JSON.stringify({ ...p, world: { notes: [], links: [...p.world!.links, ...p.world!.links] } })),
    /world.links/,
  )
  next.world = reconnect(p.world, plant.id, item(next, 'Coral arch'))
  assert.equal(worldIndex(next).missing.length, 0)
  assert.equal(next.world.links[0].from.title, 'Coral arch')
  assert.equal(p.world.links[0].from.title, 'Orange')
})
test('A concept can carry a cast with an existing picture without sending art or duplicating media', () => {
  const p = createConcept('Ferry', 'Ring the bell')
  p.references = [{ id: 'art', title: 'Picture', image: '/art/courier.webp', colors: [] }]
  const pic = subject(item(p, 'Picture'))
  p.world = {
    notes: [{ id: 'own/keeper', kind: 'Character', title: 'Sera', body: 'Keeps the light on', picture: pic }],
    links: [],
  }
  const source = sourceContext(p)
  assert.ok(source.includes('Keeps the light on'))
  assert.ok(!source.includes('webp'))
  assert.equal(worldIndex(p).covers.get('own/keeper'), p.references[0].image)
  assert.equal(JSON.stringify(p).match(/courier\.webp/g)?.length, 1)
  const missing = worldIndex({ ...p, references: [] })
  assert.equal(missing.missing.length, 1)
  assert.throws(() => reconnect(p.world!, pic.id, item(p, 'Sera')), /image/)
})
