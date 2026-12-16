import assert from 'node:assert/strict'
import { test } from 'node:test'
import { joinStorage, partLength, storageIndex, storageParts } from '../src/workspaces/browserPool.ts'

test('small browser projects and existing saves keep their original structure', () => {
  const save = { id: 'garden', projects: [{ title: 'Market', image: 'x'.repeat(1000) }], versions: [] }
  const result = storageParts(save)
  assert.equal(result.header, save)
  assert.deepEqual(result.parts, [])
  assert.equal(storageIndex(result.header), undefined)
  assert.equal(storageIndex(null), undefined)
})

test('many snapshots share one copy of each asset without confusing literal markers or keys', () => {
  const media = 'data:audio/wav;base64,' + 'x'.repeat(1024 * 1024)
  const value = {
    ['\0munky/0']: '\0munky/1',
    labels: ['\0munky/', '\0munky/0', '\0munky/-1', '\0munky/01', 'plain', false, 3, null],
    history: Array.from({ length: 32 }, (_, i) => ({ time: i, media })),
  }
  const { header, parts } = storageParts(value)
  assert.equal(parts.length, 1)
  assert(parts[0].length < media.length + 4096)
  const index = storageIndex(header)
  assert(index)
  assert.deepEqual(joinStorage(index, parts), value)
})

test('multipart libraries preserve code units across splits and detect missing, short and trailing data', () => {
  const body = '🌱'.repeat(partLength / 2 + 8)
  const original = { label: 'a', body, tail: '葉'.repeat(1300) }
  const { header, parts } = storageParts(original)
  const index = storageIndex(header)
  assert(index)
  assert.equal(parts.length, 2)
  assert.equal(parts[0].length, partLength)
  assert.deepEqual(joinStorage(index, parts), original)
  for (const broken of [
    parts.slice(0, 1),
    [undefined, parts[1]],
    [parts[0].slice(1), parts[1]],
    [parts[0], parts[1].slice(1)],
    [parts[0], parts[1] + '!'],
  ]) {
    assert.throws(() => joinStorage(index, broken), /incomplete/)
  }
})

test('invalid indices, unknown references and unreadable JSON never become a fresh save', () => {
  const { header, parts } = storageParts({ art: 'a'.repeat(partLength) })
  const index = storageIndex(header)
  assert(index)
  for (const fault of [
    { lengths: [] },
    { lengths: [1, 0] },
    { lengths: [-1, 1] },
    { lengths: [0.1] },
    { parts: 0 },
    { parts: 500000 },
    { parts: '2' },
    { parts: 3 },
  ]) {
    assert.throws(() => storageIndex({ ...index, ...fault }), /incomplete/)
  }
  const damaged = (change: (s: string) => string) => joinStorage(index, [change(parts[0]), ...parts.slice(1)])
  assert.throws(() => damaged((s) => s.replace('munky/0', 'munky/1')), /incomplete/)
  assert.throws(() => damaged((s) => '!' + s.slice(1)), /incomplete/)
})
