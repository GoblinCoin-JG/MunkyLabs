import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { exercise } from './harness.mjs'
import { arch, ping, gem, gateway, withGate } from './fixtures/media.ts'
import { parseProject } from '../src/ai/backup.ts'
import { currentGame } from '../src/model.ts'

const obj = { name: 'Arch.obj', mimeType: 'text/plain', buffer: Buffer.from(arch) }
const glb = { name: 'Gem.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from(gem()) }
const bell = { name: 'Bell.wav', mimeType: 'audio/wav', buffer: Buffer.from(ping.split(',')[1], 'base64') }
// Observe only this page's own Web Audio graph. Measure actual samples from the
// game output. Do not request device or system audio access.
function meter() {
  const audio = (window.soundCheck = { created: 0, clips: 0, tones: 0, recorded: 0, peak: 0, state: 'none' })
  const Original = window.AudioContext
  window.AudioContext = class extends Original {
    constructor(...args) {
      super(...args)
      audio.created++
      const update = () => (audio.state = this.state)
      this.addEventListener('statechange', update)
      update()
    }
    createBufferSource() {
      audio.clips++
      return super.createBufferSource()
    }
    createOscillator() {
      audio.tones++
      return super.createOscillator()
    }
    createDynamicsCompressor() {
      const node = super.createDynamicsCompressor()
      const analyser = this.createAnalyser()
      node.connect(analyser)
      const data = new Float32Array(analyser.fftSize)
      const timer = setInterval(() => {
        if (this.state === 'closed') return clearInterval(timer)
        analyser.getFloatTimeDomainData(data)
        audio.peak = Math.max(audio.peak, ...data)
      }, 10)
      return node
    }
  }
  const Record = window.MediaRecorder
  window.MediaRecorder = class extends Record {
    constructor(stream, options) {
      super(stream, options)
      audio.recorded = stream.getAudioTracks().length
    }
  }
}
async function checkSound(page, canvas, button) {
  assert.equal(await page.evaluate(() => soundCheck.created), 0)
  await page.getByRole('button', { name: button, exact: true }).click()
  await page.waitForFunction(() => soundCheck.state === 'running')
  await canvas.click()
  await page.waitForFunction(() => soundCheck.peak > 0.01)
  const levels = await page.evaluate(() => soundCheck)
  assert.equal(levels.clips, 1)
  assert.equal(levels.tones, 1)
  return levels.peak
}
await exercise(
  'media',
  gateway,
  async (h) => {
    const { page, click, button, shot, save, store, game, requests, load, offline, sample } = h
    const dialog = page.locator('dialog[open]')
    const choose = async (label, files) => {
      const [picker] = await Promise.all([page.waitForEvent('filechooser'), click(label, dialog)])
      await picker.setFiles(files)
    }
    await page.evaluate(meter)
    await click('Current game')
    await click('Models & sound')
    await choose('Import model', { ...obj, buffer: Buffer.from('v 2 3 4\nf 2 1 1') })
    await dialog.getByRole('alert').filter({ hasText: 'missing vertex' }).waitFor()
    await choose('Import model', [obj, glb])
    await page.getByLabel('Model tint').fill('#eea65a')
    await page.getByLabel('Name for model1').fill('Garden gate')
    const view = page.locator('.cm-model')
    await view.focus()
    const before = await view.evaluate((c) => c.toDataURL())
    await view.press('ArrowRight')
    await page.waitForFunction((last) => document.querySelector('.cm-model').toDataURL() !== last, before)
    await shot('arch')
    await dialog.locator('.cm-row').filter({ hasText: 'Gem' }).click()
    await page.getByLabel('Model tint').fill('#50d5c7')
    await dialog.getByText(/8 triangles/).waitFor()
    await shot('gem')
    await choose('Import sound', bell)
    await page.getByLabel('Clip volume').fill('42')
    await page.getByLabel('Name for sound1').fill('Crystal chime')
    await dialog.getByText(/0.50 seconds/).waitFor()
    await shot('sound')
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('phone')
    assert.ok(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Use in next preview')
    assert.equal((await game()).models, undefined)
    await page.locator('#custom-brief').fill('Add the gate and gem models, with a chime and a note on every turn.')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    assert.deepEqual(requests[0].models, [
      { key: 'model1', title: 'Garden gate' },
      { key: 'model2', title: 'Gem' },
    ])
    assert.deepEqual(requests[0].sounds, [{ key: 'sound1', title: 'Crystal chime' }])
    assert.doesNotMatch(JSON.stringify(requests[0]), /geometry|data:audio|base64/)
    await click('Start game')
    const hint = page.locator('.ct-hint')
    const canvas = page.locator('.ct-stage canvas')
    await hint.filter({ hasText: 'Turn 0' }).waitFor()
    const energy = await checkSound(page, canvas, 'Enable game audio')
    await hint.filter({ hasText: 'Turn 1' }).waitFor()
    await click('Pause preview')
    await page.waitForFunction(() => soundCheck.state === 'suspended')
    await click('Resume preview')
    await click('Mute game audio')
    await page.waitForFunction(() => soundCheck.state === 'suspended')
    await canvas.click()
    await hint.filter({ hasText: 'Turn 2' }).waitFor()
    assert.equal(await page.evaluate(() => soundCheck.tones), 1)
    await shot('draft')
    await save('Apply to game')
    await page.waitForFunction(() => soundCheck.state === 'closed')
    const data = await game()
    assert.equal(data.models[0].title, 'Garden gate')
    assert.equal(data.models[1].color, '#50d5c7')
    assert.equal(data.sounds[0].gain, 0.42)
    assert.deepEqual(currentGame(parseProject(JSON.stringify(await load()))), data)
    const ws = (await store.list()).projects[0]
    const manifest = JSON.parse(await readFile(join(ws.folder, 'project.json'), 'utf8'))
    const assets = manifest.current.files.filter((f) => f.path.startsWith('assets/'))
    assert.equal(assets.filter((f) => f.path.endsWith('.obj')).length, 2)
    const wave = assets.find((f) => f.path.endsWith('.wav'))
    assert.equal(
      (await readFile(join(ws.folder, wave.path))).toString('base64'),
      data.sounds[0].audio.split(',')[1],
    )
    const markdown = await readFile(
      join(ws.folder, manifest.current.files.find((f) => f.path.endsWith('.md')).path),
      'utf8',
    )
    assert.match(markdown, /Garden gate/)
    assert.match(markdown, /Crystal chime/)
    console.log(
      'Imported OBJ, GLB, WAV. Rendered real geometry and measured game audio peak',
      energy.toFixed(3),
      'with mute, pause, disposal, disk and backup checks.',
    )
    await page.reload()
    await page.evaluate(meter)
    await click('Current game')
    await click('Models & sound')
    await page.getByLabel('Model tint').fill('#ffb153')
    await save('Save media', dialog)
    const versions = (await store.list()).projects[0].versions
    assert.equal((await game()).models[0].color, '#ffb153')
    assert.equal((await game(versions[0].id)).models[0].color, '#eea65a')
    await click('Current game')
    await page.locator('#custom-brief').fill('Keep current media.')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Discard').waitFor()
    assert.equal(requests.length, 2)
    assert.doesNotMatch(JSON.stringify(requests[1]), /geometry|data:audio|base64/)
    await click('Discard')
    await click('Start game')
    await hint.filter({ hasText: 'Turn 0' }).waitFor()
    await click('Enable game audio')
    await click('Record')
    await canvas.click()
    await page.waitForFunction(() => soundCheck.recorded === 1 && soundCheck.peak > 0.01)
    await page.waitForTimeout(2450)
    await click('Stop recording')
    await button('Download clip').waitFor()
    await shot('recording')
    await page.keyboard.press('Escape')
    await click('Direct this moment')
    const frame = page.getByLabel('Annotate the captured frame')
    await click('Select scene object')
    const b = await frame.boundingBox()
    await frame.click({ position: { x: b.width * 0.5, y: b.height * 0.525 } })
    await dialog.getByRole('status').filter({ hasText: 'crystal' }).waitFor()
    assert.match(await dialog.innerText(), /model2/)
    await shot('director')
    await page.keyboard.press('Escape')
    await sample('media', await game())
    const tab = await offline()
    await tab.addInitScript(meter)
    await tab.reload()
    await tab.waitForFunction(() => typeof window.render_game_to_text === 'function')
    const peak = await checkSound(tab, tab.locator('canvas'), 'Sound off')
    await tab.locator('#score').filter({ hasText: '1 / 4' }).waitFor()
    const state = await tab.evaluate(() => JSON.parse(window.render_game_to_text()))
    assert.equal(state.objectCount, 3)
    await shot('export', tab)
    await tab.getByRole('button', { name: 'Restart' }).click()
    await tab.locator('#score').filter({ hasText: '0 / 4' }).waitFor()
    console.log(
      'Retinted without regenerating, retrieved old tint, captured audio track, selected imported gem, and heard the offline player at peak',
      peak.toFixed(3),
    )
  },
  { model: () => ({ ...withGate, models: [{ key: 'bad' }], sounds: [{ key: 'bad' }] }) },
)
