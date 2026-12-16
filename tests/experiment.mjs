import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { exercise } from './harness.mjs'
import { farm, board } from './fixtures/systems.ts'
const market = {
  ...farm,
  systems: [...farm.systems, board],
  code: farm.code.replace(
    'return {score:total',
    'return {measurements:{"Unit price":price,"Margin":total-6},score:total',
  ),
}
const checks = [
  { id: 'income', name: 'Earn at least eight', expect: { kind: 'score', minimum: 8 } },
  {
    id: 'fair',
    name: 'Affordable at ten',
    expect: { kind: 'measurement', name: 'Unit price', compare: 'atMost', value: 10 },
  },
].map((c) => ({ ...c, gameId: market.id, steps: [{ keys: ['Space'], frames: 1 }] }))
await exercise(
  'experiment',
  market,
  async ({ page, click, button, nav, game, root, save, load, store, requests, shot, offline, sample }) => {
    const before = await game()
    await nav('Current game')
    await click('Comparison lab')
    await click('Balance experiment')
    const dialog = page.getByRole('dialog', { name: 'Balance experiment' })
    const select = dialog.getByLabel('Setting to vary')
    const run = async (n) => {
      await click('Run experiment', dialog)
      await dialog.getByText(n + ' / ' + n + ' replays', { exact: true }).waitFor()
    }
    await select.selectOption('data/board/tile')
    await click('Column 2 · Row 3 · Sand', dialog)
    await run(4)
    await dialog.getByRole('button', { name: 'Inspect Grove' }).waitFor()
    await shot('tiles')
    await select.selectOption('data/rules/double')
    await run(2)
    await click('Inspect On', dialog)
    await dialog.getByText('Now passing · Earn at least eight').waitFor()
    await select.selectOption('data/crops/price')
    await dialog.getByLabel('Experiment item').selectOption('1')
    assert.match(await dialog.innerText(), /Saved · 8/)
    await dialog.getByLabel('Experiment item').selectOption('0')
    await dialog.getByRole('spinbutton', { name: 'From' }).fill('0')
    assert.ok(await button('Run experiment', dialog).isDisabled())
    await dialog.getByRole('spinbutton', { name: 'From' }).fill('2')
    await dialog.getByRole('spinbutton', { name: 'To', exact: true }).fill('14')
    await dialog.getByLabel('Samples').selectOption('5')
    await dialog.getByLabel('Affordable at ten').check()
    await shot('setup')
    await click('Run experiment', dialog)
    await click('Stop experiment', dialog)
    await dialog.getByText('Experiment stopped', { exact: true }).waitFor()
    assert.equal(await button('Try on right', dialog).count(), 0)
    await click('Run again', dialog)
    await dialog.getByText('12 / 12 replays', { exact: true }).waitFor()
    await click('Inspect 11', dialog)
    await dialog.getByText('New failure · Affordable at ten').waitFor()
    await click('Inspect 8', dialog)
    assert.match(await button('Inspect 8', dialog).innerText(), /2\/2/)
    await dialog.getByLabel('Final reading').selectOption('m/Margin')
    await dialog.getByText(/Margin · Game reading · \+4 from saved/).waitFor()
    await shot('chart')
    await click('Save setup', dialog)
    await dialog.getByLabel('Experiment name').fill('Mint price study')
    await save('Add to project tools', dialog)
    assert.equal((await load()).experiments[0].checks.length, 2)
    assert.equal((await load()).experiments[0].description, 'Crop catalog / Row 1 · Mint / Sale price')
    await dialog.getByText('Added to Project tools.').waitFor()
    const [file] = await Promise.all([page.waitForEvent('download'), click('Save CSV', dialog)])
    const csv = join(root, 'test.csv')
    await file.saveAs(csv)
    const data = await readFile(csv, 'utf8')
    assert.equal(data.trim().split(/\r?\n/).length, 13)
    assert.match(data, /Reading · Margin/)
    assert.match(data, /,8,"No","Earn at least eight","Score at least 8","Passed",8,24/)
    await page.setViewportSize({ width: 320, height: 730 })
    assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await button('Inspect 8', dialog).scrollIntoViewIfNeeded()
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Try on right', dialog)
    const lab = page.getByRole('dialog', { name: 'Comparison lab' })
    assert.match(await lab.getByLabel('Right game', { exact: true }).inputValue(), /^experiment\//)
    assert.ok(await button('Review right game', lab).isDisabled())
    await click('Balance experiment')
    await dialog.getByText('12 / 12 replays', { exact: true }).waitFor()
    await click('Back to lab')
    await lab.getByLabel('Saved check', { exact: true }).selectOption('income')
    await click('Run on both', lab)
    await lab
      .locator('.lab-score')
      .last()
      .filter({ hasText: /Passed/ })
      .waitFor()
    await lab
      .locator('.lab-score')
      .first()
      .filter({ hasText: /Failed/ })
      .waitFor()
    await shot('both')
    assert.deepEqual(before, await game())
    await click('Review right game', lab)
    await save('Apply right game', lab)
    const applied = await game()
    assert.equal(applied.systems[0].value[0].price, 8)
    assert.equal(applied.code, before.code)
    assert.deepEqual(applied.systems.slice(1), before.systems.slice(1))
    assert.deepEqual((await load()).playtests, checks)
    const versions = (await store.list()).projects[0].versions
    assert.equal(versions.length, 1)
    assert.deepEqual(await game(versions[0].id), before)
    assert.equal(requests.length, 0)
    await page.reload()
    await nav('Mint price study')
    await dialog.getByText('0 / 10 replays', { exact: true }).waitFor()
    assert.equal(await dialog.getByRole('spinbutton', { name: 'From' }).inputValue(), '2')
    assert.ok(await dialog.getByLabel('Affordable at ten').isChecked())
    await shot('reopened')
    await click('Back to lab')
    await click('Close lab')
    await click('Arrange project tools')
    await click('Pin · Mint price study')
    await save('Save layout')
    await nav('Crop catalog')
    await click('Move row 1 down')
    await page.getByRole('button', { name: /^Review changes/ }).click()
    await save('Apply to game', page.getByRole('dialog', { name: 'Review Crop catalog' }))
    await page.keyboard.press('Control+k')
    const lookup = page.getByRole('combobox', { name: 'Search this project' })
    await lookup.fill('Mint price study')
    await lookup.press('Enter')
    await dialog.getByText(/The item moved to Crop catalog/).waitFor()
    assert.equal(await dialog.getByLabel('Experiment item').inputValue(), '1')
    await shot('moved')
    await click('Back to lab')
    await click('Close lab')
    await nav('Crop catalog')
    await click('Remove row 2')
    await page.getByRole('button', { name: /^Review changes/ }).click()
    await page.getByText(/saved experiment will need to be reconnected/).waitFor()
    await save('Apply to game', page.getByRole('dialog', { name: 'Review Crop catalog' }))
    await nav('Mint price study')
    await button('Reconnect Mint price study', lab).waitFor()
    await shot('disconnected')
    await click('Reconnect Mint price study', lab)
    await dialog.getByLabel('Experiment name').waitFor({ state: 'hidden' })
    await click('Save setup', dialog)
    await dialog.getByLabel('Experiment name').fill('Plum prices')
    await save('Update setup', dialog)
    assert.equal((await load()).experiments.length, 1)
    await click('Back to lab')
    await click('Close lab')
    await nav('Plum prices')
    await dialog.getByText('Plum prices', { exact: true }).waitFor()
    await click('Back to lab')
    await lab.locator('summary').filter({ hasText: 'Saved experiments' }).click()
    page.once('dialog', (d) => d.accept())
    await save('Remove experiment Plum prices', lab)
    assert.deepEqual((await load()).toolLayout.pinned, [])
    await click('Close lab')
    assert.equal((await load()).experiments.length, 0)
    assert.equal((await game()).systems[0].value[0].name, 'Plum')
    await sample('experiment', applied)
    const tab = await offline()
    await tab.keyboard.press('Space')
    await tab.waitForFunction(() => JSON.parse(window.render_game_to_text()).score === 8)
    console.log(
      'Compared map tiles, a switch and six different prices under two checks. Stopped and reran, inspected negative readings, downloaded 12 CSV rows, tested the best price on both sides and verified a single version and export.',
    )
  },
  {
    setup(p) {
      p.playtests = checks
    },
  },
)
