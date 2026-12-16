import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { archiveProject, readBackup } from '../src/workspaces/archive.ts'
import { createConcept, gamePatch, currentGame } from '../src/model.ts'
import { harbor } from '../tests/fixtures/layout.ts'

const concept = createConcept('Harbor', 'Deliver a parcel.')
const project = { ...concept, ...gamePatch(concept, harbor) }
const entries = [
  { time: 17, label: 'Earlier' },
  { time: 16, label: 'Concept' },
]
const encode = () => archiveProject(project, entries, async (v) => (v.time === 16 ? concept : project))

test('full backup shares static data and preserves the active game, initial concept and named versions', async () => {
  const raw = await encode()
  const contents = JSON.parse(raw).contents
  assert.equal(contents.pool.filter((s: string) => s === harbor.code).length, 1)
  assert.equal(contents.pool.filter((s: string) => s === harbor.sounds![0].audio).length, 1)
  const imported = await readBackup(raw)
  assert.deepEqual(
    imported.versions.map(({ time, label }) => ({ time, label })),
    entries,
  )
  assert.deepEqual(currentGame(imported.project), currentGame(imported.versions[0].project))
  assert.equal(imported.versions[1].project.concept, true)
  assert.deepEqual(await readBackup(JSON.stringify(project)), { project: imported.project, versions: [] })
})

test('invalid history, cross-project entries and a single damaged byte cannot partially load', async () => {
  const data = JSON.parse(await encode())
  const rehash = () => {
    data.sha256 = createHash('sha256').update(JSON.stringify(data.contents)).digest('hex')
    return JSON.stringify(data)
  }
  const version = data.contents.versions[0]
  version.label = 'Damaged'
  await assert.rejects(readBackup(JSON.stringify(data)), /integrity/)
  version.data = JSON.stringify({ ...project, id: 'unrelated' })
  await assert.rejects(readBackup(rehash()), /another project/)
  version.data = JSON.stringify({ ...project, cards: [{ title: 'Broken card' }] })
  await assert.rejects(readBackup(rehash()), /cards/)
  version.data = JSON.stringify({ ...project, cover: { $munkyText: -1 } })
  await assert.rejects(readBackup(rehash()), /missing backup data/)
  version.time = -1
  await assert.rejects(readBackup(rehash()), /date or name/)
  await assert.rejects(
    archiveProject(project, [entries[0], entries[0]], async () => project),
    /same name/,
  )
  await assert.rejects(
    archiveProject(project, entries, async () => ({ ...project, id: 'unrelated' })),
    /another project/,
  )
})

test('a small archive with a large expansion is rejected before validating its contents', async () => {
  const data = JSON.parse(await encode())
  const ref = { $munkyText: data.contents.pool.push('y'.repeat(1024 * 1024)) - 1 }
  data.contents.current = JSON.stringify({ ...project, unknown: Array(101).fill(ref) })
  data.sha256 = createHash('sha256').update(JSON.stringify(data.contents)).digest('hex')
  await assert.rejects(readBackup(JSON.stringify(data)), /100 MB/)
})
