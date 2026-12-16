import { archiveProject, readBackup } from '../src/workspaces/archive.ts'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { createConcept } from '../src/model.ts'

await exercise('confirm-write', undefined, async ({ page, click, button, store, saved, shot }) => {
  const attempts = []
  let interrupt = ''
  const list = async () => (await store.list()).projects
  const initial = (await list())[0]
  const lookup = async () => (await list()).find((p) => p.name === 'Cloud garden')
  const current = async (w) => (await store.request({ action: 'load', id: w.id })).project
  await page.route('**/api/studio/workspaces', async (route) => {
    const req = route.request()
    const action = req.method() === 'POST' && req.postDataJSON()?.action
    if (action !== 'save' && action !== 'saveVersion') return route.continue()
    attempts.push(action)
    if (!interrupt) return route.continue()
    const stage = interrupt
    interrupt = ''
    if (stage === 'after') {
      const accepted = await route.fetch()
      assert.equal(accepted.status(), 200)
    }
    await route.fulfill({ status: 503, json: { error: 'Missing confirmation.' } })
  })
  const issue = () => button('Review save').waitFor()
  const retry = async (changed = false) => {
    await click('Review save')
    await click('Retry save')
    if (changed) return button('Combine edits').waitFor()
    await saved()
    await click('Close')
  }
  const edit = async (description, kind) => {
    await click('Studio settings')
    const dialog = page.getByRole('dialog', { name: 'Studio settings' })
    await dialog.getByLabel('Game concept').fill(description)
    if (kind) await dialog.getByLabel('Current game').selectOption(kind)
    await click('Save changes', dialog)
    await dialog.waitFor({ state: 'hidden' })
  }
  const add = async (name) => {
    await page.locator('.project-pick').click()
    const [picker] = await Promise.all([page.waitForEvent('filechooser'), click('Import')])
    const p = createConcept(name, 'Cultivate floating gardens.')
    await picker.setFiles({
      name: 'garden.munky.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(p)),
    })
    await page.locator('.project-pick').filter({ hasText: name }).waitFor()
    await issue()
  }
  interrupt = 'before'
  await add('Hill garden')
  assert.deepEqual(await list(), [initial])
  await retry()
  assert.deepEqual(attempts, ['save', 'save'])
  const hill = (await list()).find((w) => w.name === 'Hill garden')
  assert(hill)

  interrupt = 'after'
  await add('Cloud garden')
  const first = await lookup()
  await retry()
  assert.equal(attempts.length, 3)
  assert.deepEqual(await lookup(), first)

  interrupt = 'after'
  await edit('Rotate the planters.', 'puzzle')
  await issue()
  const changed = await lookup()
  assert.deepEqual(
    changed.versions.map((v) => v.label),
    ['Before first game'],
  )
  await retry()
  assert.equal(attempts.length, 4)
  assert.deepEqual(await lookup(), changed)
  assert.equal((await current(changed)).game.kind, 'puzzle')
  const old = await store.request({ action: 'load', id: changed.id, version: changed.versions[0].id })
  assert.equal(old.project.concept, true)

  interrupt = 'after'
  await click('Project history')
  await page.getByLabel('Version name').fill('Cloud fields')
  await click('Save version')
  await click('Close')
  await issue()
  const named = await lookup()
  assert.equal(named.versions.length, 2)
  await retry()
  assert.equal(attempts.length, 5)
  assert.deepEqual(await lookup(), named)
  console.log(
    'Retried a missed create. Accepted exact read-backs of a successful create, a game switch with its checkpoint and a named version. No repeated disk writes.',
  )

  interrupt = 'after'
  await edit('Put the blue planter first.')
  await issue()
  await edit('Put the orange planter first.')
  await saved()
  const local = await lookup()
  assert.equal((await current(local)).description, 'Put the orange planter first.')
  assert.equal(attempts.length, 7)

  interrupt = 'after'
  await edit('Leave room for more seeds.')
  await issue()
  const record = await lookup()
  const intervening = await store.request({
    action: 'save',
    id: record.id,
    revision: record.revision,
    project: { ...(await current(record)), description: 'An independent edit.' },
  })
  await retry(true)
  await shot('review')
  assert.deepEqual(await lookup(), intervening)
  assert.equal((await current(intervening)).description, 'An independent edit.')
  assert.equal((await list()).length, 3)
  for (const expected of [initial, hill])
    assert.deepEqual(
      (await list()).find((w) => w.id === expected.id),
      expected,
    )
  console.log(
    'Later local edits stayed dirty. An intervening edit triggered review and left every project intact.',
  )
})

await exercise('history-write', undefined, async ({ page, click, button, store, saved, shot }) => {
  const project = createConcept('River pearl workshop', 'Dry the painted beads.')
  const versions = Array.from({ length: 7 }, (_, i) => ({ label: 'Stage ' + (i + 1), time: 1300000000000 + i }))
  const json = await archiveProject(project, versions, async ({ label }) => ({
    ...project,
    description: 'Work at ' + label,
  }))
  let next = 0
  const third = Promise.withResolvers()
  const fourth = Promise.withResolvers()
  const lookup = async () => (await store.list()).projects.find((w) => w.name === project.name)
  await page.route('**/api/studio/workspaces', async (route) => {
    const req = route.request()
    if (req.method() === 'POST' && req.postDataJSON().action === 'saveVersion') {
      next++
      if (next === 3) {
        await third.promise
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        return route.fulfill({ status: 503, json: { error: 'The reply did not arrive.' } })
      }
      if (next === 4) await fourth.promise
    }
    await route.continue()
  })
  await page.locator('.project-pick').click()
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), click('Import')])
  await picker.setFiles({
    name: 'pearl.munky.history.json',
    mimeType: 'application/json',
    buffer: Buffer.from(json),
  })
  await page.getByText(/Verified backup/).waitFor()
  await click('Import project')
  const meter = page.getByRole('progressbar', { name: 'Saved versions on disk' })
  const check = async (n) => {
    await page.getByText(n + ' of 7 on disk', { exact: true }).waitFor()
    assert.equal(await meter.getAttribute('max'), '7')
    assert.equal(await meter.getAttribute('value'), String(n))
    assert.equal((await lookup()).versions.length, n)
  }
  try {
    await check(2)
    await shot('initial')
    await page.setViewportSize({ width: 320, height: 665 })
    await check(2)
    const box = await meter.boundingBox()
    assert.ok(box && box.x >= 0 && box.width > 220 && box.x + box.width <= 320)
    await shot('phone')
    third.resolve()
    await button('Review save').waitFor()
    await meter.waitFor({ state: 'hidden' })
    await click('Review save')
    await click('Retry save')
    await check(3)
    await shot('retry')
    await click('Close')
    await check(3)
    fourth.resolve()
    await saved()
    await meter.waitFor({ state: 'detached' })
  } finally {
    third.resolve()
    fourth.resolve()
  }
  assert.equal(next, 7)
  assert.equal((await lookup()).versions.length, 7)
  await page.setViewportSize({ width: 1280, height: 800 })
  await click('Export')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.export-list button').filter({ hasText: 'Full backup' }).click(),
  ])
  const backup = await readBackup(await readFile(await file.path(), 'utf8'))
  assert.equal(backup.versions.length, 7)
  for (const v of backup.versions) assert.equal(v.project.description, 'Work at ' + v.label)
  console.log(
    'Progress matched the disk at 2/7 on desktop and phone. Retry resumed at 3/7 in Project files. All seven versions exported exactly once.',
  )
})
