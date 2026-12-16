import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/layout.ts'
import { note, section } from '../src/model.ts'
import { readSystems } from '../src/engine/cartridge/systems.ts'

const items = readSystems([
  {
    key: 'items',
    title: 'Supply list',
    kind: 'table',
    fields: [{ key: 'name', type: 'text', label: 'Item' }],
    value: [{ name: 'Orange' }, { name: 'Blue compass' }],
  },
])
await exercise(
  'find',
  { ...harbor, systems: [...harbor.systems, ...items] },
  async (h) => {
    const { page, nav, click, save, shot, load, button } = h
    const input = page.getByRole('combobox', { name: 'Search this project' })
    async function search(query) {
      await page.keyboard.press('Control+k')
      await input.fill(query)
      await page.locator('#mf-items').getByRole('option', { selected: true }).first().waitFor()
    }
    const go = async (query) => {
      await search(query)
      await input.press('Enter')
    }
    // The button belongs to the sidebar even before the search dialog loads.
    const trigger = button('Find in project')
    const bounds = () =>
      trigger.evaluate((el) => {
        const { x, y, width, height } = el.getBoundingClientRect()
        return { x, y, width, height }
      })
    const before = await bounds()
    const fits = () => trigger.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)
    assert.ok(await fits())
    await trigger.click()
    await input.waitFor()
    await page.keyboard.press('Escape')
    await input.waitFor({ state: 'hidden' })
    assert.deepEqual(await bounds(), before, 'Opening search must not shift the sidebar')
    await page.setViewportSize({ width: 1024, height: 768 })
    assert.ok(await fits())
    await click('Toggle sidebar')
    await trigger.locator('kbd').waitFor({ state: 'hidden' })
    assert.ok((await trigger.isVisible()) && (await fits()))
    await click('Toggle sidebar')
    await trigger.locator('kbd').waitFor()
    await page.setViewportSize({ width: 1440, height: 900 })
    for (const name of [
      'Help & shortcuts',
      'Your projects',
      'Codex connection',
      'Comparison lab',
      'Playtest checks',
    ]) {
      await go(name)
      const modal = page.getByRole('dialog', { name, exact: true })
      await modal.waitFor()
      await page.keyboard.press('Escape')
      await modal.waitFor({ state: 'hidden' })
    }
    await nav('Art direction')
    await page.locator('.ml-art-empty').waitFor()
    const samples = page.getByLabel('Show sample art')
    await samples.check()
    assert.equal(await page.locator('.ml-art-gallery img').count(), 3)
    await samples.uncheck()
    await go('refuge')
    await page.locator('.gd-chapter:focus').filter({ hasText: 'Rules of the harbor' }).waitFor()
    await click('History', page.locator('.gd-nav'))
    await go('rules of the harbor')
    await page.locator('.gd-chapter:focus').waitFor()
    await go('ripple')
    await page.locator('.mini-tools').waitFor()
    await go('signals at dusk')
    await page.locator('.md-beat-title:focus').waitFor()
    await go('blue compass')
    await page.locator('input[aria-label="Item row 2"]:focus').waitFor()
    await search('lighthouse')
    await shot('search')
    await input.press('ArrowDown')
    await input.press('ArrowUp')
    await input.press('Enter')
    await page.getByLabel('Selected object').waitFor()
    assert.equal(await page.getByLabel('Selected object').inputValue(), 'beacon')
    await click('Current game')
    await button('Start game').waitFor()
    await shot('poster')
    await click('Start game')
    await page.locator('.ct-hint').filter({ hasText: 'Pier at' }).waitFor()
    await save('Save frame to storyboard')
    await nav('Art direction')
    await page.locator('.ml-art-visual').waitFor()
    assert.equal(await page.locator('.ml-art-gallery img').count(), 1)
    await save('Set as cover')
    const cover = (await load()).cover
    assert.ok(cover.startsWith('data:image/'))
    await click('Studio settings')
    await click('Match studio colors to cover art')
    await page.locator('.ml-sampled button').first().waitFor()
    await page.getByLabel('Headings').selectOption('Georgia')
    await shot('settings')
    await save('Save changes')
    const styled = await load()
    assert.equal(styled.font, 'Georgia')
    assert.notEqual(styled.accent, '#f26036')
    await page.reload()
    await click('Studio settings')
    await page.getByLabel('Game concept').fill('A new space adventure')
    await save('Save changes')
    assert.equal((await load()).accent, styled.accent)
    await click('Current game')
    await button('Start game').waitFor()
    assert.equal(await page.locator('.ct-start img').getAttribute('src'), cover)
    await shot('cover')
    await page.setViewportSize({ width: 390, height: 844 })
    await click('Toggle sidebar')
    await click('Find in project')
    await input.fill('beacon')
    await shot('phone')
    assert.ok(await page.locator('.ml-dialog').evaluate((e) => e.scrollWidth <= e.clientWidth + 1))
    await page.locator('#mf-items').getByRole('option').filter({ hasText: 'Lighthouse' }).click()
    await page.getByLabel('Selected object').waitFor()
    assert.equal(await page.getByLabel('Selected object').inputValue(), 'beacon')
    assert.equal((await h.store.list()).projects.length, 1)
    console.log(
      'Found a locked decision, canvas note, beat, editable row and 3D object by keyboard and mobile. Opted into sample art, set a captured cover and preserved its theme across reload and concept edits.',
    )
  },
  {
    setup(p) {
      p.cards.push({ ...note('Water study', 'A single ripple', 1500, 900) })
      p.sections.push({ ...section('Rules of the harbor', 'This must remain a safe refuge.'), locked: true })
      p.beats = [{ title: 'Signals at dusk', id: 'signals', image: '', notes: '' }]
    },
  },
)
