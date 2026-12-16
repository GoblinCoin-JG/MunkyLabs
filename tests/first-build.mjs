import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'

const brief = { name: 'Cloud Beacon', description: 'Find the lost light in the sky.' }
for (const dimension of ['2D', '3D']) {
  await exercise(
    'first' + dimension,
    undefined,
    async (h) => {
      const { page, click, button, save, shot, nav, requests } = h
      const workspace = page.locator('.ct-root')
      const prompt = page.locator('#custom-brief')
      const mine = 'Keep the setting and make the crystal glow.'
      await page.setViewportSize({ width: 1280, height: 720 })
      await nav('Build game')
      await prompt.fill(mine)
      const design = page.getByRole('dialog', { name: /Plan an editor ·/ })
      const name = design.getByLabel('Editor name')
      await click('Design a ' + dimension + ' layout')
      await name.fill('Cloud islands')
      await click('Keep for later')
      assert.equal(await prompt.inputValue(), mine)
      await click('Open in Tool workshop')
      await design.waitFor()
      assert.equal(await name.inputValue(), 'Cloud islands')
      await name.fill('Beacon trail')
      await click('Keep for later')
      await nav('Build game')
      await page.getByRole('button', { name: /^Resume editor plan/ }).click()
      assert.equal(await name.inputValue(), 'Beacon trail')
      await shot('plan')
      await save('Save and add actions', design)
      const play = page.getByRole('dialog', { name: 'Play a layout · Beacon trail' })
      await click('Cancel', play)
      assert.equal(await prompt.inputValue(), mine)
      assert.equal((await h.load()).editorPlans.length, 1)
      await click('Beacon trail', workspace)
      await click('Review game', play)
      await page.getByText('Review your first game').waitFor()
      await page.evaluate(() => document.fonts.ready)
      const inside = async (locator) =>
        locator.evaluate((el) => {
          const host = el.closest('.ct-root').getBoundingClientRect()
          const b = el.getBoundingClientRect()
          return (
            b.top >= host.top - 1 &&
            b.bottom <= host.bottom + 1 &&
            b.left >= host.left - 1 &&
            b.right <= host.right + 1
          )
        })
      await shot('review')
      assert.ok(await inside(button('Start game')), 'Start game should be on screen at 720p')
      await click('Start game')
      const canvas = workspace.locator('.ct-stage canvas')
      const bar = workspace.locator('.ct-stage .ct-panelbar')
      await bar.filter({ hasText: '0 / 1' }).waitFor()
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      )
      assert.ok(await inside(bar), 'Game controls should be visible on start')
      assert.ok(await inside(canvas), 'Complete game area should be visible on start')
      await shot('playing')
      await click('Focus preview')
      assert.ok(await button('Apply to game').isHidden())
      await click('Direct this moment')
      const dialog = page.locator('dialog[open]').last()
      await dialog.waitFor()
      await page.keyboard.press('Escape')
      await dialog.waitFor({ state: 'hidden' })
      await button('Exit focus').waitFor()
      if (await button('Resume preview').isVisible()) await click('Resume preview')
      await canvas.press('Space')
      await bar.filter({ hasText: '1 / 1' }).waitFor()
      await shot('focus')
      await page.keyboard.press('Escape')
      await button('Apply to game').waitFor()
      assert.ok(await bar.innerText().then((t) => t.includes('1 / 1')))
      await click('Focus preview')
      await page.setViewportSize({ width: 320, height: 670 })
      assert.ok(await workspace.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      await shot('phone')
      await click('Exit focus')
      await page.setViewportSize({ width: 1280, height: 720 })
      await save('Apply to game')
      const result = await h.load()
      assert.equal(result.id, h.project.id)
      assert.equal((await h.store.list()).projects.length, 1)
      assert.equal(requests.length, 0)
      assert.equal(result.editorPlans?.length || 0, 0)
      assert.equal((await h.game()).systems[0].title, 'Beacon trail')
      console.log(
        dimension +
          ' build from concept kept the brief, resumed a plan across editors, saved the layout, tested focus, director and phone, won and applied in place.',
      )
    },
    { brief },
  )
}
