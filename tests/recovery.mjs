import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, visual } from './fixtures/systems.ts'
import { ping } from './fixtures/media.ts'

const star =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
const image = { name: 'Sun.png', mimeType: 'image/png', buffer: Buffer.from(star.split(',')[1], 'base64') }
const answer = { reply: 'Two rows of mint.', actions: [] }

await exercise(
  'recovery',
  farm,
  async ({ page, nav, load, shot, click, button, game, requests, save }) => {
    const calls = []
    let fail
    const first = new Promise((done) => {
      fail = done
    })
    await page.route('**/api/studio/chat', async (route) => {
      const msg = route.request().postDataJSON()
      calls.push(msg)
      if (calls.length === 1) {
        await first
        await route.fulfill({ status: 502, json: { error: 'No connection during the test.' } })
      } else if (calls.length === 3) {
        await route.fulfill({ status: 502, json: { error: 'Please try that question again.' } })
      } else await route.fulfill({ json: answer })
    })
    const chat = page.getByLabel('Ask Codex', { exact: true })
    const issue = 'Plan a small balcony garden.'
    const follow = 'Which herbs ripen at night?'
    await chat.fill(issue)
    await click('Send message')
    await button('Stop generating').waitFor()
    await chat.fill(follow)
    fail()
    await page.getByText('No connection during the test.').waitFor()
    assert.equal(await chat.inputValue(), follow)
    await page.reload()
    await chat.waitFor()
    assert.equal(await chat.inputValue(), follow)
    assert.equal(calls.length, 1)
    await page.getByText(/Unsent text from this tab/).waitFor()
    await chat.fill('')
    await click('Use last message')
    assert.equal(await chat.inputValue(), issue)
    await click('Send message')
    await page.getByText(answer.reply).waitFor()
    assert.equal(calls[1].history.length, 0)
    assert.equal(await page.locator('.conversation .you').count(), 1)
    const [pick] = await Promise.all([
      page.waitForEvent('filechooser'),
      (async () => {
        await click('Add context or create')
        await click('Attach image')
      })(),
    ])
    await pick.setFiles(image)
    await page.locator('.chat-attach img').waitFor()
    await chat.fill('Look at the color of this marker.')
    await click('Send message')
    await button('Restore message and image').waitFor()
    assert.equal(await page.locator('.chat-attach img').count(), 0)
    await click('Restore message and image')
    await page.locator('.chat-attach img').waitFor()
    assert.equal(calls.length, 3)
    await click('Send message')
    await page.locator('.conversation .answer').nth(1).waitFor()
    assert.equal(calls[2].image, calls[3].image)
    assert.equal(calls[3].history.length, 2)
    await shot('chat')
    await page.reload()
    await chat.waitFor()
    assert.equal(await chat.inputValue(), '')
    assert.equal(calls.length, 4)
    await click('Current game')
    const dialog = page.locator('dialog[open]')
    await click('Game art')
    await dialog.locator('.ct-art-grid button').filter({ hasText: 'Star' }).click()
    await page.getByLabel('Name for art1').fill('Sun sign')
    await click('Use in next preview', dialog)
    await page.getByText('Files staged in this tab').waitFor()
    await click('Models & sound')
    await click('Choose from this project', dialog)
    await click('Add to selection', dialog)
    await click('Use in next preview', dialog)
    await page.getByText('Files staged in this tab').waitFor()
    const [reference] = await Promise.all([page.waitForEvent('filechooser'), click('Attach reference')])
    await reference.setFiles(image)
    await page.locator('.ct-attached img').waitFor()
    await page.locator('#custom-brief').fill('Mark the day with the new sign and chime.')
    await page.reload()
    await nav('Market bar chart')
    await button('Start tool').waitFor()
    assert.equal(await button('Resume files').count(), 0)
    await nav('Current game')
    await button('Resume files').waitFor()
    assert.equal(await page.locator('.ct-attached img').count(), 0)
    assert.equal(await page.locator('.ct-art-strip').count(), 0)
    assert.equal(requests.length, 0)
    assert.equal((await game()).assets, undefined)
    await button('Resume files').scrollIntoViewIfNeeded()
    await shot('selection')
    await click('Resume files')
    await page.locator('.ct-art-strip').filter({ hasText: 'Chime' }).waitFor()
    await page.locator('.ct-art-strip img').waitFor()
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    assert.equal(requests.length, 1)
    assert.equal(requests[0].image, undefined)
    assert.doesNotMatch(JSON.stringify(requests), /base64|data:image|data:audio/)
    assert.equal(requests[0].sounds[0].title, 'Chime')
    assert.equal(requests[0].sprites[0].title, 'Sun sign')
    await save('Apply to game')
    const saved = await game()
    assert.equal(saved.assets[0].image, star)
    assert.equal(saved.sounds[0].audio, ping)
    assert.equal((await load()).messages.length, 4)
    await page.reload()
    await click('Current game')
    await click('Game art')
    await page.getByLabel('Name for art1').fill('Broken replacement')
    await page.evaluate(() => {
      window.createImageBitmap = async () => {
        throw new Error('Simulated decode failure')
      }
    })
    await click('Save artwork', dialog)
    await page.getByText('Startup check failed').waitFor()
    await dialog.getByText(/Could not decode the project artwork/).waitFor()
    assert.equal((await game()).assets[0].title, 'Sun sign')
    await click('Back to preview')
    await click('Reset staged files')
    await page.reload()
    await click('Current game')
    await click('Game art')
    await page.getByLabel('Name for art1').fill('Another title')
    await click('Use in next preview', dialog)
    await page.getByText('Files staged in this tab').waitFor()
    await page.reload()
    await click('Current game')
    await click('Discard selection')
    await page.reload()
    await click('Current game')
    await button('Start game').waitFor()
    assert.equal(await button('Resume files').count(), 0)
    assert.equal((await game()).assets[0].title, 'Sun sign')
    assert.equal(calls.length, 4)
    assert.equal(requests.length, 1)
    console.log(
      'Chat failure preserved a typed follow-up, identical retry reused the original question, files recovered on request and no reference was automatically attached.',
    )
  },
  {
    model: () => farm,
    setup(p) {
      p.mediaLibrary = { sounds: [{ key: 'sound1', title: 'Chime', gain: 0.4, audio: ping }] }
      p.cartridges.push({ ...visual, assets: [{ key: 'art1', title: 'Star', image: star }] })
    },
  },
)
