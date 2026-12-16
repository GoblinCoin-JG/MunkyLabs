import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { parseCheck, totalFrames } from '../src/checks/model.ts'

const game = {
  id: 'drift',
  kind: 'game',
  title: 'Dawn glider',
  description: 'Steer above the ridges. Drag to drop a trail.',
  controls: [],
  code: `
let tick=0,digest=37,x=350,y=230,score=0,tail=[]
function frame(i){
  const p=i.pointer,k=i.keys
  if(i.dt>0)tick++
  digest=(digest*31+Math.round(p.x+960*p.y)*5+11*p.tap+13*p.down+17*k.Space+19*k.ArrowLeft+23*k.ArrowRight+29*k.ArrowDown+31*k.ArrowUp+tick)%100000000
  x+=6*(k.ArrowRight-k.ArrowLeft)
  y+=5*(k.ArrowDown-k.ArrowUp)
  if(k.Space)score++
  if(p.down){tail.push([p.x,p.y]);if(tail.length>110)tail.shift()}
  if(p.tap)score+=1000
  const c=[['gradient','#1b365c','#ed9d74'],['circle',715,199,89,'#ffda9b']]
  for(let j=0;j<24;j++){
    c.push(['circle',j*49,585+Math.sin(j*.38)*128,195,'#535679'],['circle',j*51,670+Math.cos(j*.42)*108,240,'#233657'])
  }
  for(let j=0;j<tail.length;j++)c.push(['circle',...tail[j],3+j/tail.length*6,'#ffdbab'])
  c.push(['line',x-73,y+16,x,y,'#fff5e4',9],['line',x,y,x+73,y+16,'#fff5e4',9],['line',x,y,x,y+21,'#ff925e',8],['circle',x,y+28,9,'#551e46'],['text','Dawn glider',45,48,25,'#fff5e4','left'],['text','Follow the light',45,88,16,'#ebeaff','left'])
  return {commands:c,score,directorTargets:[{id:'Glider',x:x-73,y,w:146,h:37}],hint:'Frame '+tick+' · Input code '+digest}
}`,
}

await exercise('record', game, async (h) => {
  const { page, click, button, save, shot, load, requests } = h
  await click('Current game')
  await click('Playtest checks')
  await click('Record inputs')
  const modal = page.getByRole('dialog', { name: 'Record inputs' })
  const hint = modal.locator('.pc-reading')
  const control = modal.locator('.pc-control')
  const screen = modal.locator('canvas')
  await button('Start timer', modal).waitFor()
  await control.press('d')
  await button('Pause recording').waitFor()
  await page.keyboard.down('ArrowDown')
  await page.keyboard.down('Space')
  await page.waitForFunction(
    () => Number(document.querySelector('.pc-reading')?.textContent.match(/In play · (\d+)/)?.[1]) > 0,
  )
  await page.keyboard.up('ArrowDown')
  await page.keyboard.up('Space')
  await click('Pause recording')
  const clock = modal.locator('progress')
  await page.waitForTimeout(60)
  const stopped = await clock.getAttribute('value')
  await page.waitForTimeout(140)
  assert.equal(await clock.getAttribute('value'), stopped)
  await click('Resume recording')
  const box = await screen.boundingBox()
  await page.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.65)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.46, box.y + box.height * 0.48, { steps: 12 })
  await page.keyboard.down('ArrowRight')
  await page.mouse.move(box.x + box.width * 0.77, box.y + box.height * 0.38, { steps: 12 })
  await page.keyboard.up('ArrowRight')
  await page.mouse.up()
  await hint.filter({ hasText: /In play · 1\d{3}/ }).waitFor()
  await click('Stop recording')
  await button('Use recording').waitFor()
  const observed = await hint.textContent()
  await shot('captured')
  await click('Use recording')
  const checks = page.getByRole('dialog', { name: 'Playtest checks' })
  assert.equal(await page.getByLabel('Check name').inputValue(), 'Recorded playtest')
  await page.getByLabel('Check name').fill('Glide with a moving pointer')
  await click('Run check')
  await checks.locator('.pc-pass').waitFor()
  assert.equal(await checks.locator('.pc-result p').textContent(), observed)
  await save('Save check')
  const stored = (await load()).playtests[0]
  const plan = parseCheck(stored)
  assert.equal(totalFrames(plan.steps), Number(observed.match(/Frame (\d+)/)[1]))
  assert.ok(plan.steps.some((s) => s.trace.held))
  assert.ok(plan.steps.some((s) => s.trace.moves?.length > 1))
  assert.ok(plan.steps.some((s) => s.keys?.includes('Space')))
  assert.equal(plan.steps.filter((s) => s.tap).length, 1)
  await page.reload()
  await click('Current game')
  await click('Playtest checks')
  await click('Run check')
  await checks.locator('.pc-pass').waitFor()
  assert.equal(await checks.locator('.pc-result p').textContent(), observed)
  await shot('replayed')
  const drag = plan.steps.findIndex((s) => (s.tap || s.trace?.held) && s.trace?.moves?.length > 1)
  assert.ok(drag >= 0)
  await page.getByLabel('Inspect action').fill(String(drag + 1))
  await click('Mark up frame')
  const edit = page.locator('.md-dialog')
  await edit.locator('button[aria-label="Download PNG"]:enabled').waitFor()
  await edit.getByLabel('Visible 2D targets').selectOption('Glider')
  await shot('drag')
  await save('Add to storyboard', edit)
  const beat = (await load()).beats.at(-1)
  assert.equal(beat.subject.object, 'Glider')
  assert.ok(beat.subject.screen.x >= 0)
  assert.equal(beat.marks[0].kind, 'pen')
  assert.equal(beat.marks[1].kind, 'circle')
  assert.ok(beat.raw && beat.raw !== beat.image)
  await page.setViewportSize({ width: 390, height: 844 })
  await click('Record inputs')
  await click('Start timer')
  await button('Pause recording').waitFor()
  await click('Send Space')
  await hint.filter({ hasText: /In play · [1-9]/ }).waitFor()
  await click('Stop recording')
  await button('Use recording').waitFor()
  await shot('phone')
  assert.ok(await modal.evaluate((m) => m.scrollWidth <= m.clientWidth + 1))
  await click('Use recording')
  await save('Save check')
  assert.equal((await load()).playtests.length, 2)
  assert.equal(requests.length, 0)
  console.log(
    'Recorded WASD, key chords, pause and resume and a drag across key transitions. Replayed identical frame count, score and input digest after save and reload. Mobile controls produced a separate check. ' +
      observed,
  )
})
