import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
const keyboard = { ...farm, code: farm.code.replace('i.keys.Space||i.pointer.tap', 'i.keys.Space') }
const pointer = { ...farm, code: farm.code.replace('i.keys.Space||i.pointer.tap', 'i.pointer.tap') }
const checks = [
  {
    id: 'keys',
    gameId: farm.id,
    name: 'Keyboard sale',
    steps: [{ frames: 2, keys: ['Space'] }],
    expect: { kind: 'score', minimum: 4 },
  },
  {
    id: 'tap',
    gameId: farm.id,
    name: 'Tap sale',
    steps: [{ frames: 2, tap: [320, 240] }],
    expect: { kind: 'score', minimum: 4 },
  },
  { id: 'start', gameId: farm.id, name: 'Still open', steps: [{ frames: 12 }], expect: { kind: 'playing' } },
]
let release
const hold = new Promise((done) => {
  release = done
})
await exercise(
  'repair',
  keyboard,
  async (h) => {
    const { page, click, button, requests, store, game, load, save, shot, sample } = h
    const modal = page.locator('dialog[open]')
    const history = async () => (await store.list()).projects[0].versions
    await click('Current game')
    await click('Playtest checks')
    await click('Run saved checks')
    await modal.getByText('1 of 3 checks failed').waitFor()
    await click('Test a fix with Codex')
    assert.equal(requests.length, 0)
    await modal.getByText('View first request').click()
    const text = await modal.locator('pre').innerText()
    assert.match(text, /Tap 320, 240/)
    assert.doesNotMatch(text, /function frame|base64/)
    await modal.getByText('View first request').click()
    const requested = page.waitForRequest((r) => r.url().endsWith('/api/studio/cartridge'))
    await click('Request and test one fix')
    await requested
    await click('Stop repair')
    release()
    await modal.getByText(/Stopped. Your saved game/).waitFor()
    assert.equal((await history()).length, 0)
    await modal.locator('textarea:visible').fill('Keep the keyboard working and preserve the four coin price.')
    await page.getByLabel('Attempt limit').selectOption('2')
    await shot('request')
    await click('Request and test up to two fixes')
    await button('Review attempt 2').waitFor({ timeout: 45000 })
    const result = await modal.innerText()
    assert.match(result, /New failure/)
    assert.match(result, /Attempt 1 · 2 \/ 3 passed/)
    assert.match(result, /Attempt 2 · 3 \/ 3 passed/)
    assert.match(result, /All checks passed/)
    assert.equal(requests.length, 3)
    assert.match(requests[1].message, /Keep the keyboard working/)
    assert.match(requests[2].message, /New failures to avoid.*Keyboard sale/)
    assert.equal(requests[2].previous.code, keyboard.code)
    assert.ok(requests.every((r) => r.image === undefined))
    assert.equal((await history()).length, 0)
    assert.equal((await game()).code, keyboard.code)
    await shot('comparison')
    await page.setViewportSize({ width: 320, height: 800 })
    assert.ok(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('narrow')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Review attempt 2')
    await button('Apply to game').waitFor()
    await button('Repair checks · 3 / 3 passed').waitFor()
    assert.equal((await game()).code, keyboard.code)
    assert.equal(requests.length, 3)
    await page.reload()
    await click('View generation')
    await button('Apply to game').waitFor()
    await click('Repair checks · 3 / 3 passed')
    await click('Run saved checks', modal)
    await modal.getByText(/Draft · 3 \/ 3 passed/).waitFor()
    assert.equal(await button('Test a fix with Codex').count(), 0)
    await click('Back to check')
    await click('Close', modal)
    await save('Apply to game')
    const after = await game()
    assert.equal(after.code, farm.code)
    assert.equal(after.title, keyboard.title)
    assert.deepEqual(after.systems, farm.systems)
    assert.deepEqual((await load()).playtests, checks)
    const versions = await history()
    assert.equal(versions.length, 1)
    assert.equal((await game(versions[0].id)).code, keyboard.code)
    await sample('repair', after)
    await click('Current game')
    await click('Playtest checks')
    await click('Run saved checks')
    await modal.getByText(/Saved game · 3 \/ 3 passed/).waitFor()
    assert.equal(await button('Test a fix with Codex').count(), 0)
    assert.equal(requests.length, 3)
    console.log(
      'Stopped an in-flight repair, caught a keyboard regression, retried from the saved game, passed 3/3 checks, reopened the draft and applied only after explicit approval.',
    )
  },
  {
    setup(project) {
      project.playtests = checks
    },
    model: async (_, n, route) => {
      if (n === 1) {
        await hold
        await route.abort().catch(() => {})
        return
      }
      return { ...(n === 2 ? pointer : farm), title: 'Ignore revised title', systems: undefined }
    },
  },
)
