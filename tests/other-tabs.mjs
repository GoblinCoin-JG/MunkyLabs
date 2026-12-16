import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
import { readBackup } from '../src/workspaces/archive.ts'

await exercise('othertabs', farm, async (h) => {
  const { context, page, click, button, shot, load, store, saved } = h
  const other = await context.newPage()
  await other.goto(h.url)
  await other.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  async function note(tab, title) {
    await click('Add sticky note (N)', tab)
    await tab.getByLabel('Title', { exact: true }).fill(title)
    await click('Save', tab)
    await tab.getByText(title, { exact: true }).first().waitFor()
    if (tab === page) await saved()
    else await button('Review save', tab).waitFor()
  }
  await note(page, 'Main market')
  await note(other, 'Local orchard')
  await click('Project files')
  const history = page.getByRole('dialog', { name: 'Project history' })
  const pending = page.locator('.wf-pending')
  await pending.getByText(/Local orchard/).waitFor()
  const open = await load()

  let started, release
  const saving = new Promise((resolve) => {
    started = resolve
  })
  const resume = new Promise((resolve) => {
    release = resolve
  })
  let held = false
  await page.route('**/api/studio/workspaces', async (route) => {
    const req = route.request()
    if (!held && req.method() === 'POST' && req.postDataJSON().action === 'saveVersion') {
      held = true
      started(true)
      await resume
    }
    await route.continue()
  })
  await click('Keep in history', pending)
  const timer = AbortSignal.timeout(12000)
  await Promise.race([
    saving,
    new Promise((_, reject) => timer.addEventListener('abort', () => reject(Error('No browser history save.')))),
  ])
  try {
    await note(other, 'Newer orchard idea')
  } finally {
    release(true)
  }
  await history.waitFor()
  await click('Close', history)
  await saved()
  assert.deepEqual(await load(), open)
  await other.close()
  await note(page, 'More market ideas')
  const latest = await load()
  await page.reload()
  await saved()
  await click('Project files')
  await pending.getByText(/Newer orchard idea/).waitFor()
  await shot('recovered')
  const [download] = await Promise.all([page.waitForEvent('download'), click('Download edits', pending)])
  const backup = await readBackup(await readFile(await download.path(), 'utf8'))
  const names = (p) => p.cards.map((c) => c.title)
  assert.ok(names(backup.project).includes('Newer orchard idea'))
  assert.ok(!names(backup.project).includes('More market ideas'))
  assert.deepEqual(await load(), latest)
  await click('Keep in history', pending)
  await history.waitFor()
  await shot('history')
  await click('Close', history)
  await saved()
  assert.deepEqual(await load(), latest)
  const library = (await store.list()).projects
  assert.equal(library.length, 1)
  const versions = library[0].versions
  assert.equal(versions.length, 2)
  assert.ok(versions.every((v) => v.label === 'Recovered browser edits'))
  assert.ok(names(await load(versions[0].id)).includes('Newer orchard idea'))
  assert.ok(!names(await load(versions[1].id)).includes('Newer orchard idea'))
  assert.ok(names(await load(versions[1].id)).includes('Local orchard'))
  await click('Project files')
  await page.getByRole('dialog', { name: 'Project files' }).waitFor()
  assert.equal(await pending.count(), 0)
  console.log(
    'Kept a snapshot while the original tab edited again. Recovered the newer edits after closing that tab and reloading the active writer. Verified two distinct checkpoints, a private backup, one workspace and its unchanged current game.',
  )
})
