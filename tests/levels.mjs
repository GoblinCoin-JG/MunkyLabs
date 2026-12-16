import assert from 'node:assert/strict'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { exercise } from './harness.mjs'
import { startingGame } from '../src/model.ts'
import { levelNames } from '../src/engine/levels.ts'
import { parseProject } from '../src/ai/backup.ts'

for (const kind of ['puzzle', 'platformer', 'flight2d', 'flight3d']) {
  const name = levelNames[kind]
  const board = kind === 'puzzle'
  const spatial = kind === 'flight3d'
  const land = kind === 'platformer'
  const route = kind === 'flight2d'
  await exercise(
    'level-' + kind,
    undefined,
    async ({ page, nav, button, click, save, load, shot, store, root, browser, requests, saved }) => {
      const before = await load()
      const review = page.getByRole('dialog', { name: 'Review level' })
      const body = page.locator('.ld-page')
      const field = (label) => body.getByLabel(label)
      const set = async (label, value) => {
        await field(label).fill(String(value))
        await field(label).press('Enter')
      }
      await nav('Tool workshop')
      await click('Design level')
      await body.waitFor()
      if (board) {
        await field('Board size').selectOption('4')
        await click('Clear board')
        await click('Light row 1, column 1')
        await body.getByText('No solution', { exact: true }).waitFor()
        assert.ok(await button('Review level').isDisabled())
        await shot('impossible')
        await click('Find a fix')
        await body.getByText('One light changes', { exact: true }).waitFor()
        assert.equal(await body.locator('.ld-repaired').count(), 1)
        assert.equal(await body.locator('.ld-grid button[aria-pressed=true]').count(), 2)
        await click('Keep original')
        assert.equal(await body.locator('.ld-grid button[aria-pressed=true]').count(), 1)
        await click('Clear board')
        await click('Light row 1, column 2')
        await click('Find a fix')
        await body.getByText('Two lights change', { exact: true }).waitFor()
        const proposals = body.locator('.ld-changes')
        const firstFix = await proposals.innerText()
        await click('Next fix', body)
        assert.notEqual(await proposals.innerText(), firstFix)
        await click('Previous', body)
        assert.equal(await proposals.innerText(), firstFix)
        await shot('fix')
        await page.setViewportSize({ width: 320, height: 702 })
        assert.ok(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
        await shot('narrow-fix')
        await page.setViewportSize({ width: 1440, height: 900 })
        await click('Use in draft', body)
        await body.getByText('1 move minimum').waitFor()
        await click('Undo level edit')
        await body.getByText('No solution', { exact: true }).waitFor()
        await click('Redo level edit')
        await body.getByText('1 move minimum').waitFor()
        await click('Undo level edit')
        await click('Find a fix')
        assert.deepEqual(await load(), before)
        await page.reload()
        await click('Work in progress')
        await page.getByRole('button', { name: /Unapplied level/ }).click()
        await body.getByText('No solution', { exact: true }).waitFor()
        await click('Clear board')
        await click('Make moves')
        await click('Light row 1, column 1')
        assert.equal(await body.locator('.ld-grid button[aria-pressed=true]').count(), 3)
        await body.getByText('1 move minimum').waitFor()
        await click('Show solution')
        await shot('hint')
        await click('Next move')
        await body.getByText('Board cleared').waitFor()
        await body.getByText('Solution complete.', { exact: false }).waitFor()
        await click('Back to board')
        await click('Undo level edit')
        await body.getByText('All lights off', { exact: true }).waitFor()
        await click('Redo level edit')
        await body.getByText('1 move minimum').waitFor()
      } else {
        const target = land ? 'Landing' : spatial ? 'Ring' : 'Target'
        const label = land ? 'Landing height' : spatial ? 'Altitude' : 'Height'
        const dot = button(target + ' 2', body)
        await dot.click()
        const rect = await dot.boundingBox()
        const initial = await field(label).inputValue()
        await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2)
        await page.mouse.down()
        await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2 + 55, { steps: 7 })
        await page.mouse.up()
        assert.notEqual(await field(label).inputValue(), initial)
        await page.keyboard.press('Control+z')
        assert.equal(await field(label).inputValue(), initial)
        await page.keyboard.press('Control+Shift+z')
        assert.notEqual(await field(label).inputValue(), initial)
        await dot.press('ArrowUp')
        await click('Add after')
        assert.equal(await body.locator('.ld-stop').count(), 4)
        await click('Earlier')
        await click('Remove')
        assert.equal(await body.locator('.ld-stop').count(), 3)
        if (spatial) {
          await click('Left and right')
          await set('Right offset', 22)
          await shot('offset')
          await set('Right offset', 0)
          await click('Align all')
          await click('Altitude')
        }
        if (land) await set('Platform width', 176)
        await set(label, land ? 150 : spatial ? 0 : 290)
        await click('Match heights')
        if (land) await click('Landing 1')
        await shot('shape')
      }
      await page.setViewportSize({ width: 320, height: 702 })
      assert.ok(await body.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      if (board) assert.ok((await button('Light row 1, column 1').boundingBox()).width >= 38)
      await shot('phone')
      await page.setViewportSize({ width: 1440, height: 900 })
      await shot('draft')
      await nav('Tool workshop')
      await click('Resume level')
      await click('Review level')
      const canvas = review.locator('canvas')
      await canvas.waitFor()
      const apply = button('Apply to game', review)
      if (route) {
        assert.ok(await apply.isDisabled())
        await review.getByLabel(/Turn off 1 storyboard waypoint/).check()
        await click('Back to design', review)
        assert.equal((await load()).beats[0].waypoint, true)
        await click('Review level')
        assert.ok(await apply.isDisabled())
        await review.getByLabel(/Turn off 1 storyboard waypoint/).check()
      }
      if (board) {
        await canvas.press('Space')
        await review.locator('.ws-won').waitFor()
      }
      await shot('review')
      await page.setViewportSize({ width: 320, height: 702 })
      assert.ok(await review.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
      const bounds = await review.boundingBox()
      const back = await button('Back to design', review).boundingBox()
      assert.ok(back.x - bounds.x >= 12)
      await shot('narrow-review')
      await page.setViewportSize({ width: 1440, height: 900 })
      assert.deepEqual(await load(), before)
      await save('Apply to game', review)
      await page.getByText('Saved design', { exact: true }).waitFor()
      const p = await load()
      assert.equal(p.game.level.kind, kind)
      assert.equal(p.game.goal, board ? 16 : 3)
      assert.deepEqual(parseProject(JSON.stringify(p)).game, p.game)
      if (route) assert.deepEqual(p.beats, [{ ...before.beats[0], waypoint: false }])
      if (land) assert.ok(p.game.level.points.some((p) => p.width === 176))
      if (board) assert.deepEqual(p.game.level.rows, ['1100', '1000', '0000', '0000'])
      const [record] = (await store.list()).projects
      assert.equal(record.versions.length, 1)
      assert.deepEqual(await load(record.versions[0].id), before)
      await page.reload()
      await saved()
      await click('Find in project')
      const find = page.getByRole('dialog', { name: 'Find in project' })
      await find.getByRole('combobox').fill(name)
      await find.getByRole('option').filter({ hasText: name }).first().click()
      await page.getByText('Saved design', { exact: true }).waitFor()
      await nav('Tool workshop')
      await click('Help & shortcuts')
      const help = page.getByRole('dialog', { name: 'Help & shortcuts', exact: true })
      const search = help.getByRole('searchbox', { name: 'Search help' })
      await search.fill(name)
      const shortcut = button('Open ' + name, help)
      await shortcut.waitFor()
      if (board) {
        await search.fill('Find a fix')
        await shortcut.waitFor()
        await shot('help-fix')
      }
      await shortcut.click()
      await help.waitFor({ state: 'hidden' })
      await body.getByText('Saved design', { exact: true }).waitFor()
      await click('Use generated level')
      await click('Discard draft')
      await click('Discard edits')
      assert.deepEqual(await load(), p)
      await click('Export')
      const [file] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('.export-list button').filter({ hasText: 'Playable game' }).click(),
      ])
      const path = join(root, 'course.html')
      await file.saveAs(path)
      const paths = [path]
      paths.push(join(record.folder, record.files.find((f) => f.title === 'Launch prototype').path))
      for (const html of paths) {
        const tab = await browser.newPage({ offline: true, viewport: { width: 1024, height: 720 } })
        tab.setDefaultTimeout(14000)
        if (land) {
          await tab.clock.install({ time: 1000 })
          await tab.clock.pauseAt(2000)
        }
        await tab.goto(pathToFileURL(html).href)
        const score = tab.locator('#score')
        await score.filter({ hasText: board ? '13 / 16' : '0 / 3' }).waitFor()
        const play = tab.locator('canvas')
        if (board) await play.press('Space')
        else {
          await play.focus()
          if (!spatial) await tab.keyboard.down('ArrowRight')
          if (land) {
            for (let i = 1; i <= 3; i++) {
              await tab.keyboard.press('Space')
              await tab.clock.runFor(853)
              assert.match(await score.innerText(), new RegExp(i + ' / 3'))
            }
          } else await tab.keyboard.down('Space')
        }
        await score.filter({ hasText: board ? '16 / 16' : '3 / 3' }).waitFor()
        await shot('export', tab)
        await tab.close()
      }
      if (land || board) {
        await click('Use generated level')
        await click('Review level')
        await save('Apply to game', review)
        await body.getByText('Generated level', { exact: true }).waitFor()
        const restored = await load()
        assert.equal(restored.game.level, undefined)
        assert.equal(restored.game.goal, p.game.goal)
        const [latest] = (await store.list()).projects
        assert.equal(latest.versions.length, 2)
        const snap = latest.versions.find((v) => v.id !== record.versions[0].id)
        assert.deepEqual((await load(snap.id)).game, p.game)
      }
      assert.equal(requests.length, 0)
      console.log(kind, 'level, draft recovery, local preview, checkpoint and offline player passed.')
    },
    {
      brief: { name: 'Studio ' + kind },
      setup(p) {
        p.id = 'level' + kind
        delete p.concept
        p.game = { ...startingGame(p.name, kind, p.accent), goal: board ? 9 : 3 }
        if (route) {
          const state = {
            x: 365,
            y: 280,
            z: 0,
            yaw: 0,
            score: 0,
            goal: 3,
            won: false,
            paused: true,
            hint: 'Go',
            target: 'First',
          }
          p.beats = [
            {
              id: 'post',
              title: 'Lookout',
              notes: 'Keep my route',
              image: '/art/sky.webp',
              state,
              kind,
              seed: p.game.seed,
              waypoint: true,
            },
          ]
          p.game.waypoints = [{ x: state.x, y: state.y, z: 0, label: 'Lookout' }]
        }
      },
    },
  )
}
