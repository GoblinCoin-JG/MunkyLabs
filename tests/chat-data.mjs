import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, visual } from './fixtures/systems.ts'
import { currentGame } from '../src/model.ts'
const chats = []
const plan = {
  type: 'editData',
  system: 'crops',
  changes: [
    { row: 1, field: 'price', before: 4, value: 9 },
    { row: 1, field: 'season', before: 'Spring', value: 'Summer' },
  ],
}
const paired = {
  type: 'editData',
  system: 'crops',
  changes: [
    { row: 1, field: 'price', before: 10, value: 6 },
    { system: 'rules', field: 'double', before: false, value: true },
    { system: 'road', row: 1, field: 'x', before: 12, value: 24 },
  ],
}
const tool = { type: 'designTool', system: 'crops', inputs: ['rules'] }
await exercise(
  'chatdata',
  farm,
  async (h) => {
    const { page, click, save, saved, game, load, shot, requests, nav, store } = h
    const pane = page.locator('.chat-pane')
    const dialog = page.locator('dialog[open]')
    const chat = (name) => click(name, pane)
    await page.route('**/api/studio/chat', async (r) => {
      chats.push(r.request().postDataJSON())
      const action =
        chats.length === 2
          ? { ...plan, changes: [{ row: 1, field: 'price', before: 9, value: 12 }] }
          : chats.length === 3
            ? tool
            : chats.length === 4
              ? paired
              : plan
      await r.fulfill({ json: { reply: 'Proposal ' + chats.length, actions: [action] } })
    })
    async function send(text) {
      const count = chats.length + 1
      await pane.locator('textarea').fill(text)
      await chat('Send message')
      await pane.getByText('Proposal ' + count, { exact: true }).waitFor()
      await saved()
    }
    await chat('Design a tool for Crop catalog')
    assert.equal(await page.getByLabel('Game data', { exact: true }).inputValue(), 'crops')
    assert.equal(requests.length, 0)
    await nav('Crop catalog')
    if (!(await pane.locator('textarea').isVisible())) await click('Open Codex')
    await pane.locator('.mode-button').click()
    await page.getByRole('button', { name: /^Executor/ }).click()
    await send('Make mint a summer crop and sell it for nine coins.')
    assert.match(chats[0].focus, /Crop catalog/)
    const brief = JSON.parse(chats[0].context)
    assert.equal(brief.editable.find((s) => s.key === 'crops').rows.find((r) => r.row === 1).values.name, 'Mint')
    assert.ok(!chats[0].context.includes('function frame'))
    assert.equal((await game()).systems[0].value[0].price, 4)
    await pane.getByText(/Mint · Sale price · 4 → 9/).waitFor()
    await page.getByLabel('Sale price row 1').fill('8')
    await page.getByLabel('Sale price row 2').fill('15')
    await shot('proposal')
    await chat('Review values')
    await dialog.getByText(/Sale price · 4 → 9/).waitFor()
    await click('Test in game', dialog)
    await dialog.locator('.gs-player').filter({ hasText: 'Mint · 9 coins' }).waitFor()
    await dialog.locator('canvas').click()
    await dialog.locator('.gs-player').filter({ hasText: '9 / 24' }).waitFor()
    await shot('test')
    await click('Review changes', dialog)
    await save('Apply to game', dialog)
    const current = await game()
    assert.equal(current.code, farm.code)
    assert.equal(current.systems[0].value[0].price, 9)
    assert.equal(current.systems[0].value[0].season, 'Summer')
    assert.equal((await load()).messages.at(-1).applied, true)
    const [workspace] = (await store.list()).projects
    assert.equal((await game(workspace.versions[0].id)).systems[0].value[0].price, 4)
    assert.equal(requests.length, 0)
    await page
      .locator('.gs-recover')
      .filter({ hasText: /Saved 9 · Yours 8/ })
      .waitFor()
    await shot('conflict')
    await page.reload()
    await nav('Crop catalog')
    await click('Keep saved values')
    assert.equal(await page.getByLabel('Sale price row 1').inputValue(), '9')
    assert.equal(await page.getByLabel('Sale price row 2').inputValue(), '15')
    assert.equal((await game()).systems[0].value[1].price, 8)
    await page.getByRole('button', { name: /^Review changes/ }).click()
    await save('Apply to game', dialog)
    assert.equal((await game()).systems[0].value[1].price, 15)
    await send('Now set the mint price to twelve.')
    await page.getByLabel('Sale price row 1').fill('10')
    await page.getByRole('button', { name: /^Review changes/ }).click()
    await save('Apply to game', dialog)
    await page.reload()
    await saved()
    await chat('Review values')
    await pane
      .getByRole('alert')
      .filter({ hasText: /data changed/ })
      .waitFor()
    assert.equal(await dialog.count(), 0)
    assert.equal((await game()).systems[0].value[0].price, 10)
    const goal = 'Make me a chart that edits the prices for these crops.'
    await send(goal)
    await chat('Open tool brief')
    assert.equal(await page.locator('#custom-brief').inputValue(), goal)
    assert.equal(await page.getByLabel('Game data', { exact: true }).inputValue(), 'crops')
    assert.equal(requests.length, 0)
    await click('Generate')
    await page.getByRole('button', { name: 'Save to project', exact: true }).waitFor()
    assert.equal(requests.length, 1)
    assert.equal(requests[0].kind, 'tool')
    assert.equal(requests[0].system.value[0].price, 10)
    assert.equal(requests[0].inputs[0].key, 'rules')
    assert.equal(requests[0].gameSource.code, farm.code)
    assert.equal(requests[0].gameSource.systems, undefined)
    await shot('tool')
    await save('Save to project')
    const after = await load()
    assert.equal(after.messages.at(-1).applied, true)
    assert.equal(currentGame(after).code, farm.code)
    assert.equal(after.cartridges.find((c) => c.kind === 'tool').editor.system.key, 'crops')
    assert.equal((await store.list()).projects.length, 1)
    if (!(await pane.locator('textarea').isVisible())) await click('Open Codex')
    await send('Set mint to 6 coins, double festival earnings and move the barn to X 24.')
    await pane.getByText(/Mint · Sale price · 10 → 6/).waitFor()
    await pane.getByText(/Double earnings · Off → On/).waitFor()
    assert.equal((await game()).systems[2].value.double, false)
    assert.equal((await load()).messages.at(-1).applied, undefined)
    const beforeCount = (await store.list()).projects[0].versions.length
    await page.reload()
    await pane.getByRole('button', { name: 'Review values' }).last().click()
    await dialog.getByRole('heading', { name: 'Review 3 game editors' }).waitFor()
    await shot('paired')
    await click('Test in game', dialog)
    await dialog.locator('.gs-player').filter({ hasText: 'Mint · 12 coins · Harvest fair · 24,80' }).waitFor()
    await click('Review changes', dialog)
    await save('Apply to game', dialog)
    const changed = await game()
    assert.equal(changed.systems[2].value.double, true)
    assert.equal(changed.systems[0].value[0].price, 6)
    assert.equal(changed.systems[1].value[0].x, 24)
    assert.equal(changed.code, farm.code)
    assert.equal((await load()).messages.at(-1).applied, true)
    assert.equal((await store.list()).projects[0].versions.length, beforeCount + 1)
    console.log(
      'Chat sent a bounded editable context, tested a crop change for nine coins, preserved game code, rejected a stale proposal and opened an explicitly generated, connected tool without an extra game.',
    )
  },
  { model: () => visual },
)
