import assert from 'node:assert/strict'
import { exercise } from './harness.mjs'
import { harbor } from './fixtures/layout.ts'
import { interview, saveAnswers } from '../src/book/interview.ts'

await exercise(
  'interview',
  harbor,
  async ({ page, click, button, project, load, shot, store, saved }) => {
    const open = async () => {
      await click('Studio settings')
      await click('Start a design interview')
    }
    const save = async () => {
      await click('Save')
      await button('Studio settings').waitFor()
      await saved()
    }
    await open()
    const feel = page.locator('dialog').getByLabel('Game feel', { exact: true })
    assert.equal(await feel.inputValue(), 'Gentle waves')
    await feel.fill('Heavy swell')
    await click('Go to Design pillars')
    await page.getByText(/separate canvas edits/).waitFor()
    await page.locator('dialog').getByLabel('Design pillars', { exact: true }).fill('Inspect the piers')
    await click('Go to Creative rules')
    assert.equal(await page.locator('dialog').getByLabel('Creative rules', { exact: true }).isEditable(), false)
    await page.locator('.interview-extra summary').click()
    await page.getByText(/draw attention to Coral arch/).waitFor()
    await click('Give it a recognizable silhouette')
    await shot('followup')
    await save()
    const result = await load()
    assert.equal(result.sections.length, project.sections.length + 1)
    assert.equal(result.cards.length, project.cards.length + 1)
    assert.equal(result.sections.find((s) => s.interviewKey === 'feel').body, 'Heavy swell')
    assert.equal(result.cards.find((c) => c.title === 'Game feel').text, 'Heavy swell')
    assert.equal(result.cards.find((c) => c.title === 'Design pillars').text, 'Board annotation')
    assert.equal(result.sections.at(-1).factKeys[0], 'system/harbor/coast')
    assert.equal(result.sections.find((s) => s.locked).body, 'No timer')
    const baseline = (await store.list()).projects[0]
    assert.equal(baseline.versions[0].label, 'Before design interview')
    await page.reload()
    await open()
    assert.equal(await feel.inputValue(), 'Heavy swell')
    await click('Go to Creative rules')
    await save()
    assert.deepEqual((await store.list()).projects[0], baseline)
    console.log(
      'Reopened an interview with a 3D follow-up. Edited linked drafts, preserved separate board edits and locked rules, and verified that a second save creates no duplicates.',
    )
  },
  {
    setup(p) {
      Object.assign(p, saveAnswers(p, interview(p), ['Gentle waves', 'Sail', '', 'No timer']).patch)
      p.cards.find((c) => c.title === 'Design pillars').text = 'Board annotation'
      p.sections.find((s) => s.interviewKey === 'rules').locked = true
    },
  },
)
