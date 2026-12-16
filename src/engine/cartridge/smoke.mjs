// From project root: node src/engine/cartridge/bundle.mjs && node src/engine/cartridge/smoke.mjs
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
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
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' })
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
    'function frame(){return new Uint8Array(20*1024*1024)}',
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
