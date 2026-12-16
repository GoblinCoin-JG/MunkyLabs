import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { game2d } from './fixtures/stage.ts'
import { harbor } from './fixtures/layout.ts'

const flat = {
  ...game2d,
  title: 'Follow the light',
  description: 'Wait for the coral lantern to reach its ring. Tap the lantern or press Space.',
  code: `let complete=false
function frame(i){
 if (i.resume) complete=i.resume.complete
 const light=i.data.lights.find(l=>l.id==='coral')
 const arrived=light.x===640&&light.y===300&&light.rotation===90
 if(arrived&&(i.keys.Space||i.pointer.tap&&Math.abs(i.pointer.x-light.x)<30&&Math.abs(i.pointer.y-light.y)<30))complete=true
 const title=complete?'Across the bay':arrived?'Tap the coral light':'Follow the coral light'
 return {commands:[['gradient','#293947','#ac8c65'],['stage','lights',['jade','amber']],['circle',light.x,light.y,12,'#ffecc1'],['rect',280,48,400,66,'#132139dd',28],['text',title,480,81,28,'#fff7cf','center'],['text','✦',640,375,42,'#ffdb7e','center']],score:complete?1:0,goal:1,won:complete,hint:light.x+' across',measurements:{Across:light.x},checkpoint:{complete}}
}`,
}
const space = {
  ...harbor,
  title: 'Moving pier',
  code: `let won=false
function frame(i){
 const arch=i.data.coast[0]
 if(i.resume)won=i.resume.won
 const arrived=arch.x===1&&arch.y===2&&arch.z===-1&&arch.yaw===45
 if(arrived&&(i.keys.Space||i.pointer.tap))won=true
 return {score:won?1:0,goal:1,won,hint:'Gate at '+arch.x+', '+arch.y+', '+arch.z,checkpoint:{won},commands:[
 ['gradient','#234063','#efcca2'],['camera',1,6,12,0,0,0,50],
 ['box',0,-.2,0,48,.3,48,'#469899','ocean'],['box',0,-.1,0,13,.2,1,'#cc9963','pier'],
 ['layout','coast'],['text',won?'Passage found':'Touch the gate when it stops',480,64,32,'#ffffff','center']
 ]}
}`,
}

for (const [key, gameBase, spatial] of [
  ['motion', flat, false],
  ['motion3d', space, true],
]) {
  const layout = gameBase.systems[0]
  const which = spatial ? 0 : 2
  const snapshot = (tab) => tab.evaluate(() => JSON.parse(window.render_game_to_text()))
  await exercise(
    key,
    gameBase,
    async ({ page, button, click, nav, save, shot, game, sample, offline, store }) => {
      const editor = page.getByRole('dialog', { name: /^Animate ·/ })
      const control = (name) => editor.getByLabel(name, { exact: true })
      const number = async (name, n) => {
        await control(name).fill(String(n))
        await control(name).blur()
        assert.equal(Number(await control(name).inputValue()), n)
      }
      await nav(layout.title)
      if (!spatial) await click('Select layer · Coral lantern')
      await click('Animate object')
      await editor.waitFor()
      const path = control('Motion path')
      const handle = path.locator('g[data-point="1"]')
      await click('Circuit', editor)
      await click('Point 3', editor)
      await click('Move point earlier', editor)
      await click('Remove point', editor)
      await click('To start', editor)
      await click('Add point', editor)
      await button('Point 5', editor).waitFor()
      await click('Undo motion edit', editor)
      assert.equal(await button('Point 5', editor).count(), 0)
      if (spatial) await click('Rotate view', editor)
      await shot('circuit')
      await click('Slide', editor)
      await path.scrollIntoViewIfNeeded()
      const p = await handle.boundingBox()
      const start = Number(await control('Point X').inputValue())
      await page.mouse.move(p.x + p.width * 0.5, p.y + p.height * 0.5)
      await page.mouse.down()
      await page.mouse.move(p.x + p.width * 0.5 + 50, p.y + p.height * 0.5 + 28, { steps: 8 })
      await page.mouse.up()
      assert.notEqual(Number(await control('Point X').inputValue()), start)
      await click('Undo motion edit', editor)
      assert.equal(Number(await control('Point X').inputValue()), start)
      await control('Playback').selectOption('once')
      await number('Point X', spatial ? 1 : 640)
      await number(spatial ? 'Height Y' : 'Point Y', spatial ? 2 : 300)
      if (spatial) {
        await number('Point Z', -1)
        await click('Fit motion', editor)
      }
      await number('Turn (°)', spatial ? 45 : 90)
      await number('Travel (s)', 0.5)
      await number('Delay (s)', 0.1)
      await control('Timing').selectOption('linear')
      await click('Go to start', editor)
      await click('Play motion', editor)
      await button('Play motion', editor).waitFor()
      assert.equal(await control('Motion time').inputValue(), '0.6')
      await control('Motion time').fill('0.35')
      await editor.locator('output').filter({ hasText: '0.35s / 0.6s' }).waitFor()
      if (!spatial) {
        await page.waitForFunction(
          () =>
            document.querySelector('.mo-screen canvas')?.getContext('2d')?.getImageData(410, 300, 1, 1).data[0] ===
            255,
        )
      }
      await shot('midpoint')
      await page.setViewportSize({ width: 360, height: 780 })
      await shot('phone')
      assert.ok(await editor.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
      await page.setViewportSize({ width: 1440, height: 960 })
      await click('Cancel', editor)
      await click('Keep editing')
      await click('Use motion', editor)
      await click('Undo tool edit')
      await button('Animate object').waitFor()
      await click('Redo tool edit')
      await click('Edit motion')
      await click('Remove motion', editor)
      await button('Animate object').waitFor()
      await click('Undo tool edit')
      await button('Edit motion').waitFor()
      assert.equal((await game()).systems[0].value[which].motion, undefined)
      await click('Test in game')
      const dialog = page.locator('dialog[open]')
      await dialog.getByText(spatial ? 'Gate at 1, 2, -1' : '640 across', { exact: true }).waitFor()
      await dialog.locator('canvas').click({ position: { x: 5, y: 5 } })
      if (!spatial) {
        const b = await dialog.locator('canvas').boundingBox()
        await page.mouse.click(b.x + (b.width * 640) / 960, b.y + (b.height * 300) / 540)
      }
      await dialog.locator('.gs-player').filter({ hasText: 'Complete' }).waitFor()
      await shot('played')
      await click('Review changes', dialog)
      assert.match(await dialog.innerText(), /Motion · Still → Once/)
      await save('Apply to game', dialog)
      const result = await game()
      assert.equal(result.code, gameBase.code)
      assert.equal(result.systems[0].value[which].motion.points[0].x, spatial ? 3 : 460)
      assert.equal(
        (await game((await store.list()).projects[0].versions[0].id)).systems[0].value[which].motion,
        undefined,
      )
      await sample(key, result)
      await page.reload()
      await click('Export')
      await click('Check saved game')
      const ready = page.getByRole('dialog', { name: 'Check saved game' })
      await ready.getByText('Saved playtests · 1 / 1 passed').waitFor()
      await click('Back to export', ready)
      await page.keyboard.press('Escape')
      const tab = await offline()
      await tab.evaluate(() => window.advanceTime(700))
      const end = await snapshot(tab)
      if (spatial) {
        assert.deepEqual(end.entities.find((e) => e.id === 'arch').position, [1, 2, -1])
        await tab.locator('canvas').click()
      } else {
        const target = end.targets.find((t) => t.id === 'lights/coral')
        assert.equal(target.x + target.w / 2, 640)
        assert.equal(target.y + target.h / 2, 300)
        const b = await tab.locator('canvas').boundingBox()
        await tab.mouse.click(b.x + (b.width * 640) / 960, b.y + (b.height * 300) / 540)
      }
      await tab.evaluate(() => window.advanceTime(75))
      assert.equal((await snapshot(tab)).won, true)
      await shot('export', tab)
      console.log(
        key,
        'drag, orbit or pixel midpoint, travel and rotation, stage edits, history, resume, runtime and offline position all matched.',
      )
    },
    {
      setup(p) {
        p.playtests = [
          {
            id: 'moving',
            gameId: gameBase.id,
            name: 'Meet the moving object',
            steps: [
              { frames: 21, resume: true },
              { frames: 20, keys: ['Space'] },
            ],
            expect: { kind: 'win' },
          },
        ]
      },
    },
  )
}
