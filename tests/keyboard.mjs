import { chromium } from 'playwright-core'
import { browserPath } from '../scripts/browser.mjs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { createConcept } from '../src/model.ts'

const browser = await chromium.launch({ executablePath: browserPath })
const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
page.setDefaultTimeout(7500)
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const button = (name) => page.getByRole('button', { name, exact: true })
const key = (k) => page.keyboard.press(k)
const active = async (name, loc = button(name)) => {
  await loc.waitFor()
  await page
    .waitForFunction((el) => document.activeElement === el, await loc.elementHandle(), { timeout: 2400 })
    .catch(() => {
      throw Error('Expected focus on ' + name)
    })
}
const enter = async (name) => {
  await button(name).focus()
  await key('Enter')
}
const dismiss = async () => {
  await key('Escape')
  await page.locator('dialog[open]').waitFor({ state: 'hidden' })
}
const shot = async (name) => {
  if (process.env.WORKSPACE_SHOTS)
    await page.screenshot({ path: process.env.WORKSPACE_SHOTS + '/keys-' + name + '.png' })
}
try {
  const project = createConcept('Winter snow', 'Restore the garden.', '#ffffff', '#ffffff')
  await page.goto(pathToFileURL(process.argv[2] || 'offline/MunkyLabs.html').href)
  const [f] = await Promise.all([page.waitForEvent('filechooser'), button('Import project').click()])
  await f.setFiles({
    name: 'sample.munky.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(project)),
  })
  await page.locator('.saved').filter({ hasText: 'Saved' }).waitFor()
  await button('Switch project · Winter snow').focus()
  await key('Shift+Tab')
  await active('Skip to workspace')
  const skip = await button('Skip to workspace').boundingBox()
  assert(skip && skip.y > 0)
  await shot('skip')
  await key('Enter')
  await active('Idea canvas', page.getByRole('main', { name: 'Idea canvas' }))
  await key('Tab')
  assert(await page.evaluate(() => !!document.activeElement?.closest('main')))
  await button('Find in project').focus()
  await key('Tab')
  await active('Build game')
  assert.notEqual(
    await button('Build game').evaluate((el) => getComputedStyle(el).outlineColor),
    'rgb(255, 255, 255)',
  )
  await key('Control+k')
  await active('Search', page.getByRole('combobox', { name: 'Search this project' }))
  await dismiss()
  await active('Build game')
  await enter('Studio settings')
  await page.getByRole('dialog', { name: 'Studio settings' }).waitFor()
  await dismiss()
  await active('Studio settings')
  await enter('Close Codex')
  await active('Open Codex')
  await key('Enter')
  await active('Ask Codex', page.getByRole('textbox', { name: 'Ask Codex' }))
  console.log('White theme, skip link, project search, chat and settings all retained visible keyboard focus.')
  await page.setViewportSize({ width: 390, height: 830 })
  await button('Open Codex').waitFor()
  await enter('Toggle sidebar')
  await active('Close menu')
  await key('Tab')
  await active('Switch project · Winter snow')
  await shot('menu')
  const selected = page.locator('.nav-buttons [aria-current=page]')
  const colors = await selected.evaluate((el) => [
    getComputedStyle(el).backgroundColor,
    getComputedStyle(el.querySelector('svg')).color,
  ])
  for (const color of colors) assert.notEqual(color, 'rgb(255, 255, 255)')
  await key('n')
  assert.equal(await page.locator('dialog[open]').count(), 0)
  await key('Tab')
  await active('Find in project')
  await key('Enter')
  await active('Search', page.getByRole('combobox', { name: 'Search this project' }))
  await dismiss()
  await active('Find in project')
  await key('Escape')
  await active('Toggle sidebar')
  await enter('Open Codex')
  await active('Ask Codex', page.getByRole('textbox', { name: 'Ask Codex' }))
  await key('Tab')
  await active('Add context or create')
  await key('Enter')
  await active('Attach image')
  await key('ArrowDown')
  await active('Build game')
  await shot('choices')
  await key('Escape')
  await active('Add context or create')
  await key('Tab')
  const mode = page.locator('.mode-button')
  await active('Mode', mode)
  await key('Enter')
  await active('Current mode', page.locator('.mode-pop [aria-pressed=true]'))
  await key('ArrowUp')
  await key('Enter')
  await active('Mode', mode)
  await key('Escape')
  await active('Open Codex')
  await enter('Toggle sidebar')
  await enter('Tool workshop')
  await active('Tool workshop', page.getByRole('main', { name: 'Tool workshop' }))
  await button('Plan an editor').waitFor()
  await key('Tab')
  assert(await page.evaluate(() => !!document.activeElement?.closest('main')))
  assert.deepEqual(errors, [])
  console.log(
    'Navigation isolated the board, kept focus through a nested search, moved between chat actions, returned to both triggers and opened a game workspace by keyboard.',
  )
} catch (error) {
  console.log(
    await page.evaluate(() => {
      const el = document.activeElement
      return [el.tagName, el.className, el.getAttribute('aria-label') || el.title || el.innerText?.slice(0, 42)]
    }),
  )
  await shot('failed')
  throw error
} finally {
  await browser.close()
}
