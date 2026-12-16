import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, visual } from './fixtures/systems.ts'
import { note, section } from '../src/model.ts'
import { ping } from './fixtures/media.ts'
const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
const shared = []
const options = {
  setup(p) {
    p.cards = [note('Old idea', 'A secret rooftop')]
    p.sections = [{ ...section('Market promise', 'No time pressure', 'Approved'), locked: true }]
    p.log = [{ at: Date.now(), reason: 'Marked a milestone' }]
    p.messages = [
      { id: 'conversation-1', role: 'user', text: 'Where do bundles go?' },
      { id: 'conversation-2', role: 'assistant', text: 'To a secret place.' },
    ]
  },
  codex(task) {
    shared.push(task.image)
    const q = JSON.parse(task.text)
    if (!q.kind) return JSON.stringify({ reply: 'A new market banner.', actions: [{ type: 'editGame' }] })
    const { title, description, controls, code } = q.kind === 'game' ? farm : visual
    return JSON.stringify({ title, description, controls }) + '\n---SOURCE---\n' + code
  },
}
await exercise(
  'context',
  {
    ...farm,
    sounds: [{ key: 'sound1', title: 'Market chime', gain: 1, audio: ping }],
    assets: [{ key: 'art1', title: 'Flag', image }],
  },
  async (h) => {
    const { page, click, button, shot, nav, requests, store, saved } = h
    const dialog = page.getByRole('dialog', { name: 'Review Codex request' })
    const choose = (name) => click(name, dialog)
    const check = (name) => dialog.getByRole('checkbox', { name, exact: true })
    const json = async () => {
      await choose('Request JSON')
      return JSON.parse(await dialog.getByLabel('Request JSON', { exact: true }).innerText())
    }
    const prompt = page.getByRole('textbox', { name: 'Ask Codex', exact: true })
    await click('Review chat context')
    await dialog.getByText(/No text yet/).waitFor()
    await choose('Clear optional')
    await dialog.getByText(/Locked decisions are excluded/).waitFor()
    await choose('Cancel')
    await prompt.fill('Make the sign at the market taller.')
    const [file] = await Promise.all([
      page.waitForEvent('filechooser'),
      (async () => {
        await click('Add context or create')
        await click('Attach image')
      })(),
    ])
    await file.setFiles({
      name: 'example.png',
      mimeType: 'image/png',
      buffer: Buffer.from(image.split(',')[1], 'base64'),
    })
    await page.locator('.chat-attach img').waitFor()
    await click('Review chat context')
    assert.ok(await check('Previous chat messages').isChecked())
    const reference = dialog.getByRole('img', { name: 'Reference to send' })
    await reference.waitFor()
    const src = await reference.getAttribute('src')
    const full = await json()
    assert.equal(full.history.length, 2)
    assert.match(full.context, /secret rooftop/)
    assert.match(full.context, /No time pressure/)
    assert.equal(full.game, undefined)
    await choose('Overview')
    for (const key of [
      'Previous chat messages',
      'Change log',
      'Canvas notes and art references',
      'Game data samples',
    ])
      await check(key).uncheck()
    await shot('chat')
    await page.setViewportSize({ width: 320, height: 700 })
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('phone')
    await choose('Summary')
    const summary = JSON.parse(await dialog.getByLabel('Summary', { exact: true }).innerText())
    assert.deepEqual(summary.discussion, [])
    assert.ok(summary.design[0].locked)
    const chat = await json()
    assert.deepEqual(chat.history, [])
    assert.doesNotMatch(chat.context, /secret|Marked a milestone|Mint|The Orchard/)
    assert.equal(requests.length, 0)
    await choose('Use these settings')
    await page.setViewportSize({ width: 1440, height: 900 })
    assert.equal(requests.length, 0)
    assert.deepEqual((await store.list()).projects[0].versions, [])
    await click('Send message')
    await button('Review edit context').waitFor()
    await saved()
    assert.deepEqual(requests[0], chat)
    assert.equal(shared[0], src)
    await click('Review edit context')
    await dialog.getByRole('img', { name: 'Reference to send' }).waitFor()
    const proposal = await json()
    assert.equal(proposal.previous.code, farm.code)
    assert.equal(proposal.sounds[0].title, 'Market chime')
    assert.equal(proposal.sprites[0].title, 'Flag')
    assert.ok(!JSON.stringify(proposal).includes('base64'))
    await choose('Cancel')
    await page.reload()
    await saved()
    await click('Current game')
    await page.locator('#custom-brief').fill('Change the player’s opening reward.')
    await page.getByLabel('Generation mode').selectOption('-1')
    await click('Use two ideas')
    await page.getByRole('textbox', { name: 'Idea A', exact: true }).fill('A bonus at each stall.')
    await page.getByRole('textbox', { name: 'Idea B', exact: true }).fill('A single large bonus.')
    await click('Review game context')
    assert.equal(await check('Previous chat messages').isChecked(), false)
    await dialog.getByText('A bonus at each stall.').waitFor()
    await shot('game')
    const first = await json()
    await choose('Idea B')
    const second = await json()
    assert.equal(first.approach, 'A bonus at each stall.')
    assert.equal(second.approach, 'A single large bonus.')
    assert.ok(!JSON.stringify(second).includes('base64'))
    await choose('Cancel')
    assert.equal(requests.length, 1)
    await click('Generate 2 ideas')
    await button('Idea B').waitFor()
    assert.deepEqual(requests.slice(1), [first, second])
    await nav('Crop catalog')
    await click('Design visual tool')
    await page.locator('.gs-inputs summary').click()
    await page.getByLabel('Include Market route').check()
    await page.locator('#custom-brief').fill('Show prices and opening locations as a market map.')
    await click('Review tool context')
    await dialog.getByText(/Market route · Read only/).waitFor()
    await shot('tool')
    const tool = await json()
    assert.equal(tool.gameSource.code, farm.code)
    assert.equal(tool.gameSource.systems, undefined)
    assert.equal(tool.inputs[0].key, 'road')
    assert.equal(tool.system.key, 'crops')
    assert.ok(!JSON.stringify(tool).includes('The Orchard'))
    assert.ok(!JSON.stringify(tool).includes('base64'))
    await choose('Use these settings')
    await click('Generate')
    await button('Save to project').waitFor()
    assert.deepEqual(requests[3], tool)
    assert.deepEqual((await store.list()).projects[0].versions, [])
    await click('Review tool context')
    await choose('Restore all')
    await choose('Use these settings')
    assert.equal(requests.length, 4)
    await page.reload()
    await saved()
    if (!(await button('Review chat context').isVisible())) await click('Open Codex')
    await click('Review chat context')
    assert.ok(await check('Previous chat messages').isChecked())
    await choose('Cancel')
    console.log(
      'Chat with an image, two game directions and an editor brief matched all four model inputs. Preview and filtering created zero requests or checkpoints.',
    )
  },
  options,
)
