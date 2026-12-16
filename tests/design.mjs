import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { farm } from './fixtures/systems.ts'
import { section } from '../src/model.ts'
import { sourceContext } from '../src/custom/context.ts'
import { designMarkdown } from '../src/book/model.ts'

const rule = {
  ...section('Market days', 'No timers at the stand.', 'Verified'),
  locked: true,
  factKeys: ['system/farm/crops'],
}
const proposal = {
  title: 'Learning to trade',
  body: 'Try a sale. Earnings reflect the selected crop.',
  reason: 'The crop catalog sets sale prices.',
  links: ['system/farm/crops'],
}
const review = {
  concerns: ['High prices may overshadow other choices.'],
  proposals: [proposal, { ...proposal, id: rule.id, title: rule.title, body: 'Add a timer' }],
  questions: [
    {
      title: 'Closing the stall',
      prompt: 'How should the market close?',
      ideas: ['At the player’s signal', 'When the baskets are empty'],
    },
  ],
}
await exercise(
  'design',
  farm,
  async (h) => {
    const { page, click, nav, save, load, shot, button, requests, store } = h
    const dialog = page.getByRole('dialog', { name: 'Design review' })
    const modal = page.locator('dialog[open]')
    await nav('Crop catalog')
    await page.getByLabel('Sale price row 1').fill('12')
    await click('Review changes (1)')
    await save('Apply to game', modal)
    const result = await load()
    assert.deepEqual(result.sections.at(-1), rule)
    assert.match(sourceContext(result), /Content changed/)
    assert.match((await designMarkdown(result, true)).markdown, /Needs review/)
    await page.reload()
    await nav('Design doc')
    await click('Design review (1)')
    await dialog.getByText(/Crop catalog · Content changed/).waitFor()
    await shot('linked')
    await save('Confirm values', dialog)
    assert.deepEqual((await load()).sections.at(-1), rule)
    await page.getByLabel('Review focus').fill('What is missing in the early game?')
    await click('Ask for review')
    await dialog.getByText(review.concerns[0]).waitFor()
    assert.equal(requests.length, 1)
    assert.ok(!requests[0].editable.some((s) => s.id === rule.id))
    assert.ok(!JSON.stringify(requests[0]).includes('function frame'))
    assert.ok(await page.getByLabel('Revise Market days').isDisabled())
    await page.getByLabel('Add Learning to trade').check()
    await page
      .getByLabel('Draft Learning to trade')
      .fill('Trading starts with one sale. Each crop has its own value.')
    await click('At the player’s signal')
    await shot('codex')
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('phone')
    assert.ok(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth + 1))
    await page.setViewportSize({ width: 1440, height: 900 })
    await save('Save selected drafts (2)', dialog)
    const next = await load()
    assert.equal(next.sections.at(-2).status, 'Proposed')
    assert.equal(next.sections.at(-1).body, 'At the player’s signal')
    assert.deepEqual(next.sections.at(-2).factKeys, proposal.links)
    assert.deepEqual(
      next.sections.find((s) => s.id === rule.id),
      rule,
    )
    assert.equal(
      (await load((await store.list()).projects[0].versions[0].id)).sections.length,
      result.sections.length,
    )
    await button('Design review').waitFor()
    await click('Game', page.locator('.gd-nav'))
    const data = page.locator('.dr-directory details').filter({ hasText: 'Crop catalog' }).first()
    await data.locator('summary').click()
    await data.getByText(/Sale price 12/).waitFor()
    await shot('directory')
    await click('Plum', data)
    await page.locator('input[aria-label="Crop row 2"]:focus').waitFor()
    assert.equal(requests.length, 1)
    console.log(
      'Persistent design review detected a changed table, acknowledged values, blocked a locked rewrite and approved two drafts. A live row opened in its editor.',
    )
  },
  {
    setup(p) {
      p.sections.push(rule)
    },
    codex() {
      return JSON.stringify(review)
    },
  },
)

await exercise(
  'ideas',
  undefined,
  async (h) => {
    const { page, nav, click, save, load, requests, shot } = h
    await nav('Design doc')
    await click('Design review')
    const modal = page.getByRole('dialog', { name: 'Design review' })
    await modal.getByText(/first ten seconds of Paper Museum/).waitFor()
    await click('Give the player one reversible choice')
    await shot('local')
    await save('Save selected drafts (1)', modal)
    const p = await load()
    assert.equal(p.sections.at(-1).title, 'First playable moment')
    assert.equal(p.concept, true)
    assert.equal(p.cartridges, undefined)
    assert.equal(requests.length, 0)
    console.log('Preproduction review worked without a model, game or demo.')
  },
  { brief: { name: 'Paper Museum', description: 'Fold a paper museum after dark.' } },
)
