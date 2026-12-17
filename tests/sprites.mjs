// Exercise the real player, workspace, checkpoints and export with deterministic model replies.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { preview } from 'vite'
import { WorkspaceStore } from '../server/workspaces.ts'

const game = {
  id: 'lagoon',
  title: 'Luminous Lagoon',
  description: 'Light the beacon with a tap or press Space.',
  controls: [],
  code: `let lit=false
function frame(i){
 if(i.pointer.tap||i.keys.Space)lit=true
 return {score:lit?1:0,goal:1,won:lit,hint:"Tap or press Space", commands:[
 ['gradient','#092139','#125057'],
 ...Array.from({length:46},(_,n)=>['circle', n*131%960, n*97%540, 1+n%3, '#90d8d64d']),
 ['circle',480,270,143,'#65e7d310'],['circle',480,270,120,'#65e7d321'],
 ['sprite','art1',480,270,204,204, lit?0.25:0],
 ['text','Luminous Lagoon',480,68,38,'#e2f6e5','center'],
 ['text', lit?'The beacon is lit':'Tap to light the beacon',480,472,22,'#8febd6','center']
 ]}
}`,
}
const root = await mkdtemp(join(tmpdir(), 'munky-art-'))
process.env.MUNKYLABS_AI = 'local'
process.env.MUNKYLABS_WORKSPACES = root
const store = new WorkspaceStore(root, join(process.cwd(), 'public'))
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
let browser, page
const errors = [],
  requests = []
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
async function save(name) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/api/studio/workspaces') && r.request().postDataJSON()?.action === 'save',
    ),
    click(name),
  ])
  assert.equal(response.status(), 200)
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
}
async function importBeacon(color) {
  const url = await page.evaluate((fill) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 240
    const g = canvas.getContext('2d')
    g.translate(120, 120)
    for (let n = 0; n < 8; n++) {
      g.rotate(Math.PI / 4)
      g.beginPath()
      g.moveTo(-26, -30)
      g.quadraticCurveTo(-35, -66, 0, -114)
      g.quadraticCurveTo(35, -66, 26, -30)
      g.fillStyle = n % 2 ? '#89f7ce' : '#43dfd2'
      g.fill()
    }
    for (const [r, c] of [
      [59, '#183548'],
      [49, fill],
    ]) {
      g.beginPath()
      g.arc(0, 0, r, 0, Math.PI * 2)
      g.fillStyle = c
      g.fill()
    }
    return canvas.toDataURL()
  }, color)
  await page
    .getByLabel('Import artwork')
    .setInputFiles({ name: 'Beacon.png', mimeType: 'image/png', buffer: Buffer.from(url.split(',')[1], 'base64') })
  await page.getByLabel('Name for art1').waitFor()
}
async function testColor(target, red) {
  await target.locator('canvas').first().waitFor()
  await target.waitForFunction(
    ({ selector, red }) => {
      const g = document.createElement('canvas').getContext('2d')
      g.drawImage(document.querySelector(selector), 480, 270, 1, 1, 0, 0, 1, 1)
      const [r, , b] = g.getImageData(0, 0, 1, 1).data
      return red ? r > 230 && b < 100 : b > 225 && r < 160
    },
    { selector: target === page ? '.ct-stage canvas' : 'canvas', red },
  )
}
async function play(red) {
  await click('Start game')
  await page.locator('.ct-hint').filter({ hasText: 'Tap or press Space' }).waitFor()
  await testColor(page, red)
}
const out = process.env.WORKSPACE_SHOTS
async function shot(name) {
  if (out) await page.screenshot({ animations: 'disabled', path: join(out, 'sprites-' + name + '.png') })
}
try {
  browser = await chromium.launch({ executablePath: browserPath })
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/api/studio/status', (r) => r.fulfill({ json: { available: true, provider: 'codex' } }))
  await page.route('**/api/studio/cartridge', (r) => {
    const req = r.request().postDataJSON()
    requests.push(req)
    return r.fulfill({
      json: { ...(req.previous || game), assets: [{ key: 'art1', title: 'Injected', image: 'invalid' }] },
    })
  })
  await page.goto(server.resolvedUrls.local[0])
  await click('New project')
  await click('I have an idea')
  await page.getByPlaceholder('Untitled project').fill(game.title)
  await page.locator('dialog textarea').fill('Draw art1 in the center of the lagoon.')
  await save('Create project')
  await click('Build game')
  await click('Game art')
  await importBeacon('#ffb331')
  await page.getByLabel('Name for art1').fill('Star beacon')
  await shot('picker')
  await click('Use in next preview')
  await click('Generate preview')
  await play(true)
  await shot('preview')
  await save('Apply to game')
  const {
    projects: [workspace],
  } = await store.list()
  const load = async (version) => {
    const { project } = await store.request({ action: 'load', id: workspace.id, version })
    return project.cartridges.find((c) => c.id === project.activeGameId)
  }
  const first = await load()
  assert.match(first.assets[0].image, /^data:image\/webp;base64,/)
  if (out) await writeFile(join(out, 'polish-sprites.json'), JSON.stringify(first))
  await page.reload()
  await click('Current game')
  await play(true)
  await page.evaluate(() => {
    const setItem = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (this === sessionStorage && key === 'ml-studio-previews-v1')
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      return setItem.call(this, key, value)
    }
  })
  await page.locator('#custom-brief').fill('Keep the star beacon and its controls.')
  await page.locator('.ct-prompt').getByRole('button', { name: 'Preview edit' }).click()
  await play(true)
  await page.getByText(/Apply it to keep your changes/).waitFor()
  assert.equal(requests.length, 2)
  for (const req of requests) {
    assert.deepEqual(req.sprites, [{ key: 'art1', title: 'Star beacon' }])
    assert.doesNotMatch(JSON.stringify(req), /data:image|base64/)
  }
  assert.equal(requests[1].previous.id, first.id)
  await click('Discard')
  await click('Game art')
  await click('Replace')
  await importBeacon('#684aff')
  await save('Save artwork')
  const second = await load()
  assert.equal(second.code, first.code)
  assert.notEqual(second.assets[0].image, first.assets[0].image)
  assert.equal(requests.length, 2)
  const manifest = JSON.parse(await readFile(join(workspace.folder, 'project.json'), 'utf8'))
  const prev = manifest.versions.find((v) => v.label === 'Before game edit')
  assert.deepEqual((await load(prev.id)).assets, first.assets)
  await page.reload()
  await click('Current game')
  await play(false)
  await save('Add frame to idea canvas')
  await click('Game art')
  await page.locator('dialog .ct-art-grid button').first().click()
  assert.equal(await page.getByLabel('Name for art2').inputValue(), game.title)
  await shot('gallery')
  await click('Remove art2')
  await click('Use in next preview')
  assert.deepEqual((await load()).assets, second.assets)
  await click('Export')
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.export-list button').filter({ hasText: 'Playable game' }).click(),
  ])
  const html = join(root, 'scene.html')
  await file.saveAs(html)
  const offline = await browser.newPage()
  offline.setDefaultTimeout(10000)
  offline.on('pageerror', (e) => errors.push(e.message))
  await offline.context().setOffline(true)
  await offline.goto(pathToFileURL(html).href)
  await testColor(offline, false)
  await offline.locator('canvas').click()
  await offline.locator('#score').filter({ hasText: '1 / 1' }).waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Local artwork drew on first preview and revision. Only names and keys reached the model. Replacing the image kept the old version and played offline.',
  )
} catch (e) {
  if (page && !page.isClosed()) {
    console.error((await page.locator('body').innerText()).slice(-750), errors)
    await shot('failure')
  }
  throw e
} finally {
  await browser?.close()
  await server.close()
  await rm(root, { recursive: true, force: true })
}
