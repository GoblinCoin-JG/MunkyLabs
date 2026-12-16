import { exercise } from './harness.mjs'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { harbor } from './fixtures/layout.ts'
await exercise(
  'files',
  harbor,
  async (h) => {
    const { page, click, load, saved, shot } = h
    const dialog = page.getByRole('dialog', { name: 'Project files' })
    const search = dialog.getByRole('searchbox')
    async function file(query) {
      await search.fill(query)
      await dialog.locator('.wf-row').click()
    }
    await click('Project files')
    await search.fill('unknown.ext')
    await dialog.getByText('No files match this search.').waitFor()
    await file('arch obj')
    const model = dialog.locator('canvas.cm-model')
    await model.waitFor()
    const original = await model.evaluate((c) => c.toDataURL())
    await model.press('ArrowLeft')
    await page.waitForFunction(
      (previous) => document.querySelector('.wf .cm-model').toDataURL() !== previous,
      original,
    )
    const [download] = await Promise.all([page.waitForEvent('download'), click('Download OBJ')])
    assert.equal(await readFile(await download.path(), 'utf8'), harbor.models[0].geometry)
    await shot('asset')
    await click('All files')
    assert.equal(await search.inputValue(), 'arch obj')
    await file('Whistle wav')
    await dialog.getByRole('img', { name: 'Sound waveform' }).waitFor()
    const [audio] = await Promise.all([page.waitForEvent('download'), click('Download WAV')])
    assert.equal((await readFile(await audio.path())).toString('base64'), harbor.sounds[0].audio.split(',')[1])
    await click('All files')
    await file('layout JSON')
    await click('Open editor')
    await page.getByLabel('3D object layout').waitFor()
    await click('Project files')
    await file('playtests')
    await click('Open playtest checks')
    assert.equal(await page.getByLabel('Check name').inputValue(), 'Open pier')
    await click('Close')
    await click('Idea canvas')
    let block = true
    await page.route('**/api/studio/workspaces', (r) =>
      r.request().method() === 'POST' && r.request().postDataJSON().action === 'save' && block
        ? r.fulfill({ status: 409, json: { error: 'Another writer updated this game.' } })
        : r.continue(),
    )
    await click('Add sticky note (N)')
    await page.getByLabel('Title', { exact: true }).fill('Keep my edits')
    await click('Save')
    const banner = page.locator('.save-issue')
    await banner.waitFor()
    await page.setViewportSize({ width: 390, height: 720 })
    await banner.getByText(/Another writer/).waitFor()
    await shot('save')
    assert.equal(
      (await load()).cards.some((c) => c.title === 'Keep my edits'),
      false,
    )
    await click('Review save')
    block = false
    await click('Retry save')
    await banner.waitFor({ state: 'hidden' })
    await saved()
    assert.ok((await load()).cards.some((c) => c.title === 'Keep my edits'))
    console.log(
      'Searched project files, rotated the model, verified exact OBJ and WAV downloads and opened both editors. Mobile save failure stayed visible until retry, retaining the browser edit.',
    )
  },
  {
    setup(p) {
      p.playtests = [
        { gameId: harbor.id, id: 'pier', name: 'Open pier', expect: { kind: 'render' }, steps: [{ frames: 12 }] },
      ]
    },
  },
)
