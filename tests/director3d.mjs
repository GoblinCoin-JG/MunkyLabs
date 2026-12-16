// Run against a built studio with a disposable project and local commands.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { preview } from 'vite'
import { WorkspaceStore } from '../server/workspaces.ts'
import { wildlifeCartridge } from '../src/engine/cartridge/wildlife.ts'
import { createConcept, gamePatch } from '../src/model.ts'

const root = await mkdtemp(join(tmpdir(), 'munky-director-'))
process.env.MUNKYLABS_WORKSPACES = root
process.env.MUNKYLABS_AI = 'local'
const store = new WorkspaceStore(root, join(process.cwd(), 'public'))
const concept = createConcept(wildlifeCartridge.title, wildlifeCartridge.description)
const project = { ...concept, ...gamePatch(concept, { ...wildlifeCartridge, kind: 'game' }) }
const errors = []
let server, browser, page
const desktop = { width: 1440, height: 900 }
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const shot = async (name) => {
  if (process.env.WORKSPACE_SHOTS)
    await page.screenshot({
      animations: 'disabled',
      path: join(process.env.WORKSPACE_SHOTS, 'director3d-' + name + '.png'),
    })
}
try {
  await store.request({ action: 'save', id: project.id, project, revision: null })
  server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
  browser = await chromium.launch({
    executablePath: browserPath,
    args: ['--enable-unsafe-swiftshader'],
  })
  page = await browser.newPage({ viewport: desktop })
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/api/studio/{chat,cartridge}', (r) => {
    errors.push('Unexpected model request')
    return r.abort()
  })
  await page.goto(server.resolvedUrls.local[0])
  await click('Playtest')
  await click('Start game')
  await page.locator('.ct-hint').filter({ hasText: 'Tap the animal' }).waitFor()
  await click('Direct this moment')
  const canvas = page.getByLabel('Annotate the captured frame')
  await canvas.waitFor()
  await page.locator('dialog button[aria-label="Download PNG"]:enabled').waitFor()
  const direction = 'Give the fox a white stripe between its ears.'
  await page.getByLabel('Direction', { exact: true }).fill(direction)
  for (const [name, viewport] of [
    ['desktop', desktop],
    ['mobile', { width: 390, height: 844 }],
  ]) {
    await page.setViewportSize(viewport)
    await click('Select scene object')
    await canvas.scrollIntoViewIfNeeded()
    const bounds = await canvas.boundingBox()
    await canvas.click({ position: { x: (bounds.width * 408) / 960, y: (bounds.height * 211) / 540 } })
    await page.getByRole('status').filter({ hasText: 'fox-head' }).waitFor()
    if (name === 'desktop') {
      await click('Arrow')
      await page.mouse.move(bounds.x + bounds.width * 0.24, bounds.y + bounds.height * 0.27)
      await page.mouse.down()
      await page.mouse.move(bounds.x + bounds.width * 0.41, bounds.y + bounds.height * 0.38, { steps: 6 })
      await page.mouse.up()
    }
    assert.ok(await button('Undo mark').isEnabled())
    await shot(name)
    assert.ok(await page.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  }
  await page.setViewportSize(desktop)
  await click('Save & ask Codex')
  const image = await page.locator('.chat-attach img').getAttribute('src')
  const draft = await page.getByLabel('Ask Codex', { exact: true }).inputValue()
  assert.ok(draft.includes(direction))
  assert.ok(draft.includes('Selected object fox-head'))
  assert.ok(draft.includes('Camera at ('))
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  await click('Storyboard')
  const beat = page.locator('.md-story p').filter({ hasText: 'Selected object fox-head' })
  await beat.waitFor()
  const notes = await beat.innerText()
  await shot('storyboard')
  await page.reload()
  await click('Storyboard')
  assert.equal(await beat.innerText(), notes)
  const { project: loaded } = await store.request({ action: 'load', id: project.id })
  assert.equal(loaded.beats.length, 1)
  const [saved] = loaded.beats
  assert.equal(saved.marks[0].kind, 'arrow')
  assert.ok(saved.raw && saved.raw !== saved.image)
  assert.ok(saved.image === image, 'Chat must contain the annotated frame saved on the storyboard')
  assert.equal(saved.notes.trim(), notes.trim())
  for (const label of ['Selected object fox-head', 'Camera at (', 'looking toward ('])
    assert.ok(saved.notes.includes(label), 'Missing direction detail ' + label)
  await click('Current game')
  await click('Start game')
  await page.locator('.ct-hint').filter({ hasText: 'Tap the animal' }).waitFor()
  await click('Record')
  await button('Stop recording').waitFor()
  await page.keyboard.down('ArrowUp')
  await page
    .locator('.ct-stage [role=timer]')
    .filter({ hasText: /[2-9]s/ })
    .waitFor()
  await page.keyboard.up('ArrowUp')
  await click('Stop recording')
  await page.locator('video').waitFor()
  await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
  assert.equal(await page.locator('video').evaluate((v) => v.videoWidth), 960)
  await page.getByLabel('Scrub recording').press('ArrowRight')
  await shot('clip')
  await click('Mark up frame')
  await canvas.waitFor()
  assert.equal(await button('Select scene object').count(), 0)
  await page.getByLabel('Direction', { exact: true }).fill('Add a crossing beside the stream')
  await click('Add to storyboard')
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  await click('Review clip')
  const [video] = await Promise.all([page.waitForEvent('download'), click('Download clip')])
  assert.ok((await readFile(await video.path())).length > 1000)
  await page.reload()
  await click('Storyboard')
  await page.locator('.md-story p').filter({ hasText: 'Add a crossing beside the stream' }).waitFor()
  const after = (await store.request({ action: 'load', id: project.id })).project
  assert.equal(after.beats.length, 2)
  assert.ok(after.beats[1].image)
  assert.equal(after.beats[1].state, undefined)
  console.log(
    'Recorded a custom 3D game, scrubbed and saved a frame without invented coordinates, downloaded the clip and reopened the storyboard',
  )
  assert.deepEqual(errors, [])
  console.log(
    '3D object picking on desktop and phone, annotated chat draft, storyboard and camera persistence passed',
  )
} catch (error) {
  if (page && !page.isClosed()) {
    await shot('failure')
    console.error((await page.locator('body').innerText()).slice(-1200), errors)
  }
  throw error
} finally {
  await browser?.close()
  await server?.close()
  await rm(root, { recursive: true, force: true })
}
