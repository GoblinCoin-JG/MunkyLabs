import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createConcept } from '../src/model.ts'
import { browserChanges, addVersions, withoutBrowserProject } from '../src/workspaces/browserChanges.ts'
import type { Studio } from '../src/workspaces/storage.ts'

function fixture() {
  const main = createConcept('Hill gardens', 'Fill four baskets.')
  const second = createConcept('Port', 'Reach the pier.')
  const before: Studio = {
    id: main.id,
    projects: [main, second],
    profile: { name: 'Player', initials: 'P' },
    versions: [],
  }
  return {
    before,
    main,
    second,
    shared: structuredClone(before),
    tab: { ...before, projects: [...before.projects] },
  }
}

test('independent browser tabs preserve unknown projects, earlier versions, edits and profile', () => {
  const { main, second, shared, before, tab } = fixture()
  shared.projects[0].name = 'Cliff gardens'
  shared.projects.push(createConcept('Later project', ''))
  shared.versions = [{ label: 'Later save', time: 10, project: main }]
  shared.profile = { name: 'Creator', initials: 'C' }
  tab.projects[1] = { ...second, name: 'Pearl pier' }
  tab.versions = [{ label: 'Second save', time: 12, project: second }]
  const { saved, conflicts } = browserChanges(before, tab, shared, new Map())
  assert(!conflicts.size)
  assert.deepEqual(
    saved.projects.map((p) => p.name),
    ['Cliff gardens', 'Pearl pier', 'Later project'],
  )
  assert.equal(saved.profile.name, 'Creator')
  assert.deepEqual(
    saved.versions?.map((v) => v.label),
    ['Second save', 'Later save'],
  )
  assert.equal(shared.projects[1].name, 'Port')
})
test('a pending browser review keeps the original ancestor across later edits', () => {
  const { main, shared, before, tab } = fixture()
  shared.projects[0].name = 'Other tab'
  tab.projects[0] = { ...main, name: 'Local edit' }
  const write = browserChanges(before, tab, shared, new Map())
  assert.equal(write.conflicts.get(main.id)?.base?.name, main.name)
  assert.equal(write.saved.projects[0].name, 'Other tab')
  const next = { ...tab, projects: [{ ...tab.projects[0], description: 'New description' }, tab.projects[1]] }
  const again = browserChanges(tab, next, write.saved, write.conflicts)
  assert.deepEqual(again.conflicts.get(main.id)?.base, main)
  assert.equal(again.saved.projects[0].description, main.description)
  const same = browserChanges(next, next, { ...shared, projects: structuredClone(next.projects) }, again.conflicts)
  assert.equal(same.conflicts.size, 0)
})
test('a removed project cannot reappear by switching tabs or adding a version', () => {
  const { main, shared, before, tab } = fixture()
  const deleted = withoutBrowserProject(shared, main.id)
  assert.equal(browserChanges(before, tab, deleted, new Map()).saved.projects.length, 1)
  tab.versions = [{ label: 'Local edit', time: 10, project: main }]
  const result = browserChanges(before, tab, deleted, new Map())
  assert.equal(result.saved.projects.length, 1)
  assert.equal(result.saved.versions?.length, 0)
  assert.equal(result.conflicts.get(main.id)?.removed, true)
})
test('version keys with matching names and times preserve distinct snapshots and deduplicate retries', () => {
  const { main } = fixture()
  const first = { time: 50, label: 'Work', project: main }
  const incoming = { ...first, project: { ...main, name: 'New work' } }
  const saved = addVersions([first], [incoming, structuredClone(first)])
  assert.deepEqual(
    saved.map((v) => v.time),
    [51, 50],
  )
  assert.equal(addVersions(saved, [incoming]).length, 2)
  assert.equal(saved[0].project.name, 'New work')
})
test('version deletion is limited to a matching snapshot and leaves neighboring versions alone', () => {
  const { main, shared, before, tab } = fixture()
  const checkpoint = { time: 50, label: 'Work', project: main }
  const newer = { ...checkpoint, project: { ...main, name: 'Overlapping' } }
  before.versions = [checkpoint]
  tab.versions = []
  shared.versions = [newer]
  assert.deepEqual(browserChanges(before, tab, shared, new Map()).saved.versions, [newer])
  shared.versions = [checkpoint, { ...checkpoint, time: 51 }]
  assert.deepEqual(browserChanges(before, tab, shared, new Map()).saved.versions, [shared.versions[1]])
})
test('a browser fallback preserves the disk ancestor until reconnection', () => {
  const { main, second, shared, before, tab } = fixture()
  shared.synced = { [main.id]: 'a', [second.id]: 'b' }
  tab.projects[0] = { ...main, name: 'New game' }
  const first = browserChanges(before, tab, shared, new Map())
  assert.deepEqual(first.saved.synced, { [second.id]: 'b' })
  assert.deepEqual(first.saved.basedOn, { [main.id]: 'a' })
  const next = { ...tab, projects: [{ ...main, name: 'Updated again' }, second] }
  const retry = browserChanges(tab, next, first.saved, new Map())
  assert.deepEqual(retry.saved.ancestors?.[main.id], main)
  assert.equal(retry.saved.projects[0].name, 'Updated again')
  assert(!retry.conflicts.size)
})
