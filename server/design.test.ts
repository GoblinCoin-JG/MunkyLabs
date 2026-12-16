import test from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, gamePatch, note, section } from '../src/model.ts'
import { farm } from '../tests/fixtures/systems.ts'
import { parseProject } from '../src/ai/backup.ts'
import { gameFields, designMarkdown } from '../src/book/model.ts'
import { follow, preserveReadings } from '../src/book/watch.ts'
import {
  prepareReview,
  proposalIssue,
  applyProposals,
  readReviewInput,
  readReview,
  localQuestions,
} from '../src/book/review.ts'
import { sourceContext } from '../src/custom/context.ts'

const concept = createConcept('Farm', 'Grow a seedling')
const market = { ...concept, ...gamePatch(concept, farm) }
const card = note('Greenhouse', 'Grow basil')
const rule = {
  ...section('Market days', 'There are no timers.', 'Verified'),
  locked: true,
  cardIds: [card.id],
  factKeys: ['system/farm/crops'],
}
const project = { ...market, sections: [...concept.sections, rule], cards: [card] }
test('change readings flag linked rows and cards without changing locked content or reacting to note movement', async () => {
  const next = structuredClone(project)
  const s = next.cartridges![0].systems![0]
  assert.equal(s.kind, 'table')
  if (s.kind !== 'table') return
  s.value[0].price = 9
  next.cards[0].x += 20
  const readings = preserveReadings(project, next, gameFields)
  const updated = parseProject(JSON.stringify({ ...next, readings }))
  const state = follow(updated, gameFields(updated))(rule)
  assert.deepEqual(updated.sections[1], rule)
  assert.deepEqual(state.changed, ['Crop catalog · Content changed'])
  assert.match((await designMarkdown(updated, true)).markdown, /Needs review/)
  assert.match(sourceContext(updated), /Content changed/)
  const edited = { ...updated, cards: [{ ...card, text: 'Grow squash' }] }
  assert.equal(follow(edited, gameFields(edited))(rule).changed.length, 2)
  const removed = { ...updated, cards: [] }
  assert.match(follow(removed, gameFields(removed))(rule).missing[0], /Greenhouse/)
  assert.equal(follow({ ...project, readings }, gameFields(project))(rule).changed.length, 0)
})
test('review excludes private conversations, generated code and locked sections from editable targets', () => {
  const p = { ...project, messages: [{ id: '1', role: 'user' as const, text: 'do not transmit this' }] }
  const request = prepareReview(p, 'theme')
  assert.equal(request.editable.length, 1)
  assert.deepEqual(readReviewInput(request), request)
  assert.doesNotMatch(JSON.stringify(request), /function frame|do not transmit this/)
  const change = { id: rule.id, title: rule.title, body: 'New text', reason: 'Test' }
  assert.throws(() => applyProposals(p, request, [change]), /locked/)
  assert.throws(
    () => applyProposals(p, request, [{ ...change, id: undefined, title: 'MARKET  days' }]),
    /already exists/,
  )
  const link = 'system/farm/crops'
  const add = {
    title: 'Seasonal supply',
    body: 'The crop affects the price.',
    reason: 'Reflect the catalog',
    links: [link],
  }
  const next = applyProposals(p, request, [add])
  assert.equal(next.at(-1)?.status, 'Proposed')
  assert.deepEqual(next.at(-1)?.factKeys, [link])
  assert.deepEqual(next[1], rule)
  assert.throws(() => applyProposals(p, request, [add, add]), /one suggestion/)
  assert.equal(proposalIssue({ ...add, links: ['bad'] }, p, request), 'An editor link is unavailable.')
  assert.equal(readReview({ proposals: [{ ...change, links: ['malformed', 43] }] }), undefined)
  assert.equal(readReview({ questions: [{ title: 'Invalid' }] }), undefined)
  assert.equal(readReviewInput({ ...request, brief: 'invalid' }), undefined)
  const edit = { ...change, id: project.sections[0].id, title: project.sections[0].title }
  const modified = structuredClone(project)
  modified.sections[0].body = 'A separate change'
  assert.throws(() => applyProposals(modified, request, [edit]), /changed/)
  assert.match(localQuestions(concept)[0].prompt, /Farm/)
  assert.match(localQuestions(project)[0].prompt, /Crop catalog/)
})
