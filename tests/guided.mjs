import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { garden } from './fixtures/guided.ts'
let mode = 'goal',
  canceled = false
const seen = []
const space = { frames: 1, keys: ['Space'] }
const tap = { frames: 2, tap: [262, 276] }

await exercise(
  'guided',
  garden,
  async (h) => {
    const { page, click, shot, requests } = h
    await click('Current game')
    await click('Playtest checks')
    await click('Play with Codex')
    const panel = page.getByRole('dialog', { name: 'Play with Codex' })
    const label = panel.getByRole('status')
    const finished = async (title) => label.filter({ hasText: title }).waitFor()
    const start = () => click('Start playtest', panel)
    const reset = () => click('New playtest', panel)
    const goal = panel.getByLabel('Goal condition')
    const images = panel.getByLabel('Share the current frame each turn')
    const limit = panel.getByLabel('Request limit')
    const text = panel.getByLabel('Play instructions')
    assert.equal(await images.isChecked(), false)
    assert.equal(requests.length, 0)
    await goal.selectOption('score')
    await panel.getByLabel('Score', { exact: true }).fill('0')
    await start()
    await finished('Goal reached')
    assert.equal(requests.length, 0)
    await reset()
    await goal.selectOption('win')
    await limit.selectOption('1')
    await text.fill('Light both lanterns')
    await shot('setup')
    await start()
    await finished('Playtest limit reached')
    assert.equal(requests.length, 1)
    assert.equal(seen[0], false)
    assert.equal(await panel.locator('.gp-log button').count(), 2)
    await reset()
    await limit.selectOption('3')
    mode = 'invalid'
    await start()
    await finished('Playtest interrupted')
    assert.match(await panel.getByRole('alert').textContent(), /valid move/)
    assert.equal(requests.length, 2)
    await reset()
    mode = 'blocked'
    await start()
    await finished('Codex found no next move')
    assert.equal(requests.length, 3)
    await reset()
    await images.check()
    mode = 'cancel'
    await start()
    await panel.getByText('Waiting for turn 2…').waitFor()
    for (let i = 0; i < 75 && requests.length < 5; i++) await page.waitForTimeout(40)
    assert.equal(requests.length, 5)
    await click('Stop playtest')
    await finished('Playtest stopped')
    assert.equal(await panel.locator('.gp-log button').count(), 2)
    for (let i = 0; i < 75 && !canceled; i++) await page.waitForTimeout(40)
    assert.equal(canceled, true)
    await shot('stop')
    await reset()
    assert.equal(await images.isChecked(), false)
    mode = 'goal'
    // Start a new isolated service for the successful run. The production
    // service also has a six-request rolling limit for playtests.
    h.restart()
    await images.check()
    await start()
    await finished('Goal reached')
    assert.equal(requests.length, 7)
    assert.deepEqual(seen, [false, false, false, true, true, true, true])
    const current = requests.at(-1)
    assert.equal(current.states[0].measurements.frames, 0)
    assert.equal(current.states[1].measurements.frames, 2)
    assert.equal(current.round, 2)
    assert.equal(current.remainingFrames, 1798)
    assert.match(current.states[1].hint, /ArrowLeft/)
    assert.doesNotMatch(
      JSON.stringify(requests),
      /synthetic-source-only|hidden-save-data|progress|checkpoint|Signal Garden|gameId/,
    )
    assert.equal(await panel.locator('.gp-log button').count(), 3)
    await shot('finish')
    await panel.locator('.gp-log button').nth(1).click()
    assert.match(await panel.locator('.gp-screen p').innerText(), /ArrowLeft/)
    await page.setViewportSize({ width: 350, height: 790 })
    await shot('phone')
    assert.ok(await panel.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Use as check')
    const modal = page.getByRole('dialog', { name: 'Playtest checks' })
    await modal.locator('.pc-pass').waitFor()
    await h.save('Save check')
    const check = (await h.load()).playtests[0]
    assert.equal(check.name, 'Light both lanterns')
    assert.deepEqual(check.steps, [space, tap])
    await page.reload()
    await click('Current game')
    await click('Playtest checks')
    await click('Run check')
    await modal.locator('.pc-pass').waitFor()
    assert.equal(requests.length, 7)
    await shot('replay')
    await click('Close', modal)
    await h.sample('guided', await h.game())
    const tab = await h.offline()
    for (const key of ['Space', 'ArrowLeft']) {
      await tab.keyboard.down(key)
      await tab.evaluate(() => window.advanceTime(50))
      await tab.keyboard.up(key)
      await tab.evaluate(() => window.advanceTime(50))
    }
    assert.equal(await tab.evaluate(() => JSON.parse(window.render_game_to_text()).won), true)
    console.log(
      'Guided play verified goal, turn cap, malformed move, model stop, cancellation, opt-in images, two-step adaptation, save, replay and offline win.',
    )
  },
  {
    codex: async (task, n, signal) => {
      const turn = JSON.parse(task.text)
      seen.push(!!task.image)
      if (mode === 'invalid') return JSON.stringify({ note: 'Try', steps: [{ frames: 1, keys: ['Tab'] }] })
      if (mode === 'blocked') return JSON.stringify({ note: 'The path is blocked.', steps: [] })
      if (mode === 'cancel' && turn.round === 2)
        await new Promise((resolve, reject) => {
          const timer = setTimeout(resolve, 6500)
          signal.addEventListener(
            'abort',
            () => {
              canceled = true
              clearTimeout(timer)
              reject(Error('Canceled'))
            },
            { once: true },
          )
        })
      if (turn.states.at(-1).hint.includes('Space'))
        return JSON.stringify({ note: 'Start with a single press of Space.', steps: [space] })
      return JSON.stringify({ note: 'Tap the lantern on the left.', steps: [tap, space] })
    },
  },
)
