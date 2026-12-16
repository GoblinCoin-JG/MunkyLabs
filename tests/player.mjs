import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'

const build = { ...farm, controls: [{ key: 'count', label: 'Bundle size', min: 1, max: 4, step: 1, value: 1 }] }
const credit = 'From the Rooftop Garden Club'
const instructions =
  'Grow mint in the hills. Tap the market or press Space to sell a bundle. Earn 24 coins to finish.'
const draft = 'Please keep this sentence out of the game.'
async function launch(h, template = false) {
  const { page, click, button, shot, save, load, store, root, browser, requests } = h
  const panel = page.getByRole('dialog', { name: 'Player setup' })
  await click('Export')
  await click('Player setup')
  await panel.getByText('Starts directly in the game').waitFor()
  const toggle = panel.getByLabel('Show a start screen')
  await toggle.check()
  await panel.getByLabel('Creator credit').fill(credit)
  await panel
    .getByLabel('How to play')
    .fill(template ? 'Steer with the arrows and use Space for a boost.' : instructions)
  await panel.locator('input[type=color]').fill('#f8ca68')
  await panel.locator('select').selectOption('on')
  await panel.getByLabel('Space button label').fill(template ? 'Glide' : 'Sell mint')
  if (!template) {
    await panel.getByLabel(/score display/).uncheck()
    await panel.getByLabel(/change game settings/).uncheck()
  }
  await click('Project images')
  await page.getByRole('dialog', { name: 'Choose title artwork' }).locator('.ps-gallery button').first().click()
  await button('Remove picture', panel).waitFor()
  await shot('setup')
  await page.setViewportSize({ width: 320, height: 712 })
  assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
  const thumbnail = page.frameLocator('iframe[title="Start screen preview"]')
  assert.ok(
    await thumbnail.locator('#start-player').evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
  )
  await shot('phone')
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('Test player')
  const preview = page.frameLocator('iframe[title="Exported game"]')
  await preview.getByRole('button', { name: 'Play', exact: true }).waitFor()
  await shot('test')
  await click('Phone')
  assert.equal(await preview.locator('body').evaluate(() => innerWidth), 390)
  await shot('test-phone')
  await click('Landscape')
  assert.equal(await preview.locator('body').evaluate(() => innerWidth), 760)
  await click('Fit')
  await preview.getByRole('button', { name: 'Play', exact: true }).click()
  await preview.getByRole('button', { name: template ? 'Glide' : 'Sell mint' }).waitFor()
  if (!template) {
    await preview.getByText('Sell mint', { exact: true }).click()
    await preview.locator('#hint').filter({ hasText: '4 coins' }).waitFor()
  }
  await click('Back to player setup')
  assert.equal((await load()).players, undefined)
  await save('Save player', panel)
  const p = await load()
  assert.equal(p.players.length, 1)
  const config = p.players[0]
  assert.equal(config.credit, credit)
  assert.match(config.poster, /^data:image\/webp;base64,/)
  const head = (await store.list()).projects[0]
  assert.equal(head.versions.length, 1)
  assert.equal((await load(head.versions[0].id)).players, undefined)
  await page.reload()
  await page.locator('.project-pick').waitFor()
  await click('Export')
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.locator('.export-list button').filter({ hasText: 'Playable game' }).click(),
  ])
  const path = join(root, 'with-screen.html')
  await download.saveAs(path)
  const html = await readFile(path, 'utf8')
  assert.equal(html.includes(draft), false)
  assert.ok(html.includes(config.poster))
  const launcher = head.files.find((f) => f.title === (template ? 'Launch prototype' : 'Launch current game'))
  const workspace = join(head.folder, launcher.path)
  assert.ok((await readFile(workspace, 'utf8')).includes(config.poster))
  for (const file of [path, workspace]) {
    const tab = await browser.newPage({ offline: true, viewport: { width: 1250, height: 730 } })
    tab.setDefaultTimeout(9000)
    const errors = []
    tab.on('pageerror', (e) => errors.push(e.message))
    await tab.goto(pathToFileURL(file).href)
    assert.equal(await tab.evaluate(() => typeof window.render_game_to_text), 'undefined')
    const play = tab.getByRole('button', { name: 'Play', exact: true })
    await play.waitFor()
    await tab.waitForFunction(() => document.querySelector('#welcome img').naturalWidth > 0)
    assert.equal(await tab.locator('#credit').innerText(), credit)
    await shot(file === path ? 'screen' : 'workspace', tab)
    await play.press('Enter')
    await tab.getByRole('button', { name: template ? 'Glide' : 'Sell mint' }).waitFor()
    assert.equal(await tab.locator('#welcome').count(), 0)
    if (!template) {
      assert.equal(await tab.locator('#score').isVisible(), false)
      assert.equal(await tab.locator('details').isVisible(), false)
      await tab.getByRole('button', { name: 'Sell mint' }).click()
      await tab.waitForFunction(() => JSON.parse(window.render_game_to_text()).score === 4)
      const full = tab.getByRole('button', { name: 'Full screen' })
      if (await full.isVisible()) {
        await full.click()
        await tab.waitForFunction(() => !!document.fullscreenElement)
        await tab.getByRole('button', { name: 'Exit full screen' }).click()
        await tab.waitForFunction(() => !document.fullscreenElement)
      }
      await tab.getByRole('button', { name: 'Restart' }).click()
      await tab.waitForFunction(() => JSON.parse(window.render_game_to_text()).score === 0)
    } else await tab.locator('#score').filter({ hasText: p.game.title }).waitFor()
    await tab.setViewportSize({ width: 320, height: 680 })
    assert.ok(await tab.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
    await shot('mobile-player', tab)
    assert.deepEqual(errors, [])
    await tab.close()
  }
  await click('Export')
  await click('Player setup')
  assert.equal(await panel.getByLabel('Creator credit').inputValue(), credit)
  await click('Use defaults', panel)
  await click('Back to export', panel)
  await click('Keep editing')
  await save('Save player', panel)
  assert.equal((await load()).players, undefined)
  if (template) {
    await click('Check saved game')
    await page.getByText('All checks passed').waitFor()
    await page.getByText('The built-in player opened and restarted.').waitFor()
  }
  assert.equal(requests.length, 0)
  console.log(
    'Start screen, portable art, preview, touch controls, history, both launchers and restoring defaults passed for ' +
      (template ? 'template' : 'custom source') +
      '.',
  )
}
function setup(p) {
  // Keep test paths below Windows browser file URL limits even in a nested sandbox.
  p.id = 'screen'
  p.cover = '/art/sky.webp'
  p.description = draft
}
await exercise('player', build, (h) => launch(h), { setup })
await exercise('template', undefined, (h) => launch(h, true), {
  brief: { name: 'Sunlit Sky' },
  setup(p) {
    setup(p)
    delete p.concept
    p.game.kind = 'flight2d'
    p.game.title = p.name
  },
})
