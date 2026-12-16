import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPlan, createConcept, section } from '../src/model.ts'
import { interview, saveAnswers } from '../src/book/interview.ts'
import { parseProject } from '../src/ai/backup.ts'

const concept = createConcept('Drift', '')
const linked = { ...concept, ...saveAnswers(concept, interview(concept), ['Slow', 'Explore'])!.patch }
test('interview preserves IDs, linked drafts and independent board edits across repeated sessions', () => {
  const p = parseProject(JSON.stringify(linked))
  const answers = interview(p)
  assert.deepEqual(
    answers.map((a) => a.body),
    ['Slow', 'Explore', '', ''],
  )
  assert.equal(saveAnswers(p, answers, ['Slow', '  ', '', '']), undefined)
  const updated = saveAnswers(p, answers, ['Calm'])!
  assert.ok(updated.checkpoint)
  assert.equal(updated.patch.cards.length, p.cards.length)
  assert.equal(updated.patch.cards[0].text, 'Calm')
  assert.deepEqual(updated.patch.sections[0].cardIds, [p.cards[0].id])
  p.cards[0].text = 'Slow on land'
  const independent = saveAnswers(p, interview(p), ['Fast'])!
  assert.equal(independent.patch.cards[0].text, 'Slow on land')
  assert.equal(independent.patch.sections[0].body, 'Fast')
  p.sections[0].title = 'Movement feel'
  assert.equal(interview(p)[0].body, 'Slow')
})
test('later approvals, titled decisions, locked notes and unrelated sections survive interview edits', () => {
  const p = parseProject(JSON.stringify(linked))
  const initial = interview(p)
  p.sections[0].status = 'Approved'
  assert.throws(() => saveAnswers(p, initial, ['Urgent']), /changed/)
  p.sections.push(section('Creative rules', 'No hurry'))
  p.cards[1].locked = true
  const result = saveAnswers(p, interview(p), ['Urgent', 'Slow', '', 'Timers'])!
  assert.equal(result.patch.cards[1].text, 'Explore')
  assert.equal(result.patch.sections[0].body, 'Slow')
  assert.equal(result.patch.sections[2].body, 'No hurry')
})
test('chat cannot use mixed case, spaces or duplicated headings to bypass a locked decision', () => {
  const p = {
    ...concept,
    sections: [section('Rules of play', 'First'), { ...section('Rules of play', 'Keep'), locked: true }],
  }
  const edit = () => applyPlan(p, [{ type: 'doc', title: ' Rules  OF\u00a0Play ', text: 'Replace' }])
  assert.throws(edit, /locked/)
  p.sections[1].locked = false
  assert.throws(edit, /More than one/)
  assert.equal(p.sections[0].body, 'First')
})
