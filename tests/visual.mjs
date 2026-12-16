import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
const stage = {
  kind: 'game',
  id: 'sun',
  title: 'The greenhouse',
  description: 'Switch on the garden lamps with Space or a tap.',
  controls: [],
  systems: [
    {
      kind: 'fields',
      key: 'light',
      title: 'Garden lamps',
      fields: [{ key: 'warm', type: 'toggle', label: 'Amber glass' }],
      value: { warm: false },
    },
  ],
  code: `let on=false
 function frame(i){
  if(i.keys.Space||i.pointer.tap)on=true
  const light=on?(i.data.light.warm?'#f49443':'#5599ee'):'#234651'
  let c=[['gradient','#101d36','#218678'],['circle',758,146,62,'#e9e5b1'],['circle',782,122,64,'#172940']]
  for(let j=0;j<5;j++){
    let x=104+j*96,y=116+(j%2)*38
    c.push(['line',x,0,x,y,'#ca9563',3],['circle',x,y,42,light],['circle',x,y,13,'#fff4d1'])
  }
  for(let j=0;j<12;j++){
    let x=40+j*80
    c.push(['rect',x,345,6,137,'#9eda85'],['circle',x+2,395,24,'#8bc49b'],['circle',x+2,340,28,'#eda6a1'],['circle',x+2,340,13,'#fbd86e'])
  }
  c.push(['rect',0,444,960,100,'#152932'],['text','G R E E N H O U S E',480,496,22,'#fbdb8e','center'])
  return {commands:c,score:0,goal:0,won:false,hint:'Space to light the garden'}
 }`,
}
await exercise('visual', stage, async ({ page, nav, click, button, shot, save, game, load, requests }) => {
  await nav('Garden lamps')
  await page.getByRole('switch', { name: 'Amber glass' }).click()
  await page.getByRole('button', { name: /Review changes/ }).click()
  await click('Playtest checks')
  const checks = page.getByRole('dialog', { name: 'Playtest checks' })
  await checks.getByLabel('Expected result').selectOption('render')
  await click('Run both')
  await click('Compare visuals', checks)
  const modal = page.getByRole('dialog', { name: 'Compare visuals' })
  const read = () => modal.getByRole('status').innerText()
  await button('First visual change · Action 1', modal).waitFor()
  assert.doesNotMatch(await read(), /^0%/)
  await shot('slide')
  await modal.locator('.vx-strip button').first().click()
  assert.equal(await read(), '0% changed')
  await click('First visual change · Action 1', modal)
  await click('Highlight changes', modal)
  const selector = modal.locator('select')
  await selector.selectOption({ label: 'Bottom half' })
  assert.equal(await read(), '0% changed')
  await selector.selectOption({ label: 'Whole frame' })
  await modal.getByLabel('Color threshold').fill('250')
  assert.equal(await read(), '0% changed')
  await modal.getByLabel('Color threshold').fill('24')
  await shot('light')
  await click('Select area', modal)
  const box = await modal.locator('.vx-frame').boundingBox()
  const at = (x, y) => page.mouse.move(box.x + box.width * x, box.y + box.height * y)
  await at(0.156, 0.33)
  await page.mouse.down()
  await at(0.05, 0.09)
  await page.mouse.up()
  assert.doesNotMatch(await read(), /^0%/)
  await click('Fit area to changes')
  await shot('picked')
  await page.setViewportSize({ width: 320, height: 770 })
  assert.ok(await modal.evaluate((d) => d.scrollWidth <= d.clientWidth + 1))
  await shot('phone')
  await page.setViewportSize({ width: 1440, height: 900 })
  await click('Mark new frame')
  const editor = page.getByRole('dialog', { name: 'Proposed values · Action 1', exact: true })
  await editor.locator('button[aria-label="Download PNG"]:enabled').waitFor()
  await shot('markup')
  await save('Add to storyboard', editor)
  const beat = (await load()).beats.at(-1)
  assert.match(beat.notes, /Visual comparison/)
  assert.match(beat.notes, /pixels changed/)
  const mark = beat.marks.find((m) => m.color === '#ff4481')
  assert.equal(mark.kind, 'box')
  assert.ok(mark.points[0] > 0 && mark.points[2] < 0.18 && mark.points[3] < 0.36)
  assert.deepEqual((await game()).systems, stage.systems)
  assert.equal(requests.length, 0)
  console.log(
    'Same score and state. Found a changed row of lamps only after Space, excluded it in the bottom half, isolated one lamp and saved its box and observations to Storyboard. No game change or Codex request.',
  )
})
