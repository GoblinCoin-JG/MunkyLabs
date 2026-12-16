import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readStaging, mediaVersion, includesSelection, stagingTarget } from '../src/custom/staging.ts'
import { ping } from '../tests/fixtures/media.ts'
const target = stagingTarget('project', undefined, 'game')
const sounds = [{ key: 'sound1', title: 'Chime', gain: 0.4, audio: ping }]
test('Staged files are checked, scoped to one project and stripped of reference images', () => {
  const raw = {
    target,
    source: mediaVersion(),
    media: { sounds },
    image: 'private',
    prompt: 'private',
    assets: [],
  }
  assert.deepEqual(readStaging(raw, target), { target, source: raw.source, assets: [], media: { sounds } })
  for (const other of [
    stagingTarget('other', undefined, 'game'),
    stagingTarget('project', 'game'),
    stagingTarget('project', undefined, 'earlier'),
  ]) {
    assert.notEqual(other, target)
    assert.equal(readStaging(raw, other), undefined)
  }
  for (const patch of [
    { media: { sounds: [{ ...sounds[0], gain: 4 }] } },
    { media: null },
    { assets: [{ key: 'art1', image: 'broken' }] },
    { source: 12 },
  ]) {
    assert.equal(readStaging({ ...raw, ...patch }, target), undefined)
  }
  assert.equal(includesSelection({ sounds }, raw), true)
  assert.equal(includesSelection({}, raw), false)
  assert.equal(includesSelection({}, { media: {} }), true)
  assert.equal(includesSelection({ sounds }, { media: {} }), false)
  assert.notEqual(mediaVersion({ sounds }), mediaVersion())
})
