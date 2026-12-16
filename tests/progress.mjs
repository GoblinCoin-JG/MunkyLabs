import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, visual } from './fixtures/systems.ts'

await exercise(
  'progress',
  farm,
  async ({ page, nav, click, button, saved, requests, shot, load, game, store }) => {
    const dialog = page.getByRole('dialog', { name: 'Work in progress' })
    const entry = (label) => dialog.locator('.wp-list>button').filter({ hasText: label })
    const chat = page.getByLabel('Ask Codex', { exact: true })
    const input = (name) => page.getByLabel(name, { exact: true })
    const brief = page.locator('#custom-brief')
    const stats = { chats: 0 }
    await page.route('**/api/studio/chat', async (r) => {
      stats.chats++
      await r.fulfill({
        json: {
          reply: 'Mint could sell for eight coins.',
          actions: [
            { type: 'editData', system: 'crops', changes: [{ row: 1, field: 'price', before: 4, value: 8 }] },
          ],
        },
      })
    })
    await nav('Work in progress')
    await dialog.getByText('Nothing waiting for review').waitFor()
    await click('Close', dialog)
    await chat.fill('Double the price of mint.')
    await click('Send message')
    await button('Review values').waitFor()
    await saved()
    const idea = 'Which plants should be rare?'
    await chat.fill(idea)
    await nav('Crop catalog')
    await click('Design visual tool')
    await page.locator('.gs-inputs summary').click()
    await input('Include Market route').check()
    await input('Include Festival rules').check()
    await input('Allow edits to Festival rules').check()
    const prompt = 'Compare prices with the festival bonus along the road.'
    await brief.fill(prompt)
    await nav('Crop catalog')
    await input('Sale price row 1').fill('7')
    await nav('Current game')
    await brief.fill('Try a mint-colored sky over the market.')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    await page.reload()
    await nav('Work in progress')
    await entry('Preview to review').waitFor()
    await entry('Tool connections').waitFor()
    await entry('Unapplied data').waitFor()
    await entry('Unsent message').waitFor()
    await entry('Chat proposal').waitFor()
    await shot('list')
    await page.setViewportSize({ width: 320, height: 712 })
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await entry('Chat proposal').click()
    await page.locator('.answer:focus').waitFor()
    assert.equal(await chat.inputValue(), idea)
    await nav('Work in progress')
    await entry('Unsent message').click()
    await page.locator('.chat-pane textarea:focus').waitFor()
    await nav('Work in progress')
    await entry('Unapplied data').click()
    assert.equal(await input('Sale price row 1').inputValue(), '7')
    assert.equal((await game()).systems[0].value[0].price, 4)
    await nav('Work in progress')
    await entry('Tool connections').click()
    await button('Resume connections').waitFor()
    assert.equal(await input('Game data').inputValue(), '')
    assert.equal(await button('Generate').isDisabled(), true)
    assert.equal(await brief.inputValue(), prompt)
    await shot('plan')
    await click('Resume connections')
    assert.equal(await input('Game data').inputValue(), 'crops')
    await page.locator('.gs-inputs summary').click()
    assert.equal(await input('Allow edits to Festival rules').isChecked(), true)
    assert.equal(await input('Allow edits to Market route').isChecked(), false)
    assert.equal(requests.length, 1)
    await click('Generate')
    await button('Save to project').waitFor()
    assert.deepEqual(requests[1].editableInputs, ['rules'])
    assert.deepEqual(
      requests[1].inputs.map((x) => x.key),
      ['road', 'rules'],
    )
    assert.equal(requests[1].system.value[0].price, 4)
    await page.reload()
    await page.locator('.project-pick').waitFor()
    await page.keyboard.press('Control+k')
    await page.getByRole('combobox', { name: 'Search this project' }).fill('Work in progress')
    await page.keyboard.press('Enter')
    await entry('Unapplied data').waitFor()
    assert.equal(await entry('Preview to review').count(), 2)
    assert.equal(await entry('Tool connections').count(), 0)
    await entry('mint-colored sky').click()
    await button('Apply to game').waitFor()
    assert.equal(stats.chats, 1)
    assert.equal(requests.length, 2)
    assert.equal((await load()).cartridges.length, 1)
    assert.equal((await store.list()).projects[0].versions.length, 0)
    console.log(
      'Reopened chat, proposed changes, game preview, editor and connected tool from one project. No hidden requests, saves or inherited edit permissions.',
    )
  },
  { model: (m) => (m.kind === 'tool' ? visual : farm) },
)
