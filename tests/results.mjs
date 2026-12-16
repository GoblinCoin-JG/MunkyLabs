import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
import { designMarkdown } from '../src/book/model.ts'
import { sourceContext } from '../src/custom/context.ts'

const checks = [4, 8].map((minimum) => ({
  name: 'Earn ' + minimum + ' coins',
  id: 'test-' + minimum,
  gameId: farm.id,
  steps: [{ frames: 1, keys: ['Space'] }],
  expect: { kind: 'score', minimum },
}))
await exercise(
  'results',
  farm,
  async ({ page, load, nav, click, save, shot, button, requests, store }) => {
    await nav('Design doc')
    await click('Edit Creative vision')
    const popup = page.locator('dialog.gd-modal[open]')
    await popup.locator('summary').filter({ hasText: 'Link playtest checks' }).click()
    for (const check of checks) await click('Link Check · ' + check.name, popup)
    await shot('select')
    await save('Save', popup)
    await save('Lock Creative vision')
    const report = page.getByRole('dialog', { name: 'Linked playtests' })
    const comparison = page.getByRole('dialog', { name: 'Compare linked checks' })
    const cards = page.locator('.dc-record')
    const passes = (host) => host.locator('.dc-state [data-result=pass]')
    await click('Run linked checks (2)')
    await report.getByText('1 / 2 passed', { exact: true }).waitFor()
    assert.equal(await passes(report).count(), 1)
    await shot('summary')
    await page.setViewportSize({ width: 320, height: 730 })
    assert.ok(await report.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await save('Record results', report)
    const p = await load()
    assert.deepEqual(
      p.checkResults.map((c) => c.passed),
      [true, false],
    )
    assert.equal(p.sections[0].locked, true)
    assert.match((await designMarkdown(p, true)).markdown, /Recorded playtest · Earn 8 coins · Failed/)
    assert.match(sourceContext(p), /recordedChecks/)
    await page.reload()
    await nav('Design doc')
    await cards.first().getByText('Passed', { exact: true }).waitFor()
    await cards.last().getByText('Failed', { exact: true }).waitFor()
    const fits = () =>
      cards.evaluateAll(
        (items) =>
          items.length === 2 &&
          items.every(
            (e) =>
              e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1 && e.clientHeight > 70,
          ),
      )
    assert.ok(await fits())
    await shot('recorded')
    await page.setViewportSize({ width: 320, height: 712 })
    await cards.first().scrollIntoViewIfNeeded()
    assert.ok(await fits())
    await shot('cards-phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await nav('Crop catalog')
    await page.getByLabel('Sale price row 1').fill('8')
    await click('Review changes (1)')
    const review = page.getByRole('dialog', { name: 'Review Crop catalog' })
    await review.getByText(/Test the change against/).waitFor()
    await click('Compare linked checks (2)', review)
    await comparison.getByText('Proposed · 2 / 2 passed', { exact: true }).waitFor()
    assert.equal(await passes(comparison).count(), 3)
    assert.equal(await button('Record results', comparison).count(), 0)
    await shot('compare')
    await click('Back to review', comparison)
    assert.deepEqual((await load()).checkResults, p.checkResults)
    await save('Apply to game', review)
    await nav('Design doc')
    await cards.last().getByText('Game changed', { exact: true }).waitFor()
    assert.match((await designMarkdown(await load(), true)).markdown, /Game changed/)
    await click('Run linked checks (2)')
    await report.getByText('2 / 2 passed', { exact: true }).waitFor()
    await save('Record results', report)
    const now = await load()
    assert.deepEqual(now.sections, p.sections)
    assert.ok(now.checkResults.every((c) => c.passed))
    const history = (await store.list()).projects[0].versions
    assert.deepEqual((await load(history[0].id)).checkResults, p.checkResults)
    await click('Open linked check · Earn 8 coins')
    const panel = page.getByRole('dialog', { name: 'Playtest checks' })
    assert.equal(await panel.getByLabel('Check name').inputValue(), 'Earn 8 coins')
    const notice = page.waitForEvent('dialog').then(async (d) => {
      const msg = d.message()
      await d.dismiss()
      return msg
    })
    await click('Delete check', panel)
    assert.match(await notice, /Creative vision \(locked\)/)
    await panel.getByRole('spinbutton', { name: 'Score' }).fill('10')
    await save('Save check', panel)
    await click('Close', panel)
    await nav('Design doc')
    await cards.last().getByText('Check changed', { exact: true }).waitFor()
    await cards.first().getByText('Passed', { exact: true }).waitFor()
    await shot('outdated')
    await click('Export')
    await click('Check saved game')
    const preflight = page.getByRole('dialog', { name: 'Check saved game' })
    await preflight.getByText('Saved playtests · 1 / 2 passed').waitFor()
    assert.equal(await preflight.getByText('Design · Creative vision (locked)').count(), 2)
    assert.equal(requests.length, 0)
    console.log(
      'Linked two checks to a locked decision. Compared and recorded 1/2 then 2/2 with local evidence, checkpoint restore, stale game and check alerts, linked export and protected deletion.',
    )
  },
  {
    setup(p) {
      p.playtests = checks
    },
  },
)
