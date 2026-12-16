import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scenes, suggestTheme, scenery, themes } from '../src/art/scenes.ts'
import { objectPosition, playerShell, defaultLook } from '../src/engine/presentation.ts'
import { parseProject } from '../src/ai/backup.ts'
import { readPlan } from '../src/ai/validate.ts'
import { localReply } from '../src/ai/local.ts'
import { applyPlan, createProject } from '../src/model.ts'

const p = createProject('Coast', 'Find the ferry', 'puzzle')
test('suggest artwork from whole words in a new project', () => {
  assert.equal(suggestTheme('A ferry to the island').scene, 'coast')
  assert.equal(suggestTheme('Rooftop harvest. Grow bundles of herbs.').scene, 'forest')
  assert.equal(suggestTheme('An orbital station').scene, 'orbit')
  assert.equal(suggestTheme('Midtown city traffic').scene, 'city')
  assert.equal(suggestTheme('Begin a new season in an office').scene, 'hills')
  assert.deepEqual(
    themes.map((t) => t.scene),
    scenes,
  )
})
test('studio artwork is stable per name and palette, with no text in drawing commands', () => {
  const images = new Set()
  for (const t of themes) {
    const art = scenery('Beach', t.scene, t.accent)
    assert.deepEqual(art, scenery('Beach', t.scene, t.accent))
    assert.notDeepEqual(art, scenery('Market', t.scene, t.accent))
    assert.notDeepEqual(art, scenery('Beach', t.scene, '#115572'))
    images.add(JSON.stringify(art))
    for (const layer of scenery('<img src="">', t.scene, t.accent).pieces) {
      assert.match(layer.d, /^[MmhHVvQCqTcLaZl,.\d\s-]+$/)
      assert.match(layer.fill, /^#[0-9a-f]{6}$/i)
      assert.ok(layer.opacity >= 0 && layer.opacity <= 1)
    }
  }
  assert.equal(images.size, 5)
})
test('validate both picture focus settings and the project artwork in backups', () => {
  const focus = { x: 100, y: 0 }
  const data = {
    ...p,
    backdrop: 'orbit',
    coverFocus: focus,
    players: [{ ...defaultLook(p), launch: true, focus }],
  }
  const parse = (changed: object) => parseProject(JSON.stringify({ ...data, ...changed }))
  const copy = parse({})
  assert.deepEqual(copy.coverFocus, focus)
  assert.equal(copy.backdrop, 'orbit')
  assert.deepEqual(copy.players![0].focus, focus)
  assert.equal(objectPosition(undefined), '50% 50%')
  assert.equal(objectPosition({ x: 1e5, y: NaN }), '100% 50%')
  assert.match(playerShell('Sea', copy.players![0], ''), /object-position:100% 0%/)
  assert.throws(() => parse({ backdrop: 'unknown' }))
  for (const point of [{ x: 1.5, y: 20 }, { x: 100, y: -1 }, { x: 500, y: 20 }, { x: '75%', y: 0 }, 'top']) {
    assert.throws(() => parse({ coverFocus: point }))
    assert.throws(() => parse({ players: [{ ...data.players[0], focus: point }] }))
  }
})
test('studio themes are reversible and leave a custom cover and game data intact', () => {
  const result = localReply({
    message: 'Give my studio a forest theme',
    mode: 'Collaborator',
    project: p.name,
    game: p.game,
  })
  const plan = readPlan(result)
  assert.ok(plan)
  const { patch } = applyPlan({ ...p, cover: '/art/isles.webp' }, plan.actions)
  assert.equal(patch.backdrop, 'forest')
  assert.equal(patch.cover, undefined)
  assert.equal(patch.game, undefined)
  assert.ok(!readPlan({ reply: 'Try this', actions: [{ type: 'theme', backdrop: 'unknown' }] }))
  assert.deepEqual(readPlan({ reply: 'Try this', actions: [{ type: 'theme', backdrop: 'city' }] })?.actions, [
    { type: 'theme', backdrop: 'city' },
  ])
})
