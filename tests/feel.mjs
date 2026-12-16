import { exercise } from './harness.mjs'
import assert from 'node:assert/strict'
import { farm } from './fixtures/systems.ts'
const build = {
  ...farm,
  controls: [{ key: 'tip', label: 'Bonus', min: 0, max: 10, step: 1, value: 0 }],
  code: farm.code.replace('price=crop.price*', 'price=i.settings.tip+crop.price*'),
}
const profiles = [
  { title: 'Steady start', reason: 'A tip makes early sales pay off sooner.', values: { 'settings.tip': 1 } },
  {
    title: 'Harvest rush',
    reason: 'Compare a faster pace by combining the festival bonus with a tip.',
    values: { 'settings.tip': 2, 'data.rules.double': true },
  },
]
const setup = (p) => {
  p.playtests = [
    {
      id: 'first',
      name: 'First sale',
      gameId: 'farm',
      steps: [{ keys: ['Space'], frames: 2 }],
      expect: { kind: 'score', minimum: 9 },
    },
  ]
}
await exercise(
  'feel',
  build,
  async (h) => {
    const { page, click, button, requests, shot, store, saved, game } = h
    const modal = page.getByRole('dialog', { name: 'Comparison lab' })
    const goal = page.getByRole('textbox', { name: 'How should it feel?' })
    const open = async () => {
      await click('Comparison lab')
      await modal.locator('summary').filter({ hasText: 'Explore gameplay feel' }).click()
    }
    const both = async (a, b) => {
      await page.getByLabel('Saved check', { exact: true }).selectOption('first')
      await click('Run on both')
      await page
        .locator('.lab-score')
        .nth(0)
        .filter({ hasText: a + ' / 24' })
        .waitFor()
      await page
        .locator('.lab-score')
        .nth(1)
        .filter({ hasText: b + ' / 24' })
        .waitFor()
    }
    await click('Current game')
    const brief = page.locator('#custom-brief')
    await brief.fill('Keep the original colors.')
    await open()
    await click('Try nearby values')
    await click('Try Bonus · 2 on right')
    await both(4, 6)
    assert.equal(requests.length, 0)
    await goal.fill('Add a stronger sense of acceleration.')
    await click('Suggest settings')
    await modal.getByText(/Expose acceleration/).waitFor()
    await click('Prepare control request')
    assert.match(await brief.inputValue(), /^Keep the original colors\.[\s\S]+Expose acceleration/)
    assert.equal(requests.length, 1)
    await page.reload()
    await click('Current game')
    assert.match(await brief.inputValue(), /Expose acceleration/)
    await open()
    await goal.fill('Quicker early sales but keep the crop prices intact.')
    await click('Suggest settings')
    await button('Try Harvest rush on right').waitFor()
    await shot('settings')
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Try Steady start on right')
    await click('Try Harvest rush on right')
    await both(4, 10)
    const left = page.getByLabel('Left game', { exact: true })
    await left.selectOption({ label: 'Feel · Steady start' })
    await both(5, 10)
    await shot('compare')
    assert.equal((await game()).controls[0].value, 0)
    assert.equal((await store.list()).projects[0].versions.length, 0)
    assert.equal(await page.getByLabel('Prototype name').inputValue(), 'Harvest rush')
    await click('Keep in history')
    await saved()
    await modal.getByText(/added to history/).waitFor()
    const manifest = (await store.list()).projects[0]
    assert.equal(manifest.versions[0].label, 'Prototype · Harvest rush')
    const kept = await game(manifest.versions[0].id)
    assert.equal(kept.controls[0].value, 2)
    assert.equal(kept.systems[2].value.double, true)
    assert.deepEqual(kept.systems[0], build.systems[0])
    await modal.locator('summary').filter({ hasText: 'Tune and combine settings' }).click()
    await click('Balance Crop catalog')
    const chart = page.getByRole('dialog', { name: 'Balance values' })
    await chart.getByLabel('Percent change').fill('50')
    await click('Update right game')
    await both(5, 14)
    await click('Review right game')
    await click('Apply right game')
    await saved()
    const live = await game()
    assert.equal(live.code, build.code)
    assert.equal(live.systems[0].value[0].price, 6)
    assert.equal(live.controls[0].value, 2)
    assert.equal((await store.list()).projects.length, 1)
    assert.equal(requests.length, 2)
    const tab = await h.offline()
    await tab.locator('canvas').click()
    await tab.locator('#score').filter({ hasText: '14 / 24' }).waitFor()
    await tab.close()
    await h.sample('feel', live)
    console.log(
      'Compared values locally and with suggested settings, kept 10 coins in history, combined to 14, checked shared input, mobile and offline export.',
    )
  },
  {
    setup,
    codex: async (task, n) => {
      const body = JSON.parse(task.text)
      assert.equal(body.game.code, build.code)
      assert.equal(body.game.assets, undefined)
      assert.equal(body.context, undefined)
      assert.ok(body.allowed.some((s) => s.id === 'data.rules.double'))
      return JSON.stringify(
        n === 1 ? { revision: 'Expose acceleration and braking as editable controls.' } : { profiles },
      )
    },
  },
)
