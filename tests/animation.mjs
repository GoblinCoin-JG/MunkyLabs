import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { readSystems } from '../src/engine/cartridge/systems.ts'
import { parseProject } from '../src/ai/backup.ts'
import { game2d } from './fixtures/stage.ts'

const game = {
  ...game2d,
  id: 'pool',
  title: 'Star pool',
  description: 'Tap the water to wake up a second star.',
  systems: readSystems([
    {
      key: 'pool',
      title: 'Pool layout',
      kind: 'stage',
      value: [
        { id: 'east', shape: 'art1', label: 'Eastern bloom', x: 655, y: 258, width: 176, height: 132 },
        { id: 'west', shape: 'art1', label: 'Western bloom', x: 305, y: 258, width: 176, height: 176 },
      ],
    },
  ]),
  code: `let since=-1
function frame(i){
 if((i.pointer.tap||i.keys.Space)&&since===-1)since=i.t
 const awake=since>=0,elapsed=awake?i.t-since:0,won=elapsed>=0.85
 const commands=[['gradient','#11213b','#184652']]
 for(let j=0;j<50;j++)commands.push(['circle',j*509%960,j*197%540,1+j%3,'#c0f8d644'])
 for(const r of i.data.pool)commands.push(['circle',r.x,r.y,105,'#78d6dc13'],['circle',r.x,r.y,93,'#78d6dc20'])
 commands.push(['stage','pool'],['sprite','art1',480,384,104,104,0,1,awake?'Bloom':'',elapsed],
 ['text',won?'The pool is awake':'Star pool',480,73,36,'#e1fff7','center'],
 ['text',awake?'Light travels across the water':'Tap or press Space',480,470,21,'#8fedda','center'])
 return {commands,score:won?1:0,goal:1,won,hint:won?'Lit':'Wake up the stars'}
}`,
}
const palette = ['#25facc', '#44cde8', '#83f889', '#48aadd', '#f5c37e', '#ff7e47', '#ef436b', '#fbdd44']
async function upload(page) {
  const pixels = await page.evaluate((colors) => {
    const canvas = document.createElement('canvas')
    canvas.width = 384
    canvas.height = 192
    const g = canvas.getContext('2d')
    for (const [n, color] of colors.entries()) {
      g.save()
      g.translate(48 + (n % 4) * 96, 48 + (n >> 2) * 96)
      const size = 22 + (n % 4) * 6
      g.rotate(n * 0.3)
      for (let j = 0; j < 8; j++) {
        g.rotate(Math.PI / 4)
        g.fillStyle = j % 2 ? color : '#e5fff3'
        g.beginPath()
        g.moveTo(-6, 0)
        g.quadraticCurveTo(-13, -size * 0.75, 0, -size)
        g.quadraticCurveTo(13, -size * 0.75, 6, 0)
        g.fill()
      }
      for (const [r, fill] of [
        [13, '#10284d'],
        [10, color],
      ]) {
        g.fillStyle = fill
        g.beginPath()
        g.arc(0, 0, r, 0, Math.PI * 2)
        g.fill()
      }
      g.restore()
    }
    return canvas.toDataURL()
  }, palette)
  await page.getByLabel('Import artwork').setInputFiles({
    name: 'Water stars.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pixels.split(',')[1], 'base64'),
  })
  await page.locator('input[aria-label="Name for art1"]:enabled').waitFor()
}
const sampleColor = (canvas, x, y) =>
  canvas.evaluate(
    (node, [x, y]) =>
      '#' +
      [...node.getContext('2d').getImageData(x, y, 1, 1).data]
        .slice(0, 3)
        .map((n) => n.toString(16).padStart(2, '0'))
        .join(''),
    [x, y],
  )
await exercise(
  'animation',
  game,
  async (h) => {
    const { page, click, nav, button, save, shot, store, requests } = h
    const field = (name) => page.getByLabel(name, { exact: true })
    const popup = page.locator('dialog[open]')
    const animate = () => click('Animate art1')
    const widthTest = async () =>
      assert.equal(await popup.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), true)
    await nav('Current game')
    await click('Game art')
    await click('Replace')
    await page.getByLabel(/Use lossless PNG/).check()
    await upload(page)
    assert.equal(await field('Name for art1').inputValue(), 'Water stars')
    await animate()
    await field('Columns').fill('4')
    await field('Rows').fill('2')
    await field('FPS').fill('4')
    await page.getByRole('combobox', { name: 'Playback' }).selectOption('bounce')
    await click('Choose frame 1')
    await click('Choose frame 4')
    await click('New clip')
    await field('Clip name').fill('Idle')
    assert.ok(await button('Use animation').isDisabled())
    await field('Clip name').fill('Bloom')
    await page.getByRole('combobox', { name: 'Playback' }).selectOption('once')
    await field('FPS').fill('4')
    await field('To').fill('9')
    assert.ok(await button('Use animation').isDisabled())
    await click('Choose frame 5')
    await click('Choose frame 8')
    await click('First frame')
    await field('Preview frame').press('End')
    const monitor = field('Animation preview')
    assert.equal(await sampleColor(monitor, 48, 48), palette[7])
    await shot('range')
    await page.setViewportSize({ width: 320, height: 740 })
    await widthTest()
    await shot('phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Use animation')
    await shot('assigned')
    await save('Save artwork')
    const first = await h.game()
    const asset = first.assets[0]
    assert.equal(first.code, game.code)
    assert.deepEqual(asset.sheet, {
      columns: 4,
      rows: 2,
      clips: [
        { name: 'Idle', from: 1, to: 4, fps: 4, mode: 'bounce' },
        { name: 'Bloom', from: 5, to: 8, fps: 4, mode: 'once' },
      ],
    })
    assert.match(asset.image, /^data:image\/png/)
    assert.equal(requests.length, 0)
    const versions = (await store.list()).projects[0].versions
    assert.deepEqual((await h.game(versions[0].id)).assets, game.assets)
    await page.reload()
    await nav('Pool layout')
    await field('Layer animation').selectOption('Bloom')
    await click('Fit image ratio')
    assert.equal(await field('Height').inputValue(), '176')
    const layout = field('2D layout canvas')
    assert.equal(await sampleColor(layout, 655, 258), palette[4])
    await click('Hide handles')
    await page.waitForFunction(
      () =>
        document.querySelector('.pe-inspector') &&
        document
          .querySelector('canvas[aria-label="2D layout canvas"]')
          .getContext('2d')
          .getImageData(655, 258, 1, 1).data[0] === 251,
    )
    assert.equal(await sampleColor(layout, 655, 258), palette[7])
    await shot('layout')
    await click('Test in game')
    await popup.getByText('Wake up the stars').waitFor()
    await click('Review changes', popup)
    assert.match(await popup.innerText(), /Animation.*Bloom/)
    await save('Apply to game', popup)
    const next = await h.game()
    assert.equal(next.code, first.code)
    assert.equal(next.systems[0].value[0].clip, 'Bloom')
    assert.deepEqual(
      parseProject(JSON.stringify(await h.load())).cartridges.find((c) => c.id === game.id).assets,
      next.assets,
    )
    await h.sample('animation', next)
    await nav('Current game')
    await click('Game art')
    await animate()
    await click('Use still image')
    await popup.getByRole('alert').filter({ hasText: 'Eastern bloom' }).waitFor()
    assert.equal(await button('Save artwork').count(), 0)
    await click('Close', popup)
    await click('Discard', popup)
    await page.locator('#custom-brief').fill('Keep both clips and the pool.')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    assert.equal(requests.length, 1)
    assert.deepEqual(requests[0].sprites, [{ key: 'art1', title: 'Water stars', sheet: asset.sheet }])
    assert.doesNotMatch(JSON.stringify(requests[0]), /data:image|base64/)
    await click('Discard')
    const tab = await h.offline()
    const canvas = tab.locator('canvas')
    const advance = (ms) => tab.evaluate((ms) => window.advanceTime(ms), ms)
    await advance(1000)
    assert.equal(await sampleColor(canvas, 655, 258), palette[7])
    assert.equal(await sampleColor(canvas, 480, 384), palette[0])
    const before = await sampleColor(canvas, 305, 258)
    await advance(250)
    assert.notEqual(await sampleColor(canvas, 305, 258), before)
    await tab.keyboard.down('Space')
    await advance(40)
    await tab.keyboard.up('Space')
    assert.equal(await sampleColor(canvas, 480, 384), palette[4])
    await advance(510)
    assert.equal(await sampleColor(canvas, 480, 384), palette[6])
    await advance(500)
    assert.equal(await sampleColor(canvas, 480, 384), palette[7])
    assert.ok(await tab.evaluate(() => JSON.parse(window.render_game_to_text()).won))
    await shot('offline', tab)
    console.log(
      'An eight-frame PNG kept two clips through save, history, 2D layers, metadata-only editing, backup, and an offline run. Checked four pixel colors, playback and a 1/1 win.',
    )
  },
  { model: (req) => req.previous },
)
