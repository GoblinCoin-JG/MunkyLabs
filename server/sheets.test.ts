import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readSheet, clipFrame, frameRect, paintSprite, type SpriteClip } from '../src/engine/cartridge/sheets.ts'
import { readAssets } from '../src/engine/cartridge/assets.ts'
import { readCartridge, parseSpriteMetadata } from '../src/ai/cartridge.ts'
import { reviseSystem } from '../src/engine/cartridge/systems.ts'
import { withSystem, systemDiff } from '../src/workshop/systems.ts'
import { game2d } from '../tests/fixtures/stage.ts'
import { gallery } from '../src/art/gallery.ts'
import { createConcept, gamePatch } from '../src/model.ts'

const clip: SpriteClip = { name: 'Wave', from: 2, to: 5, fps: 12, mode: 'loop' }
const sheet = { columns: 3, rows: 2, clips: [clip] }
const art = { ...game2d.assets![0], sheet }
test('sheet playback uses simulation seconds and one-based frame numbers', () => {
  const sample = (mode: SpriteClip['mode']) =>
    Array.from({ length: 9 }, (_, i) => clipFrame({ ...clip, mode }, i / 12))
  assert.deepEqual(sample('loop'), [2, 3, 4, 5, 2, 3, 4, 5, 2])
  assert.deepEqual(sample('bounce'), [2, 3, 4, 5, 4, 3, 2, 3, 4])
  assert.deepEqual(sample('once'), [2, 3, 4, 5, 5, 5, 5, 5, 5])
  assert.equal(clipFrame(clip, -3), 2)
  assert.equal(clipFrame({ ...clip, mode: 'bounce', to: 2 }, 100), 2)
  assert.equal(
    clipFrame(
      { ...clip, fps: 60 },
      Array(60)
        .fill(1 / 60)
        .reduce((s, v) => s + v),
    ),
    2,
  )
  assert.deepEqual(frameRect(11, 13, sheet, 1), [0, 0, 3, 6])
  assert.deepEqual(frameRect(11, 13, sheet, 6), [7, 6, 4, 7])
  const areas = Array.from({ length: 6 }, (_, i) => frameRect(11, 13, sheet, i + 1)).map(([, , w, h]) => w * h)
  assert.equal(
    areas.reduce((a, b) => a + b),
    11 * 13,
  )
})
test('sheets bound the grid and every named clip to the selected image', () => {
  assert.deepEqual(readSheet(sheet, 3, 2), sheet)
  assert.equal(readSheet(sheet, 2, 2), undefined)
  assert.equal(readSheet(sheet, 6, 1), undefined)
  for (const patch of [
    { columns: 0 },
    { columns: 33 },
    { columns: 1.5 },
    { rows: 32, columns: 9 },
    { clips: [] },
    { clips: [clip, { ...clip, name: 'wave' }] },
    { clips: Array.from({ length: 9 }, (_, i) => ({ ...clip, name: 'clip' + i })) },
  ]) {
    assert.equal(readSheet({ ...sheet, ...patch }), undefined)
  }
  for (const patch of [
    { name: ' hello ' },
    { name: 'x'.repeat(33) },
    { name: '\n' },
    { from: 0 },
    { from: 6 },
    { to: 7 },
    { fps: 0 },
    { fps: 60.1 },
    { mode: 'reverse' },
  ]) {
    assert.equal(readSheet({ ...sheet, clips: [{ ...clip, ...patch }] }), undefined)
  }
  assert.deepEqual(readAssets([art]), [art])
  assert.equal(readAssets([{ ...art, sheet: {} }]), undefined)
  const sanitized = parseSpriteMetadata([
    { ...art, sheet: { ...sheet, secret: 'not sent', clips: [{ ...clip, source: 'no' }] } },
  ])
  assert.deepEqual(sanitized, [{ key: art.key, title: art.title, sheet }])
  assert.equal(parseSpriteMetadata([{ ...art, sheet: { clips: [] } }]), undefined)
})
test('layers use only clips available on their own artwork and review the change', () => {
  const game = { ...game2d, assets: [art] }
  const stage = game.systems![0]
  if (stage.kind !== 'stage') throw Error()
  const withClip = (clip: string) =>
    reviseSystem(
      stage,
      stage.value.map((r) => (r.shape === 'art1' ? { ...r, clip } : r)),
    )
  const after = withClip('Wave')
  const updated = withSystem(game, stage, after)
  assert.deepEqual(readCartridge(updated)?.systems, updated.systems)
  assert.match(systemDiff(stage, after).join(' '), /Animation.*Wave/)
  assert.throws(() => withSystem(game, stage, withClip('missing')), /animation/)
  assert.throws(() => withSystem(game2d, stage, after), /animation/)
  assert.equal(readCartridge({ ...updated, assets: game2d.assets }), undefined)
  assert.equal(readCartridge({ ...updated, assets: [] }), undefined)
  const p = createConcept(game.title, 'check')
  const library = { ...p, ...gamePatch(p, updated), cover: art.image }
  assert.deepEqual(gallery(library, undefined, true).find((x) => x.sheet)?.sheet, sheet)
  assert.equal(gallery(library).filter((x) => x.image === art.image).length, 1)
})
test('sprite commands reject unsupported clips, select frame rectangles and keep stills intact', () => {
  const draws: unknown[][] = []
  const context = { drawImage: (...args: unknown[]) => draws.push(args) } as unknown as CanvasRenderingContext2D
  const bitmap = { width: 60, height: 80 } as ImageBitmap
  const item = { bitmap, width: 20, height: 40, sheet }
  paintSprite(context, item, 80, 160, 0, '')
  paintSprite(context, item, 80, 160, 2 / 12, 'Wave')
  paintSprite(context, { ...item, sheet: undefined }, 80, 160, 0, undefined)
  assert.deepEqual(draws[0], [bitmap, 20, 0, 20, 40, -40, -80, 80, 160])
  assert.deepEqual(draws[1], [bitmap, 0, 40, 20, 40, -40, -80, 80, 160])
  assert.deepEqual(draws[2], [bitmap, -40, -80, 80, 160])
  assert.throws(() => paintSprite(context, item, 80, 160, 0, 'unknown'), /Unknown animation/)
  assert.throws(() => paintSprite(context, item, 80, 160, 0, {}), /animation name/)
})
