import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { exercise } from './harness.mjs'
import { farm, crops, visual } from './fixtures/systems.ts'
import { parseProject } from '../src/ai/backup.ts'
import { sourceContext } from '../src/custom/context.ts'
import { resolveEditor } from '../src/workshop/systems.ts'
import { impact } from '../src/book/continuity.ts'

await exercise(
  'memory',
  farm,
  async (h) => {
    const { click, nav, button, page, shot, save, load, requests, game, store } = h
    const modal = page.locator('dialog[open]')
    const before = await load()
    await nav('Crop catalog')
    await page.getByLabel('Sale price row 1').fill('9')
    await click('Review changes (1)')
    await modal.getByText('Linked design decisions').waitFor()
    await shot('value')
    await save('Apply to game', modal)
    const changed = await load()
    const warnings = impact(before, changed)
    assert.equal(warnings.length, 1)
    assert.equal(warnings[0].kind, 'Locked decision')
    assert.match(warnings[0].detail, /Sale price · 4 → 9/)
    assert.ok(changed.sections[0].locked)
    assert.deepEqual(changed.sections[0], before.sections[0])
    assert.match(changed.log[0].details[0], /Sale price · 4 → 9/)
    assert.deepEqual(parseProject(JSON.stringify(changed)).log, changed.log)
    const brief = JSON.parse(sourceContext(changed))
    assert.match(brief.design[0].linkedValues[0], /Crop catalog/)
    assert.match(brief.history[0].changes[0], /4 → 9/)
    const ws = (await store.list()).projects[0]
    const doc = ws.files.find((f) => f.path.endsWith('.md'))
    assert.match(await readFile(join(ws.folder, doc.path), 'utf8'), /Sale price · 4 → 9/)
    await nav('Design doc')
    await click('History', page.locator('.gd-nav'))
    await page.getByLabel('Search project history').fill('Sale price')
    await page.locator('.gd-changes').filter({ hasText: 'Sale price · 4 → 9' }).waitFor()
    await shot('log')
    await click('Current game')
    await page.locator('#custom-brief').fill('Organize the produce catalog.')
    await click('Preview edit', page.locator('.ct-prompt'))
    await button('Apply to game').waitFor()
    const notice = page.locator('.ct-impact-banner')
    assert.match(await notice.innerText(), /Market bar chart/)
    assert.match(await notice.innerText(), /Market economy/)
    await click('Apply to game')
    await modal.getByText('Review linked changes').waitFor()
    await shot('warning')
    await click('Prepare a revision with Codex', modal)
    assert.match(await page.locator('#custom-brief').inputValue(), /Market bar chart/)
    assert.equal(requests.length, 1)
    assert.equal((await game()).systems[0].key, 'crops')
    await click('Apply to game')
    await save('Apply linked changes', modal)
    assert.equal((await game()).systems[0].key, 'menu')
    await page.reload()
    await nav('Market bar chart')
    await click('Start tool')
    await page.locator('.ct-hint').filter({ hasText: 'Price 4' }).waitFor()
    await page.locator('.ct-stage canvas').click({ position: { x: 170, y: 165 } })
    const select = page.getByLabel('Game data', { exact: true })
    await select.selectOption('menu')
    await shot('reconnect')
    await click('Revise')
    await button('Apply changes').waitFor()
    assert.equal(requests[1].system.key, 'menu')
    assert.equal(requests[1].system.value[0].price, 9)
    await save('Apply changes')
    await click('Start tool')
    await page.locator('.ct-hint').filter({ hasText: 'Price 9' }).waitFor()
    const project = await load()
    assert.equal(resolveEditor(project, project.cartridges[1].editor).key, 'menu')
    assert.equal(project.sections[0].locked, true)
    console.log(
      'Verified linked decisions, searchable changes, saved Markdown, explicit review for broken links and successful visual tool reconnection.',
    )
  },
  {
    setup(p) {
      p.sections = [
        {
          id: 'market',
          title: 'Market economy',
          body: 'A market where each player can choose a crop.',
          status: 'Approved',
          locked: true,
          factKeys: ['system/farm/crops'],
        },
      ]
      p.cartridges.push({ ...visual, editor: { gameId: farm.id, system: crops } })
    },
    model(req, n) {
      if (n === 1)
        return {
          ...req.previous,
          systems: req.previous.systems.map((s) =>
            s.key === 'crops' ? { ...s, key: 'menu', title: 'Produce' } : s,
          ),
          code: req.previous.code.replace('const {crops,', 'const {menu:crops,'),
        }
      return {
        ...req.previous,
        code: req.previous.code.replace('i.data.crops', 'i.data.menu').replace("key:'crops'", "key:'menu'"),
      }
    },
  },
)
