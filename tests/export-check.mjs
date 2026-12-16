import assert from 'node:assert/strict'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'

const checks = [
  { id: 'idle', gameId: farm.id, name: 'Wait at the stall', expect: { kind: 'playing' }, steps: [{ frames: 6 }] },
  {
    id: 'sell',
    gameId: farm.id,
    name: 'Sell one bundle',
    expect: { kind: 'score', minimum: 8 },
    steps: [{ frames: 1, keys: ['Space'] }],
  },
]
await exercise(
  'exportcheck',
  farm,
  async ({ page, click, button, save, nav, shot, load, game, requests, browser, root }) => {
    const report = page.getByRole('dialog', { name: 'Check saved game' })
    const start = async () => {
      await click('Export')
      await click('Check saved game')
    }
    const text = 'An unfinished request that should not be exported.'
    await nav('Current game')
    await page.locator('#custom-brief').fill(text)
    await start()
    await report.getByText('1 issue to review').waitFor()
    await report.getByText('Saved playtests · 1 / 2 passed').waitFor()
    await report.getByText(/Review unfinished work in/).waitFor()
    assert.equal(await button('Download anyway').count(), 1)
    await shot('issue')
    await page.setViewportSize({ width: 320, height: 712 })
    assert.ok(await report.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Open check Sell one bundle')
    const panel = page.getByRole('dialog', { name: 'Playtest checks' })
    assert.equal(await panel.getByLabel('Check name').inputValue(), 'Sell one bundle')
    await panel.getByRole('spinbutton', { name: 'Score' }).fill('4')
    await save('Save check', panel)
    await click('Close', panel)
    await start()
    await report.getByText('All checks passed').waitFor()
    await report.getByText('Saved playtests · 2 / 2 passed').waitFor()
    await click('Run again')
    await report.getByText('All checks passed').waitFor()
    await shot('ready')
    const [file] = await Promise.all([page.waitForEvent('download'), click('Download HTML')])
    const path = join(root, 'tested-game.html')
    await file.saveAs(path)
    const html = await readFile(path, 'utf8')
    assert.equal(html.includes(text), false)
    assert.equal(html.includes('Sell one bundle'), false)
    const tab = await browser.newPage({ offline: true })
    await tab.goto(pathToFileURL(path).href)
    await tab.waitForFunction(() => typeof window.render_game_to_text === 'function')
    await tab.keyboard.press('Space')
    await tab.waitForFunction(() => JSON.parse(window.render_game_to_text()).score === 4)
    await tab.close()
    assert.equal((await load()).playtests[1].expect.minimum, 4)
    assert.equal((await game()).code, farm.code)
    assert.equal(requests.length, 0)
    console.log(
      'An export check flagged unfinished work and a failing expectation, opened the exact check and downloaded only the saved, passing game.',
    )
  },
  {
    setup: (p) => {
      p.playtests = checks
    },
  },
)

await exercise(
  'exportfailure',
  { ...farm, code: 'function frame(){throw Error("No market stall")}' },
  async ({ page, click, button, shot }) => {
    await click('Export')
    await click('Check saved game')
    await page.getByText('1 issue to review').waitFor()
    await page.getByText(/Fix startup before/).waitFor()
    assert.equal(await button('Open check Sell one bundle').count(), 0)
    await shot('issue')
    await click('Back to export')
    console.log('A failed startup reports the error and skips the remaining playtests.')
  },
  {
    setup: (p) => {
      p.playtests = checks
    },
  },
)
