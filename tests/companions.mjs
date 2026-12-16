import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { exercise } from './harness.mjs'
import { farm, visual } from './fixtures/systems.ts'

const simulation = {
  ...visual,
  title: 'Harvest forecast',
  description: 'Compare 30 days of sales using the festival bonus. Tap a crop to adjust its price.',
  code: visual.code
    .replace("'Market prices'", "'30 days of sales'")
    .replace('String(item.price)', 'String(item.price*30*(i.data.rules.double?2:1))')
    .replace("'Price '+crops[0].price", "'Mint · '+crops[0].price*30*(i.data.rules.double?2:1)+' coins'")
    .replace(
      'const edit=i.pointer.tap',
      "const edit=i.pointer.tap&&i.pointer.x<90 ? {key:'rules',value:{...i.data.rules,double:false}} : i.pointer.tap",
    ),
}
const apply = async ({ page, save }) => {
  await page.getByRole('button', { name: /^Review changes/ }).click()
  const modal = page.locator('dialog[open]')
  await save('Apply to game', modal)
  await modal.waitFor({ state: 'detached' })
}
await exercise(
  'companions',
  farm,
  async (h) => {
    const { nav, page, click, button, requests, save, game, load, shot, browser, root, sample } = h
    await nav('Crop catalog')
    await click('Design visual tool')
    await page.locator('.gs-inputs summary').click()
    await page.getByLabel('Include Festival rules').check()
    assert.equal(await page.getByLabel('Include Market route').isChecked(), false)
    await page
      .locator('#custom-brief')
      .fill('Compare one month of sales. Use the festival bonus to calculate income.')
    await shot('select')
    await click('Generate')
    await button('Save to project').waitFor()
    assert.equal(requests[0].system.key, 'crops')
    assert.deepEqual(requests[0].inputs, [farm.systems[2]])
    assert.equal(requests[0].gameSource.code, farm.code)
    assert.equal(requests[0].gameSource.systems, undefined)
    await save('Save to project')
    const hint = (n) =>
      page
        .locator('.ct-hint')
        .filter({ hasText: 'Mint · ' + n + ' coins' })
        .waitFor()
    await click('Start tool')
    await hint(120)
    assert.deepEqual((await load()).cartridges[1].editor.inputs, [farm.systems[2]])
    await nav('Festival rules')
    await page.getByRole('switch', { name: 'Double earnings' }).click()
    await apply(h)
    await page.reload()
    await nav('Harvest forecast')
    await click('Start tool')
    await hint(240)
    await shot('live')
    const canvas = page.locator('.ct-stage canvas')
    const box = await canvas.boundingBox()
    await canvas.click({ position: { x: box.width * 0.24, y: box.height * 0.62 } })
    await hint(300)
    assert.equal((await game()).systems[0].value[0].price, 4)
    await apply(h)
    const current = await game()
    assert.equal(current.systems[0].value[0].price, 5)
    assert.equal(current.systems[2].value.double, true)
    assert.deepEqual(current.systems[1], farm.systems[1])
    await sample('companion', {
      ...simulation,
      editor: { gameId: current.id, system: current.systems[0], inputs: [current.systems[2]] },
    })
    const [out] = await Promise.all([page.waitForEvent('download'), click('Export HTML')])
    const path = join(root, 'forecast.html')
    await out.saveAs(path)
    const tab = await browser.newPage({ offline: true })
    tab.setDefaultTimeout(10000)
    await tab.goto(pathToFileURL(path).href)
    await tab.locator('#hint').filter({ hasText: 'Mint · 300 coins' }).waitFor()
    await tab.locator('canvas').click({ position: { x: 10, y: 120 } })
    await tab.locator('#hint').filter({ hasText: 'only propose changes to Crop catalog' }).waitFor()
    await tab.close()
    await page.locator('.gs-inputs summary').click()
    assert.equal(await page.getByLabel('Include Festival rules').isChecked(), true)
    await page.getByLabel('Include Festival rules').uncheck()
    await page.locator('#custom-brief').fill('Remove the festival bonus and show just prices')
    await click('Revise', page.locator('.ct-prompt'))
    await page.locator('.ct-copy').filter({ hasText: 'Save the tool' }).waitFor()
    assert.equal(requests[1].inputs, undefined)
    assert.equal(requests[1].previous.editor, undefined)
    assert.equal((await load()).cartridges[1].editor.inputs[0].key, 'rules')
    console.log(
      'The tool combined prices and festival data, updated from 120 to 240 to 300 coins, rejected a write to a read-only input offline, and kept the saved links while previewing a revision.',
    )
  },
  {
    model: (request, index) => ({
      ...(index === 1 ? simulation : visual),
      id: request.previous?.id || visual.id,
      editor: { gameId: 'fake-game' },
    }),
  },
)

await exercise(
  'mechanics',
  farm,
  async (h) => {
    const { page, click, nav, button, requests, load, save } = h
    await nav('Harvest forecast')
    await click('Prepare a tool update')
    assert.match(await page.locator('#custom-brief').inputValue(), /Check this tool against the latest game logic/)
    assert.equal(requests.length, 0)
    await click('Revise')
    await button('Apply changes').waitFor()
    assert.deepEqual(requests[0].inputs, [farm.systems[2]])
    assert.equal(requests[0].gameSource.code, farm.code)
    assert.equal(requests[0].previous.code, simulation.code)
    await save('Apply changes')
    await page.reload()
    await nav('Harvest forecast')
    await button('Start tool').waitFor()
    assert.equal(await button('Prepare a tool update').count(), 0)
    assert.notEqual((await load()).cartridges[1].editor.logicVersion, '1.a.1')
    console.log(
      'After a game rule change, the linked tool offered an explicit calculation check. The revised tool retained its inputs and cleared the old-source warning.',
    )
  },
  {
    setup: (p) =>
      p.cartridges.push({
        ...simulation,
        editor: { gameId: farm.id, system: farm.systems[0], inputs: [farm.systems[2]], logicVersion: '1.a.1' },
      }),
    model: () => simulation,
  },
)
