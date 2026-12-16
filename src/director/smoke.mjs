// Run with node src/director/smoke.mjs after generating the offline game bundle.
// Renders both views with a test-only shell to isolate recording and WebGL behavior.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { basename } from 'node:path'
import { fileURLToPath } from 'node:url'

const dir = fileURLToPath(new URL('.', import.meta.url))
const out = await build({
  minify: true,
  stdin: {
    contents: `
      import React, { useState } from 'react'
      import { createRoot } from 'react-dom/client'
      import { Playtest, Storyboard } from './index'
      import { windward } from '../model'
      function Lab() {
        const [project,setProject]=useState(()=>{const p=windward();p.game.kind='${process.env.TEST_KIND === 'flight3d' ? 'flight3d' : 'flight2d'}';return p})
        const [view,navigate]=useState('play')
        const View = view === 'play' ? Playtest : Storyboard
        window.project = project
        window.navigate = navigate
        return <View project={project} update={patch=>setProject(p=>({...p,...patch}))}
          navigate={navigate} ask={(prompt, image)=>{window.ask = {prompt,image}}}/>
      }
      createRoot(document.querySelector('#root')).render(<React.StrictMode><Lab/></React.StrictMode>)
    `,
    loader: 'tsx',
    resolveDir: dir,
  },
  outdir: 'virtual',
  write: false,
  jsx: 'automatic',
  bundle: true,
  define: { 'process.env.NODE_ENV': '"development"' },
})
const bundles = new Map(out.outputFiles.map((file) => ['/' + basename(file.path), file]))
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || process.env.CHROME_PATH || '/usr/bin/chromium',
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
})
try {
  const page = await browser.newPage({ viewport: { width: 944, height: 726 } })
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', (err) => {
    console.error(err)
    errors.push(String(err))
  })
  page.on('console', (msg) => {
    if (['warning', 'error'].includes(msg.type())) console.log(msg.text().slice(0, 300))
  })
  await page.route('http://localhost/**', (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname === '/')
      return route.fulfill({
        contentType: 'text/html',
        body: '<html><style>*{box-sizing:border-box}body{margin:0;font-family:Arial;--accent:#f26036}#root{display:flex;width:100vw;height:100dvh}</style><link rel="stylesheet" href="/stdin.css"><div id="root"></div><script src="/stdin.js"></script></html>',
      })
    const bundle = bundles.get(pathname)
    if (bundle)
      return route.fulfill({
        contentType: pathname.endsWith('.js') ? 'text/javascript' : 'text/css',
        body: Buffer.from(bundle.contents),
      })
    if (/^\/(art\/[a-z]+\.webp|engine\.js)$/.test(pathname))
      return route.fulfill({ path: dir + '../../public' + pathname })
    return route.abort()
  })
  const btn = (name) => page.getByRole('button', { name, exact: true }).first()
  const shot = async (name) => process.env.SHOTS && page.screenshot({ path: process.env.SHOTS + name + '.png' })
  await page.goto('http://localhost/')
  await btn('Capture').waitFor()
  await shot('play')
  await page.keyboard.down('ArrowLeft')
  await page.waitForTimeout(360)
  await page.keyboard.up('ArrowLeft')
  await btn('Pause').click()
  await btn('Capture').click()
  await btn('Arrow').click()
  await page.waitForFunction(() => document.querySelector('dialog canvas')?.width > 300)
  const box = await page.locator('dialog canvas').boundingBox()
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.52, box.y + box.height * 0.46, { steps: 10 })
  await page.mouse.up()
  await btn('Undo mark').click()
  await btn('Redo mark').click()
  await page.getByLabel('Beat title').fill('Land on the dune')
  await page.getByLabel('Direction', { exact: true }).fill('Light a lantern as I approach.')
  await page.getByLabel('Use as a mission waypoint').check()
  await shot('edit')
  await btn('Save & ask Codex').click()
  await page.waitForFunction(() => window.project.beats.length === 3)
  const info = await page.evaluate(() => ({
    title: window.project.beats[2].title,
    marks: window.project.beats[2].marks.length,
    prompt: window.ask?.prompt,
    bytes: window.ask?.image.length,
    route: window.project.game.waypoints,
  }))
  assert.equal(info.marks, 1)
  assert.ok(info.bytes > 3000)
  assert.ok(info.route.length && info.route[0].label === info.title)
  assert.ok(info.prompt.includes(info.title))
  await page.evaluate(() => window.navigate('storyboard'))
  await btn('Land on the dune').waitFor()
  await shot('story')
  await page.setViewportSize({ width: 365, height: 700 })
  await shot('narrow')
  await page.getByTitle('Move beat up', { exact: true }).last().click()
  await page.waitForFunction(() => window.project.beats[1]?.title === 'Land on the dune')
  await btn('Add beat').click()
  await btn('Add to storyboard').click()
  await page.waitForFunction(() => window.project.beats.length === 4)
  await btn('Revisit').click()
  await btn('Capture').waitFor()
  await shot('smallplay')
  await page.setViewportSize({ width: 1020, height: 700 })
  await btn('Record').click()
  await page.waitForTimeout(1600)
  await btn('Stop').click()
  await btn('Mark up frame').waitFor()
  await shot('clip')
  await btn('Mark up frame').click()
  await btn('Add to storyboard').click()
  await page.waitForFunction(() => window.project.beats.length === 5)
  await btn('Review clip').click()
  const [clip] = await Promise.all([page.waitForEvent('download'), btn('Download clip').click()])
  assert.ok((await readFile(await clip.path())).length > 1000)
  await btn('Close').click()
  const [game] = await Promise.all([page.waitForEvent('download'), btn('Export game').click()])
  assert.ok((await readFile(await game.path(), 'utf8')).includes('Land on the dune'))
  assert.deepEqual(errors, [])
  console.log('Playtest, direction, recording, export and storyboard checks passed.')
} finally {
  await browser.close()
}
