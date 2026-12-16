// From project root: node src/engine/bundle.mjs && node src/engine/smoke.mjs
// Pass CHROMIUM_PATH if the browser lives outside /usr/bin.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { browserPath } from '../../scripts/browser.mjs'

const api = await build({
  entryPoints: ['src/engine/index.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'games',
  write: false,
  minify: true,
  target: 'es2022',
})
const standalone = await readFile('public/engine.js', 'utf8')
const browser = await chromium.launch({
  executablePath: browserPath,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 320 } })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.setContent('<style>body{margin:0}canvas{width:100vw;height:100vh}</style>')
  await page.addScriptTag({ content: api.outputFiles[0].text })
  // Step a predictable clock. Real elapsed time varies with GPU availability.
  await page.evaluate((source) => {
    window.fetch = async (url) => {
      if (url !== '/engine.js') throw Error('Unexpected request')
      return new Response(source)
    }
    window.requestAnimationFrame = (cb) => {
      window.nextFrame = cb
      return 1
    }
  }, standalone)
  for (const kind of ['flight3d', 'flight2d', 'platformer', 'puzzle']) {
    const config = {
      title: 'Windward </title><b>test</b>',
      kind,
      sky: '#86cce7',
      seed: 42,
      speed: 1,
      gravity: 1,
      goal: 5,
      accent: '#f26036',
    }
    const result = await page.evaluate((c) => {
      document.body.innerHTML = '<canvas></canvas>'
      const canvas = document.querySelector('canvas')
      const ctrl = games.mountGame(canvas, c)
      let clock = 1
      function tick(n) {
        for (let i = 0; i < n; i++) window.nextFrame((clock += 100))
      }
      const snapshot = () => JSON.stringify(ctrl.snapshot())
      const initial = snapshot()
      tick(5)
      if (snapshot() !== initial) throw Error('Moved before start')
      ctrl.input('Space', true)
      if (c.kind === 'platformer') ctrl.input('ArrowRight', true)
      tick(c.kind === 'platformer' ? 9 : c.kind === 'flight2d' ? 21 : 13)
      const changed = ctrl.snapshot()
      ctrl.pause(true)
      const paused = snapshot()
      tick(3)
      if (snapshot() !== paused) throw Error('Moved during pause')
      ctrl.input('Space', false)
      ctrl.pause(false)
      ctrl.reset()
      if (snapshot() !== initial) throw Error('Reset did not restore the scene')
      if (c.kind !== 'puzzle') {
        ctrl.configure({ waypoints: [{ ...ctrl.snapshot(), label: 'Test waypoint' }] })
        ctrl.input('ArrowRight', true)
        tick(3)
        if (!ctrl.snapshot().won) throw Error('Failed to reach waypoint')
      }
      const capture = canvas.toDataURL().length
      ctrl.destroy()
      return { capture, changed, initial }
    }, config)
    assert.ok(result.capture > 2000)
    assert.notDeepEqual(result.changed, JSON.parse(result.initial))
    if (kind !== 'puzzle') assert.equal(result.changed.score, 1)
    const html = await page.evaluate((config) => games.gameHTML(config), config)
    const game = await browser.newPage({ viewport: { width: 480, height: 320 } })
    game.on('pageerror', (e) => errors.push(e.message))
    await game.setContent(html)
    const title = await game.title()
    assert.equal(title, config.title)
    assert.ok((await game.locator('#score').innerText()).startsWith(config.title))
    await game.close()
    console.log(kind, 'passed')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
