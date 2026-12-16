import { test } from 'node:test'
import assert from 'node:assert/strict'
import { colorCells, recolor, suggestPalette, roles, isColor, colorRequest } from '../src/art/palette.ts'
import { createConcept } from '../src/model.ts'
import { parseProject } from '../src/ai/backup.ts'
import { sourceContext } from '../src/custom/context.ts'
import { designMarkdown } from '../src/book/model.ts'
import { board, crops, weather } from '../tests/fixtures/systems.ts'
import { layout } from '../tests/fixtures/layout.ts'
import { readSystems } from '../src/engine/cartridge/systems.ts'

test('palette suggestions preserve five samples and complete sparse sets', () => {
  const samples = ['#091221', '#555566', '#ff6a00', '#ccbbee', '#ffffff']
  const full = suggestPalette(samples)
  assert.deepEqual(new Set(Object.values(full)), new Set(samples))
  assert.equal(full.ink, '#ffffff')
  assert.equal(full.background, '#091221')
  for (const input of [[], ['#ABCDEF', 'bad'], samples.slice(1, 3), samples.slice(1, 4), samples.slice(1)]) {
    const suggested = suggestPalette(input)
    assert.ok(roles.every((r) => isColor(suggested[r])))
    for (const color of input.filter(isColor)) assert.ok(Object.values(suggested).includes(color.toLowerCase()))
  }
})
test('palette mappings are simultaneous and can only touch editable colors', () => {
  assert.ok(crops.kind === 'table' && weather.kind === 'fields')
  const p = { ...suggestPalette([]), accent: '#9c88fd', ink: '#82d2a0' }
  assert.deepEqual(
    colorCells(crops).map((c) => c.label),
    ['Mint · Color', 'Plum · Color', 'Squash · Color'],
  )
  const two = recolor(crops, p, { '0:color': 'accent', '1:color': 'ink', '1:price': 'ink', '0:name': 'accent' })
  assert.deepEqual(two.value, [
    { ...crops.value[0], color: p.accent },
    { ...crops.value[1], color: p.ink },
    crops.value[2],
  ])
  assert.equal(crops.value[0].color, p.ink)
  assert.equal(colorCells(weather).length, 1)
  assert.deepEqual(recolor(weather, p, { '0:banner': 'ink' }).value, { ...weather.value, banner: p.ink })
  const scene = readSystems([layout])![0]
  assert.equal(colorCells(scene)[1].label, 'Lighthouse · Tint')
  assert.ok(scene.kind === 'scene')
  const painted = recolor(scene, p, { '1:color': 'ink' })
  assert.ok(painted.kind === 'scene')
  assert.deepEqual(painted.value[1], { ...scene.value[1], color: p.ink })
  assert.deepEqual(colorCells(board), [])
  assert.equal(recolor(board, p, { '0:color': 'accent' }), board)
})
test('the palette survives project validation, design export and briefs without changing the studio theme', async () => {
  const gamePalette = suggestPalette(['#203141', '#81ba65', '#fff2c5'])
  const original = { ...createConcept('Topaz Plateau', 'Find each peak'), gamePalette }
  const project = parseProject(JSON.stringify(original))
  assert.deepEqual(project.gamePalette, gamePalette)
  const brief = JSON.parse(sourceContext(project))
  assert.deepEqual(brief.gamePalette, gamePalette)
  assert.equal(brief.studioTheme.accent, original.accent)
  assert.match((await designMarkdown(project)).markdown, /Background #203141/)
  assert.ok(colorRequest(gamePalette, true).includes('ink (Text) = #fff2c5'))
  assert.throws(
    () => parseProject(JSON.stringify({ ...original, gamePalette: { ...gamePalette, accent: 'url()' } })),
    /gamePalette.accent/,
  )
  assert.throws(
    () => parseProject(JSON.stringify({ ...original, gamePalette: { ...gamePalette, ink: undefined } })),
    /gamePalette.ink/,
  )
})
