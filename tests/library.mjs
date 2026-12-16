import { exercise } from './harness.mjs'
import { arch, gem, ping, withGate, gateway } from './fixtures/media.ts'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const star =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
const obj = { name: 'Stone arch.obj', mimeType: 'text/plain', buffer: Buffer.from(arch) }
const glb = { name: 'Gem.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from(gem()) }
const wav = { name: 'Bell.wav', mimeType: 'audio/wav', buffer: Buffer.from(ping.split(',')[1], 'base64') }
const model = {
  ...withGate,
  code: withGate.code.replace("['text','Celadon Gate'", "['sprite','art1',48,48,22,22],['text','Celadon Gate'"),
}
await exercise(
  'library',
  null,
  async (h) => {
    const { page, nav, click, button, save, game, load, shot, requests, store, sample } = h
    const dialog = page.locator('dialog[open]')
    const input = (name) => dialog.getByLabel(name, { exact: true })
    async function upload(label, files) {
      const [picker] = await Promise.all([page.waitForEvent('filechooser'), click(label, dialog)])
      await picker.setFiles(files)
    }
    const choose = async (query) => {
      await click('Choose from this project', dialog)
      await input('Search project media').fill(query)
      assert.equal(await dialog.locator('.cm-options .cm-row').count(), 1)
    }
    const library = async () => {
      await nav('Art direction')
      await click('Model and sound library')
    }
    await library()
    await upload('Import model', [obj, glb])
    await input('Name for model1').fill('Stone gate')
    await input('Model tint').fill('#e8c78e')
    await upload('Import sound', wav)
    await input('Name for sound1').fill('Evening bell')
    await input('Clip volume').fill('32')
    await shot('library')
    await save('Save library', dialog)
    const concept = await load()
    assert.ok(concept.concept)
    assert.equal(concept.mediaLibrary.models.length, 2)
    assert.equal(concept.mediaLibrary.sounds[0].gain, 0.32)
    assert.equal(await game(), undefined)
    const shelf = (await store.list()).projects[0]
    const manifest = JSON.parse(await readFile(join(shelf.folder, 'project.json'), 'utf8'))
    assert.ok(!JSON.stringify(manifest).includes('data:audio/'))
    assert.ok(manifest.current.data.mediaLibrary.models[0].geometry.startsWith('assets/model-'))
    const notes = await readFile(
      join(shelf.folder, manifest.current.files.find((f) => f.path.endsWith('.md')).path),
      'utf8',
    )
    assert.match(notes, /Project library/)
    assert.match(notes, /Evening bell/)
    await page.reload()
    await click('Project files')
    await input('Find project files').fill('stone gate obj')
    await dialog.locator('.wf-row').click()
    await dialog.locator('canvas.cm-model').waitFor()
    await click('Close', dialog)
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: 'Search this project' }).fill('Evening bell')
    await page.locator('#mf-items').getByRole('option', { selected: true }).first().waitFor()
    await page.keyboard.press('Enter')
    await input('Name for sound1').waitFor()
    await click('Remove sound1', dialog)
    await click('Close', dialog)
    await click('Keep editing', dialog)
    await click('Close', dialog)
    await click('Discard', dialog)
    await click('Build game')
    await click('Models & sound')
    await choose('stone')
    await shot('model')
    await click('Add to selection', dialog)
    await choose('gem')
    await page.setViewportSize({ width: 320, height: 740 })
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Add to selection', dialog)
    assert.equal(await input('Name for model2').inputValue(), 'Gem')
    await choose('bell')
    await dialog.getByRole('img', { name: 'Sound waveform' }).waitFor()
    await click('Add to selection', dialog)
    await input('Clip volume').fill('60')
    await click('Use in next preview', dialog)
    await click('Game art')
    await input('Search project images').fill('Badge maker')
    await dialog.locator('.ct-art-grid button').filter({ hasText: 'Star' }).click()
    assert.equal(await input('Name for art1').inputValue(), 'Star')
    await click('Use in next preview', dialog)
    await page
      .locator('#custom-brief')
      .fill('Use both models and play the bell when the jewel turns. Show the badge.')
    await click('Generate preview')
    await button('Apply to game').waitFor()
    assert.equal(requests.length, 1)
    assert.doesNotMatch(JSON.stringify(requests), /data:image|data:audio|geometry|base64/)
    assert.deepEqual(requests[0].models, [
      { key: 'model1', title: 'Stone gate' },
      { key: 'model2', title: 'Gem' },
    ])
    assert.deepEqual(requests[0].sounds, [{ key: 'sound1', title: 'Evening bell' }])
    assert.deepEqual(requests[0].sprites, [{ key: 'art1', title: 'Star' }])
    await save('Apply to game')
    const current = await game()
    assert.equal(current.assets[0].image, star)
    assert.equal(current.sounds[0].gain, 0.6)
    assert.equal(current.models[0].geometry, concept.mediaLibrary.models[0].geometry)
    assert.equal((await load()).mediaLibrary.sounds[0].gain, 0.32)
    const files = (await store.list()).projects[0].files
    assert.equal(files.filter((f) => f.path.endsWith('.obj')).length, 2)
    assert.equal(files.filter((f) => f.path.endsWith('.wav')).length, 1)
    assert.equal(files.filter((f) => f.path.endsWith('.png')).length, 1)
    await library()
    await click('Remove model1', dialog)
    await save('Save library', dialog)
    assert.equal((await load()).mediaLibrary.models.length, 1)
    assert.deepEqual(await game(), current)
    await click('Current game')
    await click('Models & sound')
    await choose('gem')
    await input('Destination').selectOption('model1')
    await click('Replace model1', dialog)
    await input('Name for model1').fill('Twin crystals')
    await save('Save media', dialog)
    const replaced = await game()
    assert.equal(replaced.models[0].geometry, current.models[1].geometry)
    assert.equal(replaced.models[0].key, 'model1')
    assert.equal(replaced.code, current.code)
    assert.equal((await load()).mediaLibrary.models[0].title, 'Gem')
    assert.equal(requests.length, 1)
    assert.deepEqual(await game((await store.list()).projects[0].versions[0].id), current)
    await click('Project files')
    await input('Find project files').fill('Project library gem')
    const shared = dialog.locator('.wf-row')
    assert.equal(await shared.count(), 1)
    await shared.click()
    await dialog.locator('.wf-aliases summary').click()
    const names = await dialog.innerText()
    assert.match(names, /Twin crystals/)
    assert.match(names, /Gem \(model2\)/)
    await dialog.locator('canvas.cm-model').waitFor()
    await shot('uses')
    await click('All files', dialog)
    await click('Model and sound library', dialog)
    await dialog.locator('.cm-related summary').click()
    assert.match(await dialog.locator('.cm-related').innerText(), /Twin crystals/)
    await click('Close', dialog)
    await sample('library', replaced)
    console.log(
      'Concept library, asset files, search, backups, deduplicated reuse, local key replacement, cross-tool art, mobile and source preservation passed.',
    )
  },
  {
    brief: { name: 'Moonlit gardens', description: 'Collect glowing stones.' },
    setup(project) {
      project.cartridges = [
        {
          ...gateway,
          id: 'badge',
          kind: 'tool',
          title: 'Badge maker',
          assets: [{ key: 'art1', title: 'Star', image: star }],
        },
      ]
    },
    model: () => model,
  },
)
