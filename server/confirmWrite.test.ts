import { test } from 'node:test'
import assert from 'node:assert/strict'
import { confirmWrite, type Unconfirmed } from '../src/workspaces/confirmWrite.ts'
import { createConcept } from '../src/model.ts'
import type { Workspace } from '../src/workspaces/types.ts'

const base = createConcept('Sky fields', 'Pick a route.')
const { id } = base
const next = { ...base, description: 'Use the lower route.' }
const extra = { id: 'two', time: 2000, label: 'Rehearsal' }
const first = { id: 'one', time: 1000, label: 'First' }
const prior: Workspace = {
  id,
  name: base.name,
  kind: base.game.kind,
  updated: 1000,
  folder: 'sky',
  revision: 'old',
  files: [],
  versions: [first],
}
const saved = { ...prior, revision: 'new', versions: [extra, first] }
const attempt: Unconfirmed = {
  before: base,
  sent: {
    action: 'save',
    id,
    project: next,
    revision: 'old',
    previous: { time: extra.time, label: ' Rehearsal ' },
  },
}

test('confirmation requires matching head and exact previous contents at the same revision', async () => {
  const seen: (string | undefined)[] = []
  const match = await confirmWrite(attempt, prior, async (version) => {
    seen.push(version)
    return { workspace: saved, project: structuredClone(version ? base : next) }
  })
  assert.deepEqual(seen, [undefined, extra.id])
  assert.equal(match?.project, next)
  assert.equal(match?.workspace, saved)
  for (const { current, backup, versionRevision } of [
    { current: base, backup: base, versionRevision: 'new' },
    { current: next, backup: next, versionRevision: 'new' },
    { current: next, backup: base, versionRevision: 'changed' },
  ]) {
    const result = await confirmWrite(attempt, prior, async (v) => ({
      workspace: v ? { ...saved, revision: versionRevision } : saved,
      project: v ? backup : current,
    }))
    assert.equal(result, undefined)
  }
})

test('a stale base, another writer or an altered version list cannot be silently accepted', async () => {
  for (const workspace of [
    { ...saved, revision: 'old' },
    { ...saved, archived: true },
    { ...saved, id: 'other' },
    { ...saved, versions: [first] },
    { ...saved, versions: [extra, { ...first, id: 'other' }] },
    { ...saved, versions: [extra, { ...first, label: 'Edited entry' }] },
    { ...saved, versions: [first, { ...extra, time: 2001 }] },
    { ...saved, versions: [first, { ...extra, label: 'New name' }] },
    { ...saved, versions: [extra, first, { ...extra, id: 'three' }] },
  ]) {
    const match = await confirmWrite(attempt, prior, async (v) => ({ workspace, project: v ? base : next }))
    assert.equal(match, undefined)
  }
  const unused = async () => {
    throw Error('Should not read')
  }
  assert.equal(await confirmWrite(attempt, { ...prior, revision: 'now' }, unused), undefined)
  assert.equal(await confirmWrite({ ...attempt, before: undefined }, prior, unused), undefined)
})
test('a named version uses its own data and keeps the unchanged project as the clean object', async () => {
  const version: Unconfirmed = {
    before: base,
    sent: { action: 'saveVersion', label: extra.label, time: extra.time, revision: 'old', id, project: next },
  }
  const read = async (v?: string) => ({ workspace: saved, project: structuredClone(v ? next : base) })
  assert.equal((await confirmWrite(version, prior, read))?.project, base)
  assert.equal(await confirmWrite(version, prior, async () => ({ workspace: saved, project: base })), undefined)
  assert.equal(await confirmWrite({ ...version, before: undefined }, prior, read), undefined)
})
test('a missing acknowledgement for a first write can be matched without a pre-existing workspace', async () => {
  const sent = { action: 'save' as const, id, revision: null, project: base }
  const workspace = { ...saved, versions: [] }
  assert.equal(
    (await confirmWrite({ sent }, undefined, async () => ({ workspace, project: structuredClone(base) })))
      ?.project,
    base,
  )
  assert.equal(
    await confirmWrite({ sent }, undefined, async () => ({ workspace: saved, project: base })),
    undefined,
  )
  await assert.rejects(
    confirmWrite({ sent }, undefined, async () => {
      throw Error('Read unavailable')
    }),
    /Read unavailable/,
  )
})
