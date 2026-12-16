import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile, unlink, writeFile } from 'node:fs/promises'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'

const checkDialog = (tab) => tab.getByRole('dialog', { name: 'Check project files' })
const workspace = async (h) => (await h.store.list()).projects[0]
function file(w, prefix) {
  const entry = w.files.find((f) => f.path.startsWith(prefix))
  assert.ok(entry)
  return join(w.folder, entry.path)
}
async function openFresh(h) {
  const tab = await h.browser.newPage({ viewport: { width: 1280, height: 820 } })
  tab.setDefaultTimeout(12000)
  await tab.goto(h.url)
  await tab.getByRole('heading', { name: 'Your projects' }).waitFor()
  await tab.getByRole('button', { name: /Juniper Market.*Open project/ }).click()
  await checkDialog(tab).waitFor()
  return tab
}

await exercise('health', farm, async (h) => {
  const { page, click, saved, shot, load } = h
  const project = await load()
  const w = await workspace(h)
  const index = await readFile(join(w.folder, 'project.json'))
  const source = file(w, 'src/game-')
  const data = file(w, 'src/data-crops-')
  const doc = file(w, 'docs/design-')
  const start = async () => {
    await click('Project files')
    await click('Check project files')
  }
  const dialog = checkDialog(page)
  await start()
  await dialog.getByText('All current files match').waitFor()
  await click('Return to project', dialog)
  await saved()
  await unlink(doc)
  await start()
  await click('Restore 1 file from exact matches', dialog)
  await dialog.getByText('All current files match').waitFor()
  await click('Return to project', dialog)
  await saved()
  await unlink(source)
  await unlink(data)
  await page.reload()
  await click('Review save')
  await click('Check project files')
  await dialog.getByText('Match · Saved player', { exact: true }).first().waitFor()
  await shot('match')
  await page.setViewportSize({ width: 320, height: 760 })
  assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  await shot('phone')
  await page.setViewportSize({ width: 1280, height: 820 })
  await click('Restore 2 files from exact matches', dialog)
  await dialog.getByText('All current files match').waitFor()
  await shot('restored')
  await click('Return to project', dialog)
  await saved()
  assert.deepEqual(await readFile(join(w.folder, 'project.json')), index)
  assert.deepEqual(await load(), project)
  await h.nav('Crop catalog')
  assert.equal(await page.getByLabel('Sale price row 1').inputValue(), '4')
  assert.equal((await h.store.list()).projects.length, 1)
  console.log(
    'Verified current files, rebuilt only the exact document and recovered a missing program and its price table from the saved player in the original workspace.',
  )
})

await exercise('backuprepair', farm, async (h) => {
  const original = await h.load()
  const w = await workspace(h)
  const files = ['src/game-', 'src/play-'].map((k) => file(w, k))
  for (const p of files) await unlink(p)
  const page = await openFresh(h)
  const dialog = checkDialog(page)
  await dialog.getByText('No match yet').first().waitFor()
  await h.shot('missing', page)
  const choose = (data) =>
    dialog.locator('input[type="file"]').setInputFiles({
      name: 'Garden.munky.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(data)),
    })
  await choose({ ...original, id: 'unrelated' })
  await dialog.getByRole('alert').filter({ hasText: 'another project' }).waitFor()
  await choose(original)
  await dialog.getByText('Match · Backup').first().waitFor()
  await h.shot('found', page)
  await h.click('Restore 2 files from exact matches', dialog)
  await dialog.getByText('All current files match').waitFor()
  await h.click('Open project', dialog)
  await page.locator('.project-pick').filter({ hasText: 'Juniper Market' }).waitFor()
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  assert.deepEqual(await h.load(), original)
  assert.equal((await workspace(h)).revision, w.revision)
  assert.equal((await h.store.list()).projects.length, 1)
  await page.close()
  console.log(
    'A clean browser profile recovered a missing game and its launcher using a matching backup. A different project was rejected. No extra folder or revision.',
  )
})

await exercise('restoreearlier', farm, async (h) => {
  const p = await h.load()
  const first = await workspace(h)
  const next = structuredClone(p)
  next.cartridges[0].code += '\n// later revision'
  const w = await h.store.request({
    action: 'save',
    id: first.id,
    revision: first.revision,
    project: next,
    previous: { label: 'Before market update', time: Date.now() },
  })
  const target = file(w, 'src/game-')
  await writeFile(target, '// user made a separate edit')
  const page = await openFresh(h)
  const dialog = checkDialog(page)
  await dialog.getByText('Changed on disk', { exact: false }).first().waitFor()
  assert.equal(await dialog.getByRole('button', { name: /from exact matches/ }).count(), 0)
  await h.click('Check version', dialog)
  await h.button('Download earlier project', dialog).waitFor()
  await h.shot('history', page)
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    h.click('Download earlier project', dialog),
  ])
  assert.deepEqual(JSON.parse(await readFile(await download.path(), 'utf8')), JSON.parse(JSON.stringify(p)))
  page.once('dialog', (d) => d.accept())
  await h.click('Restore in this folder', dialog)
  await page.locator('.project-pick').filter({ hasText: 'Juniper Market' }).waitFor()
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  assert.deepEqual(await h.load(), p)
  assert.equal(await readFile(target, 'utf8'), '// user made a separate edit')
  assert.equal((await workspace(h)).versions.length, 2)
  assert.equal((await h.store.list()).projects.length, 1)
  await page.close()
  console.log(
    'Left a manually changed source file untouched. Downloaded a verified earlier game from a clean profile and restored it in place with one safety checkpoint.',
  )
})
