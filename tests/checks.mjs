import assert from 'node:assert/strict'
import { projectPoint } from '../src/workshop/spatial.ts'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/layout.ts'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
const answer = {
  name: 'Three signals',
  steps: [
    { keys: ['Space'], frames: 2 },
    { frames: 10 },
    { tap: [672, 135], frames: 1 },
    { keys: ['Space'], frames: 4 },
  ],
  expect: { kind: 'win' },
}
const fixture = {
  ...harbor,
  code: harbor.code
    .replace('let x=-5', 'const variant=Math.floor(Math.random()*90000); let x=-5')
    .replace("'Pier at '", "variant+' · Pier at '"),
}
await exercise(
  'checks',
  fixture,
  async (h) => {
    const { page, click, button, save, game, load, shot, requests, store, root } = h
    const field = (name) => page.getByLabel(name, { exact: true })
    const modal = page.getByRole('dialog', { name: 'Playtest checks' })
    const pass = modal.locator('.pc-pass'),
      fail = modal.locator('.pc-fail')
    await click('Current game')
    await click('Playtest checks')
    await click('Run check')
    await pass.waitFor()
    await modal.getByLabel('Insert tap from Saved game').click()
    // Playwright uses integer viewport coordinates on sub-pixel CSS bounds.
    assert.ok(Math.abs(Number(await field('X').inputValue()) - 480) <= 3)
    assert.ok(Math.abs(Number(await field('Y').inputValue()) - 270) <= 3)
    await click('Remove action')
    await click('Repeat action')
    await click('Hold Space')
    await click('Tap')
    await field('X').fill('400')
    await field('Y').fill('275')
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('phone')
    assert.ok(await modal.evaluate((m) => m.scrollWidth <= m.clientWidth + 1))
    await page.setViewportSize({ width: 1440, height: 900 })
    page.once('dialog', (d) => d.accept())
    await click('New', modal)
    await modal.locator('summary').click()
    await field('Test goal').fill('Does three clicks win?')
    await click('Suggest actions')
    await modal.getByText(/Codex proposed/).waitFor()
    assert.equal(requests.length, 1)
    assert.ok(requests[0].game.code)
    assert.equal(requests[0].game.models, undefined)
    assert.equal(requests[0].game.sounds, undefined)
    assert.equal(await pass.count(), 0)
    await click('Run check')
    await pass.waitFor()
    assert.match(await modal.locator('.pc-result').innerText(), /Complete · 3 \/ 3/)
    await shot('pass')
    await save('Save check', modal)
    const stored = (await load()).playtests
    assert.deepEqual(stored[0].steps, answer.steps)
    const w = (await store.list()).projects[0]
    const manifest = JSON.parse(await readFile(join(root, 'games', 'game-' + w.id, 'project.json'), 'utf8'))
    assert.match(manifest.current.checksFile, /^src\/playtests-/)
    assert.deepEqual(
      JSON.parse(await readFile(join(root, 'games', 'game-' + w.id, manifest.current.checksFile), 'utf8')),
      stored,
    )
    await click('New', modal)
    await field('Check name').fill('First signal')
    await save('Save check', modal)
    await field('Check name').fill('Keep this unsaved change')
    await click('Run saved checks', modal)
    const overview = modal.locator('.pc-suite')
    const done = overview.getByText('Finished · 2 / 2 checks', { exact: true })
    await done.waitFor()
    assert.match(await overview.innerText(), /Saved game · 2 \/ 2 passed/)
    await click('Back to check')
    assert.equal(await field('Check name').inputValue(), 'Keep this unsaved change')
    await field('Check name').fill('First signal')
    await click('Close', modal)
    await page.reload()
    await page.locator('.project-pick').waitFor()
    await page.keyboard.press('Control+k')
    const search = page.getByRole('combobox', { name: 'Search this project' })
    await search.fill('Three signals')
    await search.press('Enter')
    await modal.waitFor()
    assert.equal(await field('Check name').inputValue(), 'Three signals')
    await click('Close', modal)
    await click('Current game')
    await page.locator('#custom-brief').fill('Change the number of clicks required to win.')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    assert.match(requests[1].context, /Three signals/)
    await click('Playtest checks')
    assert.equal(await field('Check name').inputValue(), answer.name)
    await click('Run saved checks')
    await done.waitFor()
    assert.match(await overview.innerText(), /Draft · 1 \/ 2 passed/)
    assert.match(await overview.innerText(), /New failure/)
    assert.match(await overview.innerText(), /First difference · Action 4 · win state/)
    const [report] = await Promise.all([page.waitForEvent('download'), click('Save report')])
    const text = await readFile(await report.path(), 'utf8')
    assert.match(text, /Three signals/)
    assert.match(text, /Draft · Failed · In play · 3 \/ 3/)
    assert.match(text, /First signal/)
    assert.equal(requests.length, 2, 'Saved checks should run without model requests')
    await shot('suite')
    await page.setViewportSize({ width: 390, height: 844 })
    assert.ok(await overview.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await shot('suite-phone')
    await page.setViewportSize({ width: 1440, height: 900 })
    await click('Run again', overview)
    await click('Stop checks', overview)
    await overview.getByText(/^Stopped/).waitFor()
    await click('Run again', overview)
    await done.waitFor()
    await click('Inspect Three signals', overview)
    await pass.waitFor()
    await fail.waitFor()
    assert.equal(await field('Inspect action').inputValue(), '4')
    const reports = await modal.locator('.pc-result p').allTextContents()
    assert.match(reports[0], /Complete · 3 \/ 3/)
    assert.match(reports[1], /In play · 3 \/ 3/)
    assert.equal(reports[0].split(' · ')[2], reports[1].split(' · ')[2])
    await modal.locator('.pc-plot summary').click()
    const track = modal.getByLabel('Track measurement')
    await track.selectOption({ label: 'traveler' })
    await modal.getByRole('slider', { name: 'traveler · X timeline' }).waitFor()
    assert.match(await modal.locator('.pc-key').innerText(), /-2/)
    await modal.getByRole('combobox', { name: 'Axis' }).selectOption('2')
    assert.match(await modal.locator('.pc-key').innerText(), /Saved game\s*0/)
    await modal.locator('.pc-plot summary').click()
    await shot('comparison')
    await field('Inspect action').fill('1')
    await click('First difference · Action 4 · win state')
    assert.equal(await field('Inspect action').inputValue(), '4')
    await modal.getByText('Review results with Codex').click()
    await click('Ask Codex to review')
    await modal.getByText('The draft reached the goal but stayed in play.').waitFor()
    assert.equal(requests[2].runs[1].passed, false)
    assert.equal(requests[2].runs[0].passed, true)
    assert.equal(requests[2].game, undefined)
    assert.equal(requests[2].focus.action, 4)
    assert.equal(await button('Review suggested area').count(), 0)
    await click('Draft · Action 2')
    assert.equal(await field('Inspect action').inputValue(), '2')
    await click('Use Saved game frame')
    await modal.getByRole('checkbox', { name: /Include one frame/ }).check()
    await click('Review again')
    await button('Review again').waitFor()
    assert.deepEqual(requests[3].focus, { run: 0, action: 2 })
    assert.equal(requests[3].runs[0].states[2].scene, undefined)
    assert.equal(await modal.locator('.pc-area').count(), 1)
    await shot('feedback')
    await click('Review suggested area')
    const editor = page.getByRole('dialog', { name: 'Saved game · Action 2', exact: true })
    const surface = editor.getByLabel('Annotate the captured frame')
    await editor.locator('button[aria-label="Download PNG"]:enabled').waitFor()
    await click('Undo mark', editor)
    assert.ok(await button('Undo mark', editor).isDisabled())
    await click('Redo mark', editor)
    await click('Select scene object', editor)
    const b = await surface.boundingBox()
    const hit = projectPoint({ eye: [1, 6, 12], target: [0, 0, 0], fov: 50 }, [3, 1.5, -1])
    await surface.click({ position: { x: (b.width * hit.x) / 960, y: (b.height * hit.y) / 540 } })
    await editor.getByRole('status').filter({ hasText: 'beacon' }).waitFor()
    await shot('marked')
    await save('Add to storyboard', editor)
    const marked = (await load()).beats.at(-1)
    assert.deepEqual(marked.subject, { game: fixture.id, object: 'beacon', layout: 'coast' })
    assert.equal(marked.marks[0].kind, 'box')
    assert.deepEqual(marked.marks[0].points, [0.58, 0.24, 0.7, 0.53])
    assert.notEqual(marked.image, marked.raw)
    assert.match(marked.notes, /World position/)
    await field('Inspect action').fill('3')
    assert.equal(await modal.locator('.pc-area').count(), 0)
    await click('Mark up frame')
    const tap = page.getByRole('dialog', { name: 'Saved game · Action 3' })
    await tap.getByText(/Yellow shows/).waitFor()
    await page.keyboard.press('Escape')
    await tap.waitFor({ state: 'hidden' })
    await modal.waitFor()
    await field('Inspect action').fill('2')
    await click('Use Draft frame')
    assert.match(await modal.locator('.pc-result').last().innerText(), /1 \/ 3/)
    await save('Save frame', modal)
    const beat = (await load()).beats.at(-1)
    assert.match(beat.notes, /Draft · Failed/)
    assert.match(beat.notes, /after action 2/)
    assert.match(beat.notes, /Codex review/)
    assert.match(beat.image, /^data:image\/webp/)
    await click('Mark up frame')
    const revision = page.getByRole('dialog', { name: 'Draft · Action 2' })
    await revision.locator('button[aria-label="Download PNG"]:enabled').waitFor()
    const direction = revision.getByLabel('Direction')
    await direction.fill((await direction.inputValue()) + '\\nCheck the beacon.')
    await click('Prepare revision', revision)
    await modal.waitFor({ state: 'hidden' })
    assert.match(await page.locator('#custom-brief').inputValue(), /Saved game · Passed/)
    assert.match(await page.locator('#custom-brief').inputValue(), /Check the beacon/)
    await page.locator('.ct-attached img').waitFor()
    assert.equal(requests.length, 4)
    assert.equal((await game()).code, fixture.code)
    console.log(
      'Scripted keyboard, wait and tap, a checked Codex proposal, isolated test file, fixed seed comparison, failure at the boundary, frame report and prepared revision passed.',
    )
  },
  {
    codex(task, n) {
      const body = JSON.parse(task.text)
      if (body.goal) return JSON.stringify(answer)
      if (body.runs) {
        if (n === 3) assert.equal(task.image, undefined)
        else assert.match(task.image, /^data:image\/webp/)
        return JSON.stringify({
          summary: 'The draft reached the goal but stayed in play.',
          findings: [
            {
              run: 1,
              action: 2,
              note: 'Waiting did not change the score.',
              suggestion: 'Check when the final step registers.',
              box: [0.1, 0.2, 0.8, 0.7],
            },
            {
              run: 0,
              action: 2,
              note: 'The next destination is to the right.',
              suggestion: 'Check the marker.',
              box: [0.58, 0.24, 0.7, 0.53],
            },
          ],
          next: 'Try a fourth input.',
        })
      }
      return '{"mode":"patch"}\n---SOURCE---\n' + fixture.code.replace('x>=dest.x', 'x>dest.x')
    },
  },
)
