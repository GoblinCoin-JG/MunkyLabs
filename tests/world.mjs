import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/layout.ts'
import { sourceContext } from '../src/custom/context.ts'
import { worldIndex } from '../src/book/world.ts'
import { currentGame } from '../src/model.ts'

await exercise(
  'world',
  harbor,
  async (h) => {
    const { page, click, nav, save, shot, load, store } = h
    const label = (s) => page.getByLabel(s, { exact: true })
    const detail = page.locator('.wg-detail')
    const selectItem = async (name) => page.locator('.wg-list button').filter({ hasText: name }).click()
    const expectItem = async (name) => detail.getByRole('heading', { name, exact: true }).waitFor()
    async function find(q) {
      await page.keyboard.press('Control+k')
      const input = label('Search this project')
      await input.fill(q)
      await page.locator('#mf-items').getByRole('option', { selected: true }).first().waitFor()
      await input.press('Enter')
    }
    async function review() {
      await page.getByRole('button', { name: /^Review changes/ }).click()
      await page.locator('dialog[open]').waitFor()
    }
    await nav('Design doc')
    await click('World', page.locator('.gd-nav'))
    await selectItem('Coral arch')
    await expectItem('Coral arch')
    assert.match(await detail.innerText(), /Limestone arch/)
    assert.match(await detail.innerText(), /First delivery/)
    await click('New entry')
    await label('Name').fill('Sera')
    await label('World notes').fill('The last keeper of the tide clock.')
    await page
      .getByRole('combobox', { name: 'Illustration', exact: true })
      .selectOption({ label: 'Harbor keeper · Artwork' })
    await save('Save entry')
    await expectItem('Sera')
    await click('Add relationship')
    await page.getByPlaceholder('Lives in, requires, unlocks…').fill('Lives in')
    await page
      .getByRole('combobox', { name: 'Related subject', exact: true })
      .selectOption({ label: 'Lighthouse · Harbor layout' })
    await save('Save relationship')
    assert.equal((await load()).world.links.length, 1)
    await shot('character')
    await detail.locator('.wg-edge button').filter({ hasText: 'Lighthouse' }).click()
    await expectItem('Lighthouse')
    await click('Add note', detail)
    await label('World notes').fill('The light must stay on until dawn.')
    await save('Save note')
    await click('Open editor', detail)
    assert.equal(await label('Selected object').inputValue(), 'beacon')
    await label('Object name').fill('East light')
    await label('X').fill('4')
    await review()
    assert.doesNotMatch(await page.locator('dialog[open]').innerText(), /will need to be reconnected/)
    await save('Apply to game')
    await page.reload()
    await h.saved()
    await find('tide clock')
    await expectItem('Sera')
    assert.match(await detail.innerText(), /East light/)
    assert.match(JSON.parse(sourceContext(await load())).world.join('\n'), /Sera → Lives in → East light/)
    await detail.locator('.wg-edge button').filter({ hasText: 'East light' }).click()
    await expectItem('East light')
    assert.match(await detail.innerText(), /light must stay on/)
    assert.match(await detail.innerText(), /X 4/)
    const [file] = await Promise.all([page.waitForEvent('download'), click('Export Markdown')])
    const md = await readFile(await file.path(), 'utf8')
    assert.match(md, /Sera → Lives in → East light/)
    assert.match(md, /tide clock/)
    await shot('linked')
    await click('Open editor', detail)
    await click('Remove object')
    await review()
    await page
      .locator('.ct-impact-banner')
      .filter({ hasText: /will need to be reconnected/ })
      .waitFor()
    await save('Apply to game')
    assert.equal(worldIndex(await load()).missing.length, 1)
    assert.equal(worldIndex(await load()).missing[0].title, 'East light')
    await nav('Design doc')
    await click('Design review')
    await click('Review links')
    await detail.getByText('Unavailable', { exact: true }).waitFor()
    await shot('missing')
    await click('Reconnect subject')
    await page
      .getByRole('combobox', { name: 'Replacement', exact: true })
      .selectOption({ label: 'Coral arch · Harbor layout' })
    await save('Reconnect')
    await expectItem('Coral arch')
    assert.match(await detail.innerText(), /light must stay on/)
    const result = await load()
    assert.equal(worldIndex(result).missing.length, 0)
    assert.equal(result.world.links[0].to.title, 'Coral arch')
    assert.equal(currentGame(result).systems[0].value.length, 2)
    const [workspace] = (await store.list()).projects
    assert.equal(workspace.versions[0].label, 'Before reconnecting world links')
    assert.equal(worldIndex(await load(workspace.versions[0].id)).missing.length, 1)
    await page.setViewportSize({ width: 390, height: 844 })
    await find('tide clock')
    await expectItem('Sera')
    assert.ok(await page.locator('.gd-scroll').evaluate((n) => n.scrollWidth <= n.clientWidth + 1))
    await shot('mobile')
    await click('Discuss in Codex', detail)
    assert.match(await page.locator('.chat-pane textarea').inputValue(), /Sera → Lives in → Coral arch/)
    assert.deepEqual((await load()).messages, [])
    console.log(
      'World guide connected a character, art, mission and 3D layout. Notes followed a rename and move. Removing the object flagged its links. Reconnection, checkpoint, Markdown, chat draft and phone search passed.',
    )
  },
  {
    setup(p) {
      p.references = [{ id: 'portrait', title: 'Harbor keeper', image: '/art/courier.webp', colors: ['#feee9a'] }]
      p.beats = [
        {
          id: 'dock',
          title: 'First delivery',
          notes: 'Meet at the arch',
          image: '/art/isles.webp',
          subject: { game: harbor.id, object: 'arch', layout: 'coast' },
          objective: { goal: 'Walk to the arch', trigger: 'Arrive', target: 'arch', outcome: 'Meet the keeper' },
        },
      ]
    },
  },
)
