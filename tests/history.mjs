import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/layout.ts'
import { currentGame, createConcept, section } from '../src/model.ts'
import { readBackup } from '../src/workspaces/archive.ts'

let archive, original
async function select({ page, click }, buffer) {
  await page.locator('.project-pick').click()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), click('Import')])
  await chooser.setFiles({ name: 'Old pier.munky.history.json', mimeType: 'application/json', buffer })
}
await exercise('history', harbor, async (h) => {
  const { page, click, store, project, shot, saved } = h
  const earlier = structuredClone(project)
  const game = currentGame(earlier)
  game.systems[0].value[0].x = 1
  earlier.sections.push({ ...section('Arrival', 'Rest beside the arch.'), locked: true })
  let workspace = (await store.list()).projects[0]
  for (const [p, label, time] of [
    [{ ...createConcept('Old pier', 'A short walk.'), id: project.id }, 'First sketch', 1100000000000],
    [earlier, 'Long route', 1200000000000],
  ]) {
    workspace = await store.request({
      action: 'saveVersion',
      id: project.id,
      revision: workspace.revision,
      project: p,
      time,
      label,
    })
  }
  await page.reload()
  await click('Project history')
  const row = page.locator('.version-entry').filter({ hasText: 'Long route' })
  await click('Compare', row)
  const dialog = page.getByRole('dialog', { name: 'Compare version' })
  await dialog.getByText('Read saved design decisions').click()
  await dialog.getByText('Rest beside the arch.').waitFor()
  await shot('compare')
  await click('Play saved version', dialog)
  const frame = page.frameLocator('iframe[title="Saved game preview"]')
  await frame.locator('#score').filter({ hasText: '0 / 6' }).waitFor()
  await frame.locator('canvas').click()
  await frame.locator('#score').filter({ hasText: '1 / 6' }).waitFor()
  await shot('playing')
  await click('Back to history', dialog)
  assert.deepEqual((await store.list()).projects, [workspace])
  await click('Close')
  await click('Export')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.export-list button').filter({ hasText: 'Full backup' }).click(),
  ])
  archive = await readFile(await download.path())
  original = await readBackup(archive.toString())
  assert.equal(original.versions.length, 2)
  assert.equal(currentGame(original.project).systems[0].value[0].x, -2)
  assert.equal(currentGame(original.versions[0].project).systems[0].value[0].x, 1)
  await select(h, archive)
  await click('Open existing project')
  await saved()
  assert.deepEqual((await store.list()).projects, [workspace])
  console.log(
    'Inspected and played history, exported two versions and reopened a matching project with no duplicate or disk write.',
  )
})
await exercise('transfer', undefined, async (h) => {
  const { page, click, store, shot, saved } = h
  const damaged = JSON.parse(archive.toString())
  damaged.contents.versions[0].label = 'Edited'
  await select(h, Buffer.from(JSON.stringify(damaged)))
  await page
    .getByRole('alert')
    .filter({ hasText: /integrity/ })
    .waitFor()
  assert.equal((await store.list()).projects.length, 1)
  await click('Close')
  await select(h, archive)
  await page.getByText(/Verified backup/).click()
  await shot('import')
  await click('Import project')
  await page.locator('.project-pick').filter({ hasText: harbor.title }).waitFor()
  await saved()
  const list = (await store.list()).projects
  assert.equal(list.length, 2)
  const workspace = list.find((w) => w.name === harbor.title)
  assert.notEqual(workspace.id, original.project.id)
  assert.deepEqual(
    workspace.versions.map((v) => v.label),
    ['Long route', 'First sketch'],
  )
  const load = async (version) => (await store.request({ action: 'load', id: workspace.id, version })).project
  assert.deepEqual(await load(), { ...original.project, id: workspace.id })
  for (const [i, v] of workspace.versions.entries())
    assert.deepEqual(await load(v.id), { ...original.versions[i].project, id: workspace.id })
  await page.reload()
  await page.setViewportSize({ width: 375, height: 720 })
  await click('Toggle sidebar')
  await click('Project history', page.locator('.nav-buttons'))
  await click('Compare', page.locator('.version-entry').filter({ hasText: 'First sketch' }))
  await page.getByText('Selected version').waitFor()
  assert.equal(
    await page.getByRole('dialog', { name: 'Compare version' }).evaluate((el) => el.scrollWidth <= el.clientWidth),
    true,
  )
  await shot('mobile')
  const pending = Promise.withResolvers()
  const release = Promise.withResolvers()
  let attempts = 0
  await page.route('**/api/studio/workspaces', async (route) => {
    const req = route.request()
    if (req.method() === 'POST' && req.postDataJSON()?.action === 'restore') {
      attempts++
      pending.resolve()
      await release.promise
    }
    await route.continue()
  })
  page.once('dialog', (d) => d.accept())
  await click('Restore version')
  await pending.promise
  try {
    const waiting = page.getByText('Restoring version…', { exact: true })
    await waiting.waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await waiting.isVisible(), true)
    assert.equal(await waiting.evaluate((el) => el.closest('dialog').matches(':modal')), true)
    assert.equal(attempts, 1)
  } finally {
    release.resolve()
  }
  await page.locator('.bc-note').getByText('A short walk.', { exact: true }).waitFor()
  await page.locator('.project-pick').filter({ hasText: 'Old pier' }).waitFor({ state: 'attached' })
  await saved()
  const restored = (await store.list()).projects.find((w) => w.id === workspace.id)
  assert.equal(restored.versions[0].label, 'Before restore')
  assert.equal((await load()).concept, true)
  assert.equal(currentGame(await load(restored.versions[0].id)).code, harbor.code)
  console.log(
    'Rejected a damaged file, transferred complete history and media between isolated libraries, restored a concept on a phone viewport, and kept the outgoing game.',
  )
})
