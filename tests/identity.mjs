import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
import { themes } from '../src/art/scenes.ts'
import { createConcept } from '../src/model.ts'
import { parseProject } from '../src/ai/backup.ts'
const cover = 'data:image/webp;base64,' + (await readFile('public/art/isles.webp')).toString('base64')

await exercise(
  'identity',
  farm,
  async ({ page, click, button, save, load, store, shot, saved, requests, offline }) => {
    const picker = page.locator('.project-pick')
    const dialog = page.locator('.ml-dialog')
    const poster = () => page.locator('.ct-start .ml-signature')
    const position = (el) => el.evaluate((e) => getComputedStyle(e).objectPosition)
    const narrow = async () => {
      await page.setViewportSize({ width: 320, height: 708 })
      assert.ok(await dialog.evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    }
    await click('Studio settings')
    await click('Set picture focus')
    const target = page.locator('.ml-focus-target')
    const box = await target.boundingBox()
    await target.click({ position: { x: Math.round(box.width * 0.75), y: Math.round(box.height * 0.33) } })
    assert.match(await target.getAttribute('aria-label'), /7[456]% across, 3[234]% down/)
    await target.press('Home')
    await target.press('Shift+ArrowRight')
    await target.press('Shift+ArrowUp')
    const label = await target.getAttribute('aria-label')
    assert.match(label, /60% across, 40% down/)
    await target.evaluate((e) => e.scrollIntoView({ block: 'center' }))
    await shot('crop')
    await narrow()
    await target.evaluate(async (e) => {
      e.scrollIntoView({ block: 'center' })
      await e.querySelector('img').decode()
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await save('Save changes')
    assert.deepEqual((await load()).coverFocus, { x: 60, y: 40 })
    await page.reload()
    await saved()
    assert.equal(await position(picker.locator('img')), '60% 40%')
    await click('Current game')
    assert.equal(await position(poster().locator('img')), '60% 40%')

    await click('Export')
    await click('Player setup')
    await dialog.getByLabel('Show a start screen').check()
    await click('Use studio art')
    const frame = page.frameLocator('iframe[title="Start screen preview"]')
    await frame.locator('img').waitFor()
    assert.equal(await position(frame.locator('img')), '60% 40%')
    await click('Set picture focus')
    await target.press('Shift+ArrowRight')
    await click('Done framing')
    await save('Save player')
    let project = await load()
    assert.deepEqual(project.players[0].focus, { x: 70, y: 40 })
    assert.equal(project.players[0].poster, project.cover)
    await page.keyboard.press('Escape')
    const first = await offline({ title: true })
    assert.equal(await position(first.locator('#welcome img')), '70% 40%')
    await first.close()
    await page.keyboard.press('Escape')

    await click('Studio settings')
    await dialog.getByLabel('Use project cover').uncheck()
    await click('Orchard', dialog)
    await dialog.getByLabel('Scenery').selectOption('orbit')
    await shot('choice')
    await save('Save changes')
    assert.equal((await load()).backdrop, 'orbit')
    assert.equal((await load()).cover, cover)
    assert.equal(await picker.locator('img').count(), 0)
    await click('Current game')
    await poster().locator('svg').waitFor()
    await shot('orbit')
    const ids = await Promise.all(
      themes.map(async (t, i) => {
        const p = createConcept(
          ['Bright valley', 'Driftwood cove', 'Greenwood', 'Solstice station', 'City express'][i],
          '',
          t.accent,
          t.board,
        )
        Object.assign(p, { backdrop: t.scene, font: t.font })
        await store.request({ action: 'save', project: p, id: p.id, revision: null })
        return p.id
      }),
    )
    const catalog = await store.list()
    for (const [i, id] of ids.entries()) {
      const w = catalog.projects.find((p) => p.id === id)
      assert.equal(w.style.backdrop, themes[i].scene)
      assert.equal(w.style.accent, themes[i].accent)
    }
    await page.reload()
    await saved()
    await picker.click()
    await page.getByLabel('Project order').selectOption('name')
    const pictures = dialog.locator('.project-list .project-art svg')
    assert.equal(await pictures.count(), themes.length + 1)
    assert.equal(
      new Set(
        await pictures.evaluateAll((nodes) =>
          nodes.map(
            (n) => n.querySelectorAll('path').length + ' ' + n.querySelector('stop').getAttribute('stop-color'),
          ),
        ),
      ).size >= 5,
      true,
    )
    await shot('library')
    await click('New project')
    await click('I have an idea')
    await page.getByPlaceholder('Untitled project').fill('Tidal ferry')
    await page.locator('.np-style summary').click()
    const choice = page.getByLabel('Scenery')
    assert.equal(await choice.inputValue(), 'coast')
    await click('Nebula', dialog)
    await dialog.locator('textarea').fill('Sail the seven seas and tend a floating garden.')
    assert.equal(await choice.inputValue(), 'orbit')
    await narrow()
    await page.setViewportSize({ width: 1440, height: 900 })
    await shot('new')
    await click('Close', dialog)
    if (await dialog.isVisible()) await page.keyboard.press('Escape')
    await click('Studio settings')
    await click('Tide', dialog)
    await save('Save changes')
    await click('Current game')
    await poster().locator('svg').waitFor()
    await shot('coast')
    await click('Export')
    await click('Player setup')
    await click('Use studio art')
    await frame.locator('img[src^="data:image/png"]').waitFor()
    await click('Test player')
    await click('Phone')
    await shot('title-phone')
    await click('Back to player setup')
    await save('Save player')
    project = await load()
    const player = project.players[0]
    assert.match(player.poster, /^data:image\/png/)
    assert.equal(player.focus, undefined)
    assert.equal(parseProject(JSON.stringify(project)).players[0].poster, player.poster)
    await page.keyboard.press('Escape')
    const shown = await offline({ title: true })
    await shown.locator('#welcome img').evaluate((img) => img.decode())
    assert.equal(await shown.locator('#welcome img').evaluate((img) => img.naturalWidth), 1440)
    await shot('title', shown)
    await shown.close()
    assert.equal(requests.length, 0)
    assert.equal((await store.list()).projects.length, themes.length + 1)
    console.log(
      'Project creation, five themes, independent cover and player focus, retained cover, catalog, phone and portable title art passed without contacting Codex.',
    )
  },
  {
    setup: (p) => {
      p.cover = cover
    },
  },
)
