// From project root: node src/engine/cartridge/bundle.mjs && node src/engine/cartridge/smoke.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { browserPath } from '../../../scripts/browser.mjs'
import { wildlifeCartridge } from './wildlife.ts'
const app = await build({
  entryPoints: ['src/engine/cartridge/index.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'game',
  write: false,
  target: 'es2022',
})
const worker = await readFile('public/cartridge.js', 'utf8')
const root =
  '<style>body{margin:0}canvas{width:960px;display:block}</style><canvas></canvas><script src="/app.js"></script>'
const requests = []
const server = createServer((req, res) => {
  requests.push(req.url)
  res.setHeader('Content-Type', req.url === '/' ? 'text/html' : 'text/javascript')
  if (req.url === '/') res.end(root)
  else if (req.url === '/app.js') res.end(app.outputFiles[0].text)
  else if (req.url === '/cartridge.js') res.end(worker)
  else res.writeHead(404).end()
})
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const browser = await chromium.launch({
  executablePath: browserPath,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('http://127.0.0.1:' + server.address().port)
  const start = await page.evaluate(async () => {
    window.player = await game.mountCartridge(
      document.querySelector('canvas'),
      game.demoCartridge,
      undefined,
      (e) => console.error(e),
    )
    return player.snapshot()
  })
  assert.equal(start.score, 0)
  assert.equal(start.goal, 7)
  if (process.env.CARTRIDGE_SCREENSHOT) await page.screenshot({ path: process.env.CARTRIDGE_SCREENSHOT })
  await page.mouse.click(625, 206)
  await page.waitForFunction(() => player.snapshot().score > 0)
  await page.evaluate(() => player.configure({ lights: 3 }))
  await page.waitForFunction(() => player.snapshot().goal === 3)
  await page.evaluate(() => player.reset())
  await page.waitForFunction(() => player.snapshot().score === 0)
  await page.evaluate(() => player.destroy())
  console.log('Demo, rendering, pointer movement, settings and reset passed')
  const geometry = await page.evaluate(async () => {
    const canvas = document.querySelector('canvas')
    const game3d = {
      ...game.demoCartridge,
      modules: [
        {
          name: 'scene.js',
          code: "const shapes=[['box',0,0,0,2,2,2,'#00ff00',.2,.1,0,'near'],['sphere',0,0,-4,2,'#f00','far']] // end of module",
        },
      ],
      code: "function frame(i){return {commands:[['gradient','#123456','#345678'],['camera',0,0,6,0,0,0,45],...shapes,['rect',0,0,20,20,'#00f']]}}",
    }
    const ctrl = await game.mountCartridge(canvas, game3d)
    const scene = ctrl.scene()
    const center = Array.from(canvas.getContext('2d').getImageData(480, 270, 1, 1).data)
    const hud = Array.from(canvas.getContext('2d').getImageData(10, 10, 1, 1).data)
    ctrl.destroy()
    return { center, hud, front: game.pickObject(scene, 480, 270)?.id, sky: game.pickObject(scene, 10, 10) }
  })
  assert.deepEqual(geometry.hud, [0, 0, 255, 255])
  assert.ok(geometry.center[1] > 100 && !geometry.center[0] && !geometry.center[2])
  assert.equal(geometry.front, 'near')
  assert.equal(geometry.sky, undefined)
  console.log('Perspective geometry, depth, pixel picking and 2D overlays passed')
  await page.evaluate(async (fixture) => {
    window.player = await game.mountCartridge(document.querySelector('canvas'), fixture)
    window.captureScene = player.scene()
    document.querySelector('canvas').focus()
  }, wildlifeCartridge)
  if (process.env.WILDLIFE_SHOTS) await page.screenshot({ path: process.env.WILDLIFE_SHOTS + '/fox.png' })
  await page.keyboard.down('ArrowRight')
  await page.waitForFunction(() => player.scene().camera.target[0] > 0.12)
  await page.keyboard.up('ArrowRight')
  assert.equal(await page.evaluate(() => captureScene.camera.target[0]), 0)
  assert.equal(await page.evaluate(() => game.pickObject(captureScene, 408, 211)?.id), 'fox-head')
  assert.equal(await page.evaluate(() => game.pickObject(captureScene, 90, 290)?.id), 'lake')
  assert.equal(await page.evaluate(() => game.pickObject(captureScene, 286, 80)), undefined)
  await page.evaluate(() => player.reset())
  await page.waitForFunction(() => player.scene().camera.target[0] === 0)
  await page.mouse.click(434, 270)
  await page.waitForFunction(() => player.snapshot().score === 1)
  for (const [name, z, score] of [
    ['deer', -4, 2],
    ['owl', -14, 3],
  ]) {
    await page.keyboard.down('ArrowUp')
    await page.waitForFunction((z) => player.scene().camera.eye[2] < z, z)
    await page.keyboard.up('ArrowUp')
    if (process.env.WILDLIFE_SHOTS)
      await page.screenshot({ path: process.env.WILDLIFE_SHOTS + '/' + name + '.png' })
    await page.keyboard.press('Space')
    await page.waitForFunction((score) => player.snapshot().score === score, score)
  }
  assert.equal(await page.evaluate(() => player.snapshot().won), true)
  await page.evaluate(() => player.reset())
  await page.waitForFunction(() => player.snapshot().score === 0)
  await page.evaluate(() => player.destroy())
  const trail = await browser.newPage()
  trail.on('pageerror', (e) => errors.push(e.message))
  await trail.setContent(await page.evaluate((fixture) => game.cartridgeHTML(fixture), wildlifeCartridge))
  await trail.waitForFunction(() => document.getElementById('score').textContent === '0 / 3')
  await trail.keyboard.press('Space')
  await trail.waitForFunction(() => document.getElementById('score').textContent === '1 / 3')
  const readScene = () => trail.evaluate(() => JSON.parse(window.render_game_to_text()))
  await trail.evaluate(() => window.advanceTime(0))
  const first = await readScene()
  assert.equal(first.score, 1)
  assert.ok(first.entities.some((e) => e.id === 'fox-head'))
  assert.equal(first.controls.pace, 4)
  assert.equal(first.camera.fov, 50)
  await trail.locator('summary').click()
  await trail.getByLabel('Field of view').press('End')
  await trail.evaluate(() => window.advanceTime(17))
  assert.equal((await readScene()).camera.fov, 70)
  assert.equal((await readScene()).controls.lens, 70)
  await trail.locator('canvas').focus()
  await trail.keyboard.down('ArrowUp')
  await trail.evaluate(() => window.advanceTime(500))
  await trail.keyboard.up('ArrowUp')
  assert.equal((await readScene()).camera.eye[2], first.camera.eye[2] - 2)
  await trail.locator('#pause').click()
  await trail.evaluate(() => window.advanceTime(100))
  assert.equal((await readScene()).paused, true)
  await trail.locator('#pause').click()
  await trail.locator('#reset').click()
  await trail.waitForFunction(() => JSON.parse(window.render_game_to_text()).score === 0)
  await trail.close()
  console.log('3D wildlife exploration, camera, photo interactions, reset, modules and standalone export passed')
  const art = await page.evaluate(() => {
    const tile = document.createElement('canvas')
    tile.width = 32
    tile.height = 16
    const ink = tile.getContext('2d')
    ink.fillStyle = '#f00'
    ink.fillRect(0, 0, 16, 16)
    ink.fillStyle = '#0f0'
    ink.fillRect(16, 0, 16, 16)
    const assets = ['png', 'jpeg', 'webp'].map((format, j) => ({
      key: 'art' + (j + 1),
      title: format,
      image: tile.toDataURL('image/' + format, 1),
    }))
    const commands = [
      ['sprite', 'art1', 480, 270, 960, 540],
      ['camera', 0, 0, 6, 0, 0, 0, 45],
      ['box', 0, 0, 0, 2, 2, 2, '#00f'],
      ['sprite', 'art1', 480, 270, 96, 48, Math.PI / 2, 0.5],
      ['sprite', 'art2', 130, 120, 160, 80],
      ['sprite', 'art3', 780, 120, 160, 80],
      ['rect', 15, 15, 10, 10, '#fff'],
    ]
    return {
      ...game.demoCartridge,
      assets,
      code:
        'function frame(i){return {hint:Object.keys(i).sort().join(",")+" "+JSON.stringify(i).includes("data:"),commands:' +
        JSON.stringify(commands) +
        '}}',
    }
  })
  const pixels = () => {
    const ctx = document.querySelector('canvas').getContext('2d')
    const pixel = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3)
    return {
      sky: pixel(30, 90),
      box: pixel(540, 270),
      red: pixel(480, 250),
      green: pixel(480, 290),
      jpg: pixel(170, 120),
      webp: pixel(740, 120),
      after: pixel(20, 20),
    }
  }
  const hint = await page.evaluate(async (data) => {
    window.player = await game.mountCartridge(document.querySelector('canvas'), data)
    return player.snapshot().hint
  }, art)
  assert.equal(hint, 'dt,keys,pointer,pressed,settings,t false')
  const samples = await page.evaluate(pixels)
  assert.deepEqual(samples.sky, [255, 0, 0])
  assert.ok(samples.box[2] > 100 && !samples.box[0])
  assert.ok(Math.abs(samples.red[0] - 128) <= 1 && samples.red[2] > 40 && !samples.red[1])
  assert.ok(Math.abs(samples.green[1] - 128) <= 1 && samples.green[2] > 40 && !samples.green[0])
  assert.ok(samples.jpg[1] > 245 && samples.webp[0] > 245)
  assert.deepEqual(samples.after, [255, 255, 255])
  await page.evaluate(() => player.destroy())
  const edges = await page.evaluate(async () => {
    const data = {
      ...game.demoCartridge,
      code: 'function frame(i){return {hint:[+i.keys.Space,+i.pressed.Space].join("/"),commands:[]}}',
    }
    const player = await game.mountCartridge(document.querySelector('canvas'), data)
    await player.advanceTime(0)
    const results = []
    async function step() {
      await player.advanceTime(1000 / 60)
      results.push(player.snapshot().hint)
    }
    player.input('Space', true)
    await step()
    player.input('Space', true)
    await step()
    player.input('Space', false)
    await step()
    player.input('Space', true)
    player.input('Space', false)
    await step()
    await step()
    player.destroy()
    return results
  })
  assert.deepEqual(edges, ['1/1', '1/0', '0/0', '1/1', '0/0'])
  const caption = await page.evaluate(async () => {
    const commands = [
      [
        'caption',
        'Golden lanterns and the evening ferry at the distant pier.',
        480,
        240,
        26,
        '#ffffff',
        'center',
        260,
        3,
      ],
    ]
    const data = {
      ...game.demoCartridge,
      code: 'function frame(){return {commands:' + JSON.stringify(commands) + '}}',
    }
    window.captionPlayer = await game.mountCartridge(document.querySelector('canvas'), data)
    await window.captionPlayer.advanceTime(0)
    return game.cartridgeHTML(data)
  })
  function readCaption() {
    const canvas = document.querySelector('canvas')
    const pixels = canvas.getContext('2d').getImageData(0, 0, 960, 540).data
    const rows = [0, 0, 0]
    let out = 0
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i] > 200 && pixels[i + 1] > 200 && pixels[i + 2] > 200) {
        const x = (i / 4) % 960,
          y = Math.floor(i / 4 / 960)
        if (x < 348 || x > 612 || y < 193 || y >= 287) out++
        else rows[Math.round((y - 240) / 31.2) + 1]++
      }
    return { rows, out }
  }
  const measured = await page.evaluate(readCaption)
  assert.ok(measured.rows.every((n) => n > 50))
  assert.equal(measured.out, 0)
  await page.evaluate(() => captionPlayer.destroy())
  const copy = await browser.newPage({ offline: true })
  await copy.setContent(caption)
  await copy.waitForFunction(() => typeof window.render_game_to_text === 'function')
  const repeated = await copy.evaluate(readCaption)
  assert.ok(repeated.rows.every((n) => n > 50))
  assert.equal(repeated.out, 0)
  await copy.close()
  console.log('Measured captions wrapped inside the same three lines in studio and offline')
  const spriteExport = await browser.newPage({ offline: true })
  spriteExport.on('pageerror', (e) => errors.push(e.message))
  await spriteExport.setContent(await page.evaluate((data) => game.cartridgeHTML(data), art))
  await spriteExport.waitForFunction(() => typeof window.render_game_to_text === 'function', null, {
    timeout: 6000,
  })
  assert.deepEqual(await spriteExport.evaluate(pixels), samples)
  await spriteExport.close()
  const rejected = await page.evaluate(async (data) => {
    const [png] = data.assets
    const large = document.createElement('canvas')
    large.width = 1537
    large.height = 1
    const errors = []
    for (const image of [
      'https://example.invalid/not-a-sprite.png',
      'data:image/svg+xml;base64,PHN2Zy8+',
      png.image.replace('/png', '/jpeg'),
      large.toDataURL(),
    ]) {
      try {
        const ctrl = await game.mountCartridge(document.querySelector('canvas'), {
          ...data,
          assets: [{ ...png, image }],
          code: 'function frame(){return {commands:[]}}',
        })
        ctrl.destroy()
      } catch (e) {
        errors.push(e.message)
      }
    }
    return errors
  }, art)
  assert.equal(rejected.length, 4)
  assert.ok(rejected.every((message) => message.includes('1536')))
  console.log('Host-only PNG, JPEG and WebP sprites, size bounds, layering and offline rendering passed')
  const env = await page.evaluate(async () => {
    const code =
      'function frame(){return {commands:[],hint:[typeof document,typeof navigator,typeof window,typeof fetch,typeof XMLHttpRequest,typeof postMessage,typeof localStorage,typeof WebAssembly].join(",")}}'
    const ctrl = await game.mountCartridge(document.querySelector('canvas'), { ...game.demoCartridge, code })
    ctrl.destroy()
    return ctrl.snapshot().hint
  })
  assert.equal(env, Array(8).fill('undefined').join(','))
  for (const code of [
    'while(true){}',
    'function frame(){while(true){}}',
    'function frame(){return {get commands(){while(true){}}}}',
    'function frame(){return {commands:Array(901).fill(["circle",0,0,1,"#fff"])}}',
    'function frame(){return {commands:[],hint:"a".repeat(100000)}}',
    'function frame(){return {commands:[["text","a".repeat(190),1,1,12,"#fff"]]}}',
    'function frame(){return {commands:[["caption","hello",2,2,14,"#fff","left",-5,2]]}}',
    'function frame(){return {commands:[["caption","hello",2,2,14,"#fff","left",250,8]]}}',
    'function frame(){return {commands:Array(25).fill(["caption","hello",2,2,14,"#fff","left",250,3])}}',
    'function frame(){return new Uint8Array(20*1024*1024)}',
    'function frame(){return {commands:Array(385).fill(["sphere",0,0,0,1,"#fff"])}}',
    'function frame(){return {commands:[["camera",2,2,2,2,2,2]]}}',
    'function frame(){return {commands:[["cylinder",0,0,0,-1,1,"#fff"]]}}',
    'function frame(){return {commands:[["box",0,0,0,1,1,1,"bad"]]}}',
    'function frame(){return {commands:[["sprite","art8",0,0,50,50]]}}',
  ]) {
    const error = await page.evaluate(async (code) => {
      try {
        const ctrl = await game.mountCartridge(document.querySelector('canvas'), { ...game.demoCartridge, code })
        ctrl.destroy()
        return ''
      } catch (e) {
        return e.message
      }
    }, code)
    assert.ok(error, 'Expected rejection for ' + code)
    assert.doesNotMatch(error, /responding/)
  }
  console.log('Guest boundaries and time, memory, command, text, frame limits passed')
  const html = await page.evaluate(() =>
    game.cartridgeHTML({
      ...game.demoCartridge,
      title: 'Garden </title><button>bad</button>',
      code: game.demoCartridge.code + '\n// </script><b>bad</b>',
    }),
  )
  const result = await browser.newPage()
  result.on('pageerror', (e) => errors.push(e.message))
  await result.setContent(html)
  assert.equal(await result.title(), 'Garden </title><button>bad</button>')
  await result.waitForFunction(() => document.getElementById('hint').textContent !== 'Starting…')
  assert.match(await result.locator('#hint').innerText(), /Tap the water/)
  assert.equal(await result.locator('input').count(), 4)
  await result.locator('#pause').click()
  assert.equal(await result.locator('#pause').innerText(), 'Resume')
  await result.locator('#reset').click()
  await result.keyboard.down('ArrowRight')
  await result.keyboard.up('ArrowRight')
  assert.equal(await result.locator('#score').innerText(), '0 / 7')
  const tools = await browser.newPage()
  tools.on('pageerror', (e) => errors.push(e.message))
  const offlineTool = await page.evaluate(() =>
    game.cartridgeHTML({
      ...game.demoCartridge,
      kind: 'tool',
      title: 'Art Studio',
      code: 'function frame(i){return {hint:String(i.settings.size),commands:[["circle",480,270,100*i.settings.size,"#fff"]]}}',
    }),
  )
  // Change the slider on the first frame, inside the 80 ms status throttle.
  // The new value must still reach the UI even if every later frame is identical.
  await tools.clock.install({ time: 1000 })
  await tools.clock.pauseAt(2000)
  await tools.setContent(offlineTool)
  await tools.locator('#image').waitFor()
  await tools.getByLabel('Koi size').press('End')
  await tools.clock.runFor(16)
  await tools.clock.resume()
  await tools.waitForFunction(() => document.getElementById('hint').textContent === '1.6', null, {
    timeout: 3000,
  })
  const [download] = await Promise.all([tools.waitForEvent('download'), tools.locator('#image').click()])
  assert.equal(download.suggestedFilename(), 'Art-Studio.png')
  const png = await readFile(await download.path())
  assert.equal(png.subarray(1, 4).toString(), 'PNG')
  await tools.close()
  assert.deepEqual(errors, [])
  assert.equal(
    requests.some((p) => !['/', '/favicon.ico', '/app.js', '/cartridge.js'].includes(p)),
    false,
  )
  console.log('Standalone export and safe HTML encoding passed')
} finally {
  server.close()
  await browser.close()
}
