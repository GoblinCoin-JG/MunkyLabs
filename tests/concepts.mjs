// Build first. The browser runs the real studio, local workspace store, worker and export.
// Only model responses are simulated. Never open or save anything in the creator's library.
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { preview } from 'vite'
import { WorkspaceStore } from '../server/workspaces.ts'

const brief = 'Grow herbs on the roof and sell bundles at the market.'
const knob = { key: 'bundle', label: 'Herbs per tap', min: 1, max: 5, step: 1, value: 2 }
const game = {
  id: 'rooftop',
  title: 'Rooftop Harvest',
  description: 'Tap a planter to gather herbs for the market.',
  controls: [knob],
  modules: [
    { name: 'market.js', code: 'const target = 6' },
    {
      name: 'garden.js',
      code: "function planter(x){return [['rect',x-55,270,110,80,'#b86445',10],['line',x,206,x,275,'#33614a',6],['circle',x-18,208,22,'#3f905e'],['circle',x+17,225,23,'#68a35e']]}",
    },
  ],
  code: [
    'let total=0',
    'function frame(i){',
    'if(i.pointer.tap)total+=i.settings.bundle',
    'return {score:total,goal:target,won:total>=target,hint:"Tap to harvest",commands:[',
    '["gradient","#f4dca9","#f0ece4"],["rect",0,305,960,235,"#39614e"],',
    '...planter(250),...planter(480),...planter(710),',
    '["text","Market order",480,100,36,"#314c39","center"],',
    '["text",total+" / "+target+" herbs",480,430,30,"#ffffff","center"]]}',
    '}',
  ].join('\n'),
}
const tool = {
  id: 'yield-tool',
  title: 'Yield planner',
  description: 'Preview herbs per tap.',
  controls: [{ ...knob, label: 'Trial yield', value: 4 }],
  code: 'function frame(i){return {score:0,goal:0,won:false,hint:"Projected yield",commands:[["gradient","#1a433c","#487f63"],["text",i.settings.bundle+" herbs per tap",480,270,42,"#fff","center"]]}}',
}
const root = await mkdtemp(join(tmpdir(), 'munky-concept-'))
process.env.MUNKYLABS_AI = 'local'
process.env.MUNKYLABS_WORKSPACES = root
const store = new WorkspaceStore(root, join(process.cwd(), 'public'))
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false } })
let browser, page
const errors = [],
  requests = [],
  chats = []
const button = (name) => page.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const saved = () => page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
async function clickAndSave(name) {
  const [response] = await Promise.all([
    page.waitForResponse(
      (r) => r.url().endsWith('/api/studio/workspaces') && r.request().postDataJSON()?.action === 'save',
    ),
    click(name),
  ])
  assert.equal(response.status(), 200)
  await saved()
}
const score = (text) => page.locator('.ct-stage .ct-panelbar').filter({ hasText: text }).waitFor()
const shot = async (name) => {
  if (process.env.WORKSPACE_SHOTS)
    await page.screenshot({
      animations: 'disabled',
      path: join(process.env.WORKSPACE_SHOTS, 'concept-' + name + '.png'),
    })
}
const noTemplate = async () =>
  assert.doesNotMatch(
    await page.locator('body').innerText(),
    /3D Flight|2D Flight|Flight lab|glider|delivery stop/i,
  )
async function startGame() {
  await click('Start game')
  await page.locator('.ct-hint').filter({ hasText: 'Tap to harvest' }).waitFor()
}
async function download(title) {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.export-list button').filter({ hasText: title }).click(),
  ])
  if (!file.suggestedFilename().endsWith('.html')) return file.path()
  const target = join(root, 'standalone.html')
  await file.saveAs(target)
  return target
}
try {
  browser = await chromium.launch({ executablePath: browserPath })
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(10000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/api/studio/status', (r) => r.fulfill({ json: { available: true, provider: 'codex' } }))
  await page.route('**/api/studio/chat', (r) => {
    chats.push(r.request().postDataJSON())
    return r.fulfill({ json: { reply: 'Try a bigger market order.', actions: [{ type: 'editGame' }] } })
  })
  await page.route('**/api/studio/cartridge', (r) => {
    const req = r.request().postDataJSON()
    requests.push(req)
    const response =
      req.kind === 'tool'
        ? tool
        : req.previous
          ? {
              ...req.previous,
              modules: [{ name: 'market.js', code: 'const target = 8' }, req.previous.modules[1]],
            }
          : game
    return r.fulfill({ json: response })
  })
  await page.goto(server.resolvedUrls.local[0])
  await click('New project')
  await click('I have an idea')
  await page.getByPlaceholder('Untitled project').fill(game.title)
  await page.locator('dialog textarea').fill(brief)
  assert.equal(await page.getByLabel('Starting game').count(), 0)
  await shot('new')
  await clickAndSave('Create project')
  await noTemplate()
  const {
    projects: [workspace],
  } = await store.list()
  assert.ok(workspace.concept && !workspace.custom)
  const id = workspace.id
  const load = async (version) => (await store.request({ action: 'load', id, version })).project
  const manifest = async () => JSON.parse(await readFile(join(workspace.folder, 'project.json'), 'utf8'))
  const first = await manifest()
  assert.equal(first.current.entry, undefined)
  assert.deepEqual(await readdir(join(workspace.folder, 'src')), [])
  const doc = first.current.files.find((f) => f.path.endsWith('.md'))
  const markdown = await readFile(join(workspace.folder, doc.path), 'utf8')
  assert.ok(markdown.includes(brief))
  assert.doesNotMatch(markdown, /flight|delivery|glider/i)
  await page.reload()
  await button('Build game').waitFor()
  await click('Design doc')
  await page.getByText('Creative vision', { exact: true }).first().waitFor()
  await noTemplate()
  await click('Tool workshop')
  await button('New custom tool').waitFor()
  await noTemplate()
  await click('Export')
  assert.equal(await page.locator('.export-list button').filter({ hasText: 'Playable game' }).count(), 0)
  const backup = JSON.parse(await readFile(await download('Studio project'), 'utf8'))
  assert.equal(backup.concept, true)
  assert.equal(backup.activeGameId, undefined)
  assert.equal(backup.description, brief)
  console.log('Idea saved and reopened without a built-in game, tuning panel, launcher or playable export')

  await click('Build game')
  await click('2D')
  assert.equal(await button('2D').getAttribute('aria-pressed'), 'true')
  assert.equal(await page.locator('#custom-brief').inputValue(), brief)
  await noTemplate()
  await shot('build')
  await click('Generate preview')
  await button('Start game').waitFor()
  assert.equal(requests.length, 1)
  assert.match(requests[0].message, /2D/)
  assert.equal(requests[0].previous, undefined)
  assert.equal(JSON.parse(requests[0].context).currentGame, null)
  assert.doesNotMatch(requests[0].context, /flight3d/)
  assert.ok((await load()).concept)
  await startGame()
  await page.locator('.ct-stage canvas').click()
  await score('2 / 6')
  await shot('preview')
  await clickAndSave('Apply to game')
  const head = await manifest()
  const original = head.versions.find((v) => v.label === 'Before first game')
  assert.ok(original)
  assert.ok((await load(original.id)).concept)
  const source = head.current.data.cartridges.find((c) => c.id === head.current.data.activeGameId)
  assert.equal(source.modules.length, 2)
  for (const [i, file] of source.modules.entries()) {
    assert.ok(file.code.startsWith('src/'))
    assert.equal(await readFile(join(workspace.folder, file.code), 'utf8'), game.modules[i].code)
  }
  assert.ok(
    head.current.files.every((f) => !/flight3d|flight2d|Game setup|Launch prototype/.test(f.path + ' ' + f.title)),
  )
  console.log('2D preview ran before apply, saved two source modules and preserved the blank project checkpoint')

  await page.reload()
  await click('Current game')
  await startGame()
  await click('Direct this moment')
  const canvas = page.getByLabel('Annotate the captured frame')
  await canvas.waitFor()
  await click('Arrow')
  const bounds = await canvas.boundingBox()
  await page.mouse.move(bounds.x + bounds.width * 0.25, bounds.y + bounds.height * 0.4)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * 0.5, bounds.y + bounds.height * 0.76, { steps: 8 })
  await page.mouse.up()
  assert.ok(await button('Undo mark').isEnabled())
  await page.getByLabel('Direction', { exact: true }).fill('Increase the marked market order to eight herbs.')
  await shot('direction')
  await click('Save & ask Codex')
  await click('Send message')
  await page.getByLabel('Codex chat').getByRole('button', { name: 'Preview edit', exact: true }).click()
  await button('Discard').waitFor()
  assert.match(chats.at(-1).message, /eight herbs/)
  assert.match(chats.at(-1).image, /^data:image\/webp;base64,/)
  const edit = requests.at(-1)
  assert.ok(edit.image === chats.at(-1).image)
  assert.equal(edit.previous.id, source.id)
  assert.deepEqual(edit.previous.modules, game.modules)
  await startGame()
  await score('0 / 8')
  await page.locator('.ct-changes summary').click()
  assert.match(await page.locator('.ct-changes').innerText(), /Edited market.js/)
  assert.doesNotMatch(await page.locator('.ct-changes').innerText(), /garden.js/)
  await click('Saved version')
  assert.ok(await button('Apply to game').isDisabled())
  await startGame()
  await score('0 / 6')
  await click('Draft')
  await startGame()
  await score('0 / 8')
  await shot('comparison')
  await clickAndSave('Apply to game')
  const updated = await manifest()
  const revision = updated.current.data.cartridges.find((c) => c.id === source.id)
  assert.notEqual(revision.modules[0].code, source.modules[0].code)
  assert.equal(revision.modules[1].code, source.modules[1].code)
  assert.equal((await load()).beats[0].marks[0].kind, 'arrow')
  console.log('The marked frame reached chat and revision. The unchanged module kept its original source path')

  await click('Tool workshop')
  await click('Design a matching tool')
  assert.match(await page.locator('#custom-brief').inputValue(), /Herbs per tap \(bundle\).*step 1, current 2/)
  await page.locator('#custom-brief').fill('Make a yield planner to tune herbs gathered per tap.')
  await click('Generate')
  await click('Start tool')
  await page.locator('.ct-hint').filter({ hasText: 'Projected yield' }).waitFor()
  await clickAndSave('Save to project')
  await click('Connect controls')
  await click('Match identical controls (1)')
  assert.equal(await page.getByLabel('Connect Trial yield').inputValue(), 'bundle')
  await page.getByLabel('Connect Trial yield').selectOption('')
  await page.getByLabel('Connect Trial yield').selectOption('bundle')
  await clickAndSave('Save connections')
  await click('Start tool')
  await page.locator('.ct-hint').filter({ hasText: 'Projected yield' }).waitFor()
  const slider = page.getByRole('slider', { name: 'Trial yield' })
  assert.equal(await slider.inputValue(), '2')
  await slider.press('ArrowRight')
  assert.equal(await slider.inputValue(), '3')
  const activeValue = (p) => p.cartridges.find((c) => c.id === p.activeGameId).controls[0].value
  assert.equal(activeValue(await load()), 2)
  await shot('connected')
  await clickAndSave('Apply to game')
  await page.reload()
  await click('Current game')
  const final = await load()
  assert.equal(final.toolBindings[0].setting, 'bundle')
  assert.equal(activeValue(final), 3)
  const previous = (await manifest()).versions.find((v) => v.label === 'Before tool adjustment')
  assert.equal(activeValue(await load(previous.id)), 2)
  await startGame()
  await page.locator('.ct-stage canvas').click()
  await score('3 / 8')
  await click('Stop')
  assert.deepEqual(await readdir(root), ['game-' + id])
  await click('Export')
  const file = await download('Playable game')
  const standalone = await browser.newPage()
  standalone.setDefaultTimeout(10000)
  standalone.on('pageerror', (e) => errors.push(e.message))
  await standalone.goto(pathToFileURL(file).href)
  await standalone.locator('#score').filter({ hasText: '0 / 8' }).waitFor()
  await standalone.locator('canvas').click()
  await standalone.locator('#score').filter({ hasText: '3 / 8' }).waitFor()
  await standalone.close()
  console.log(
    'Connected tool changed game behavior, kept the prior configuration, and matched the offline HTML after reload',
  )
  async function restore(label, expectedButton) {
    await click('Project history')
    page.once('dialog', (dialog) => dialog.accept())
    await page.locator('.version-entry').filter({ hasText: label }).getByText('Restore', { exact: true }).click()
    await button(expectedButton).waitFor()
    await saved()
  }
  await restore('Before first game', 'Build game')
  assert.ok((await load()).concept)
  await noTemplate()
  await restore('Before restore', 'Current game')
  assert.equal(activeValue(await load()), 3)
  assert.equal((await store.list()).projects.length, 1)
  assert.deepEqual(errors, [])
  console.log('Restored the original concept, then recovered the tuned game from the safety checkpoint')
} catch (error) {
  if (page && !page.isClosed()) {
    console.error((await page.locator('body').innerText()).slice(-1550), errors)
    await shot('failure')
  }
  throw error
} finally {
  await browser?.close()
  await server.close()
  await rm(root, { recursive: true, force: true })
}
