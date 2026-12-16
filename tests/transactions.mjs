import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm, visual } from './fixtures/systems.ts'
const chart = {
  ...visual,
  title: 'Festival planner',
  description: 'Set a festival price and a bonus in one change.',
  code: `
function frame(i){
 const {crops,rules,road}=i.data
 const c=crops[0],price=c.price*(rules.double?2:1)
 const change={key:'crops',value:crops.map((item,j)=>j?item:{...item,price:Math.min(30,item.price+2)})}
 const bonus={key:'rules',value:{...rules,double:true}}
 const edit=!i.pointer.tap?undefined:i.pointer.x<220 ? bonus : i.pointer.x>740?[change,{key:'road',value:road.slice().reverse()}]:[change,bonus]
 const cmds=[['gradient','#143f39','#1b5047'],['text',rules.mode,480,80,38,'#fcf6dc','center'],
 ['text','Bundle price × festival bonus',480,156,24,'#9ce6d3','center'],
 ['text',c.price+' × '+(rules.double?2:1)+' = '+price+' coins',480,228,43,'#fcf6dc','center'],
 ['rect',62,342,154,90,'#7cdcb8',12],['rect',252,342,456,90,'#f4c279',12],
 ['text','Bonus',139,387,27,'#123832','center'],['text','+2 and double sales',480,387,27,'#2c473c','center']]
 return {commands:cmds,edit,hint:'Mint pays '+price+' coins'}
}`,
}
await exercise(
  'transactions',
  farm,
  async (h) => {
    const { page, click, button, nav, game, load, save, store, shot, requests, sample } = h
    const dialog = page.locator('dialog[open]')
    const input = (name) => page.getByLabel(name, { exact: true })
    const versions = async () => (await store.list()).projects[0].versions
    const hint = (price) =>
      page
        .locator('.ct-hint')
        .filter({ hasText: 'Mint pays ' + price + ' coins' })
        .waitFor()
    const tap = async (x) => {
      const canvas = page.locator('.ct-stage canvas')
      const b = await canvas.boundingBox()
      await canvas.click({ position: { x: b.width * x, y: b.height * 0.72 } })
    }
    await nav('Crop catalog')
    await click('Design visual tool')
    await page.locator('.gs-inputs summary').click()
    await input('Include Market route').check()
    await input('Include Festival rules').check()
    const allow = input('Allow edits to Festival rules')
    assert.equal(await allow.isChecked(), false)
    await allow.check()
    await input('Include Festival rules').uncheck()
    await input('Include Festival rules').check()
    assert.equal(await allow.isChecked(), false)
    await allow.check()
    await page.locator('#custom-brief').fill('Change the mint price and bonus together. Read the route only.')
    await shot('choose')
    await page.setViewportSize({ width: 320, height: 712 })
    assert.ok(await page.locator('.ct-prompt').evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Generate')
    await button('Save to project').waitFor()
    assert.deepEqual(requests[0].editableInputs, ['rules'])
    assert.deepEqual(
      requests[0].inputs.map((s) => s.key),
      ['road', 'rules'],
    )
    await save('Save to project')
    assert.deepEqual((await load()).cartridges[1].editor.editableInputs, ['rules'])
    assert.match(
      await page.locator('.ct-copy').filter({ hasText: 'Edits' }).innerText(),
      /Crop catalog, Festival rules.*Also reads Market route/,
    )
    await click('Open editor · Market route')
    await button('Open tool · Festival planner').waitFor()
    assert.match(await page.locator('.wc-related').innerText(), /Read only/)
    await click('Open tool · Festival planner')
    await click('Open editor · Festival rules')
    assert.match(await page.locator('.wc-related').innerText(), /Can edit/)
    await click('Back to workshop')
    const catalog = page.locator('.ws-custom-list')
    assert.match(
      await catalog.innerText(),
      /Connected[\s\S]*Edits Crop catalog, Festival rules[\s\S]*Reads Market route/,
    )
    await shot('connections')
    await click('Festival planner', catalog)
    await click('Start tool')
    await hint(4)
    await tap(0.15)
    await hint(8)
    await page.getByRole('button', { name: /^Review changes/ }).click()
    assert.match(await dialog.innerText(), /Review Festival rules/)
    await click('Back to editor', dialog)
    await click('Discard changes')
    await click('Start tool')
    await hint(4)
    await tap(0.5)
    await hint(12)
    await shot('proposal')
    assert.equal((await game()).systems[0].value[0].price, 4)
    assert.equal((await game()).systems[2].value.double, false)
    await page.reload()
    await nav(chart.title)
    await click('Resume adjustments')
    await click('Start tool')
    await hint(12)
    await click('Test in game')
    await dialog.getByText(/Mint · 12 coins/).waitFor()
    await dialog.locator('canvas').click()
    await dialog.locator('.gs-player').filter({ hasText: '12 / 24' }).waitFor()
    await click('Review changes', dialog)
    const report = await dialog.innerText()
    assert.match(report, /Crop catalog · Row 1 · Sale price · 4 → 6/)
    assert.match(report, /Festival rules · Double earnings · Off → On/)
    assert.doesNotMatch(report, /Market route/)
    await shot('review')
    const count = (await versions()).length
    await save('Apply to game', dialog)
    assert.equal((await versions()).length, count + 1)
    const build = await game()
    assert.deepEqual(build.systems[1], farm.systems[1])
    assert.equal(build.systems[0].value[0].price, 6)
    assert.equal(build.systems[2].value.double, true)
    assert.equal(build.code, farm.code)
    assert.deepEqual((await game((await versions())[0].id)).systems, farm.systems)
    await sample('transaction', build)
    await page.reload()
    await nav(chart.title)
    await click('Start tool')
    await hint(12)
    await tap(0.93)
    await page
      .getByText(/only propose changes to Crop catalog, Festival rules/)
      .first()
      .waitFor()
    assert.deepEqual(await game(), build)
    assert.equal((await versions()).length, count + 1)
    assert.equal(await button('Discard changes').count(), 0)
    console.log(
      'A tool changed two editors, resumed on reload, paid 12 instead of 4 and applied one checkpoint. An attempted read-only edit produced no partial change.',
    )
  },
  { model: () => ({ ...chart, editor: { gameId: 'fake', editableInputs: ['road'] } }) },
)
