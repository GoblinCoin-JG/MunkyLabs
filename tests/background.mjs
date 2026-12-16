import assert from 'node:assert/strict'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { exercise } from './harness.mjs'
import { arch, ping, gateway } from './fixtures/media.ts'
import { importGeometry } from '../src/custom/importModel.ts'
const original = {
  ...gateway,
  models: [
    {
      key: 'model1',
      title: 'Gate',
      color: '#ffbe5d',
      geometry: importGeometry(new TextEncoder().encode(arch).buffer, 'gate.obj'),
    },
  ],
  sounds: [{ key: 'sound1', title: 'Chime', audio: ping, gain: 1 }],
}
const patch = (n) =>
  '{"mode":"patch"}\n---SOURCE---\n' +
  `
let score=0,held=false
function frame(i){
const pressed=i.pointer.tap||(i.keys.Space&&!held);held=i.keys.Space
if(pressed)score++
return {score,goal:3,won:score===3,hint:'Pass ${n} · Tap three times',audio:pressed?[['sound','sound1']]:[],
commands:[['gradient','#172f54','#508985'],['camera',0,0,8,0,0,0,52],['mesh','model1',0,0,0,4,score*.4,0,0,'portal'],['text','Pass ${n}',480,285,29,'#fff','center']]}
}`
async function start(page, click, n) {
  await click('Current game')
  await page.locator('#custom-brief').fill('Open this gate in three taps with a chime on each tap.')
  await page.getByLabel('Generation mode').selectOption(String(n))
  await click('Preview edit', page.locator('.ct-prompt'))
  await page.locator('.cg-progress').filter({ hasText: 'You can close this tab' }).waitFor()
}
const files = (root) => readdir(join(root, 'games', '.preview-jobs'))
const empty = async (root) => {
  for (let i = 0; i < 30; i++) {
    if (!(await files(root)).length) return
    await sleep(60)
  }
  assert.deepEqual(await files(root), [])
}
const play = async (page, click, n) => {
  await click('Start game')
  await page
    .locator('.ct-hint')
    .filter({ hasText: 'Pass ' + n })
    .waitFor()
}
let release
const opened = new Promise((ok) => {
  release = ok
})
await exercise(
  'background',
  original,
  async (h) => {
    const { button, click, game, reopen, save, shot, root, sample, requests } = h
    let page = h.page
    await start(page, click, 3)
    await page.locator('.cg-progress').filter({ hasText: 'Pass 2 of 3' }).waitFor()
    await shot('running')
    assert.equal(requests.length, 2)
    await page.close()
    page = await reopen()
    await click('View generation')
    await page.locator('.cg-progress').filter({ hasText: 'Pass 2 of 3' }).waitFor()
    assert.equal(requests.length, 2)
    await page.close()
    release()
    for (let i = 0; i < 100 && requests.length !== 3; i++) await sleep(60)
    assert.equal(requests.length, 3)
    await sleep(350)
    h.restart()
    page = await reopen()
    await click('View generation')
    await page.locator('.cg-picker').filter({ hasText: '3 of 3 complete' }).waitFor()
    assert.equal(await button('Start game').count(), 1)
    assert.equal((await game()).code, original.code)
    assert.doesNotMatch(JSON.stringify(requests), /data:audio|geometry|base64/)
    assert.match(requests[1].previous.code, /Pass 1/)
    assert.match(requests[2].previous.code, /Pass 2/)
    await play(page, click, 3)
    const note = 'Keep the new lighting but make the arch easier to find.'
    await page.locator('#custom-brief').fill(note)
    await click('2 · Check controls')
    assert.equal(await page.locator('#custom-brief').inputValue(), note)
    await play(page, click, 2)
    await shot('picker')
    await page.reload()
    await click('View generation')
    await play(page, click, 2)
    assert.equal(await page.locator('#custom-brief').inputValue(), note)
    await page.getByText(/Restored unsent text/).waitFor()
    await page.locator('#custom-brief').fill('')
    await save('Apply to game')
    await empty(root)
    assert.match((await game()).code, /Pass 2/)
    assert.deepEqual((await game()).models, original.models)
    assert.deepEqual((await game()).sounds, original.sounds)
    await sample('background', await game())
    await page.reload()
    await button('Current game').waitFor()
    assert.equal(await button('View generation').count(), 0)
    assert.equal(requests.length, 3)
    console.log(
      'Closed all tabs twice, recovered running and completed passes across server restart, chose pass 2 of 3 with local media intact, and removed the job.',
    )
  },
  {
    codex: async (_, n) => {
      if (n === 2) await opened
      return patch(n)
    },
  },
)

let stopped = false
await exercise(
  'continue',
  original,
  async (h) => {
    const { page, click, button, game, requests, shot, root } = h
    await start(page, click, 2)
    await page.locator('.cg-progress').filter({ hasText: 'Pass 2 of 2' }).waitFor()
    await click('Stop run')
    await page.locator('.cg-picker').filter({ hasText: 'Stopped by you' }).waitFor()
    assert.ok(stopped)
    await shot('stopped')
    assert.equal((await game()).code, original.code)
    await page.reload()
    await click('View generation')
    await click('Continue from pass 1 · 1 more request')
    await page.locator('.cg-picker').filter({ hasText: '2 of 2 complete' }).waitFor()
    await play(page, click, 3)
    assert.equal(requests.length, 3)
    assert.match(requests[2].previous.code, /Pass 1/)
    await click('Discard')
    await empty(root)
    assert.equal((await game()).code, original.code)
    assert.equal(await button('Apply to game').count(), 0)
    console.log(
      'Stopped during a later pass, reopened the prior draft, explicitly continued once, then discarded without changing the game.',
    )
  },
  {
    codex: async (_, n, signal) => {
      if (n === 2) {
        await sleep(25000, undefined, { signal }).catch(() => {
          stopped = signal.aborted
        })
      }
      return patch(n)
    },
  },
)
