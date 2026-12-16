import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, gamePatch } from '../src/model.ts'
import { buttonInk, defaultLook, playerLook, saveLook, playerShell } from '../src/engine/presentation.ts'
import { parseProject } from '../src/ai/backup.ts'
import { farm, puzzle } from '../tests/fixtures/systems.ts'
import { cartridgePage } from '../src/engine/cartridge/page.ts'
import { playerPage } from '../src/engine/playerPage.ts'

const blank = createConcept('Cloud orchard', 'A produce stand in the hills')
const first = { ...blank, ...gamePatch(blank, farm) }
const settings = {
  ...defaultLook(first),
  launch: true,
  credit: 'A & B',
  instructions: 'Grow mint, then sell bundles.',
  poster: 'data:image/png;base64,YQ==',
}
test('player choices are local to a saved game or template and survive backups', () => {
  const project = { ...first, players: saveLook(first, settings) }
  assert.deepEqual(playerLook(parseProject(JSON.stringify(project))), settings)
  const revised = { ...project, ...gamePatch(project, puzzle) }
  assert.deepEqual(playerLook(revised), settings)
  const other = { ...project, activeGameId: puzzle.id, cartridges: [farm, puzzle] }
  assert.equal(playerLook(other), undefined)
  const withBoth = { ...other, players: saveLook(other, { ...defaultLook(other), buttons: 'off' }) }
  assert.equal(withBoth.players?.length, 2)
  const back = { ...withBoth, activeGameId: farm.id }
  assert.deepEqual(playerLook(back), settings)
  assert.deepEqual(
    saveLook(back)?.map((s) => s.id),
    ['game:' + puzzle.id],
  )
  const template = { ...project, activeGameId: undefined }
  assert.equal(playerLook(template), undefined)
  assert.equal(defaultLook(template).id, 'template:' + template.game.kind)
  for (const extra of [
    { accent: 'pink' },
    { instructions: 'a'.repeat(481) },
    { id: 'project' },
    { launch: 1 },
    { buttons: 'bad' },
    { poster: 'https://invalid.example/a.png' },
  ]) {
    assert.throws(() => parseProject(JSON.stringify({ ...project, players: [{ ...settings, ...extra }] })))
  }
  assert.throws(() => parseProject(JSON.stringify({ ...project, players: [settings, settings] })))
})
test('title screens include only chosen text and artwork and escape HTML in both players', () => {
  const test = { ...settings, credit: '<b>sky</b>', instructions: '</section><h3>Hi</h3>', action: '" data-x="x' }
  for (const html of [cartridgePage(farm, '', test), playerPage('Sky', '', test)]) {
    assert.ok(!html.includes('<b>sky</b>'))
    assert.match(html, /&lt;b&gt;sky/)
    assert.ok(!html.includes('<h3>Hi'))
    assert.ok(!html.includes('data-x="x"'))
    assert.ok(html.includes(settings.poster))
  }
  const off = playerShell('Game', { ...settings, launch: false }, '<canvas></canvas>')
  assert.equal(off.includes(settings.poster), false)
  assert.equal(off.includes(settings.instructions), false)
  assert.equal(off.includes('A &amp; B'), false)
  assert.equal(buttonInk('#ffffff'), '#000000')
  assert.equal(buttonInk('#020304'), '#ffffff')
})
