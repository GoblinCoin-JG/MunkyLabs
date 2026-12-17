import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createConcept, windward } from '../src/model.ts'
import {
  buildFor,
  featureFor,
  keepReview,
  status,
  taskBrief,
  verification,
  type Thread,
} from '../src/review/model.ts'
import { archiveProject, readBackup } from '../src/workspaces/archive.ts'
import { parseProject } from '../src/ai/backup.ts'
import { projectMerge } from '../src/workspaces/merge.ts'
import { findResults, projectIndex } from '../src/workspaces/search.ts'
import type { Project } from '../src/types.ts'

function report(p: Project, body: string): Thread {
  return { id: crypto.randomUUID(), feature: featureFor(p)!, body, at: 1000, build: buildFor(p), history: [] }
}

test('The first task seeds a concept without leaking sample flight settings or inventing a playable build', () => {
  const p = createConcept('Garden', 'Grow tomatoes.')
  assert.equal(featureFor(p), undefined)
  p.tasks = [
    {
      id: 'harvest',
      title: 'First harvest',
      details: '',
      goal: 'Pick a ripe tomato.',
      phase: 'Planned',
      after: [],
      links: [],
    },
  ]
  const f = featureFor(p)!
  assert.equal(f.intent, 'Pick a ripe tomato.')
  const t = report(p, 'Should we unlock seeds?')
  const brief = taskBrief({ ...p, feedback: [t] }, [t.id])
  assert.match(brief, /Pick a ripe tomato/)
  assert.match(brief, /No build/)
  assert.doesNotMatch(brief, /Boost|Flight|Windward/)
})

test('The selected requests keep original intent, later replies and verification across backup and restore', async () => {
  const game = windward()
  const t = report(game, 'Try a shorter boost.')
  const ignored = report(game, 'Other private note')
  const next = {
    ...game,
    reviewFeature: { ...t.feature, title: 'Glider speed' },
    feedback: [t, ignored],
    game: { ...game.game, boost: 1.6 },
  }
  const build = buildFor(next)
  assert.notEqual(build.key, t.build.key)
  assert.equal(buildFor({ ...game, feedback: [t] }).key, t.build.key)
  t.history.push({ kind: 'deliver', body: 'Test delivery', verify: 'Release the key.', at: 2000, build })
  assert.equal(status(t), 'Ready for review')
  assert.equal(taskBrief(next, [t.id]), '')
  assert.equal(verification(t), 'Release the key.')
  t.history.push({ kind: 'fail', body: 'Overshoot', at: 3000, build })
  assert.equal(status(t), 'Ready for review')
  t.history.push({ kind: 'reopen', body: 'Needs more control.', at: 4000, build })
  assert.equal(status(t), 'New')
  const brief = taskBrief(next, [t.id])
  assert.match(brief, /Needs more control/)
  assert.match(brief, /Flight boost/)
  assert.match(brief, /Boost 1\.6/)
  assert.doesNotMatch(brief, /Other private note/)
  assert.equal(taskBrief(next, [t.id, 'missing']), '')
  assert.equal(taskBrief(next, []), '')
  const archive = await archiveProject(next, [{ time: 500, label: 'Older game' }], async () => game)
  const restored = await readBackup(archive)
  assert.deepEqual(restored.project.feedback, next.feedback)
  assert.equal(keepReview(restored.versions[0].project, restored.project).reviewFeature?.title, 'Glider speed')
  assert.equal(keepReview(createConcept('Unrelated', ''), next).feedback, undefined)
  const hit = findResults(projectIndex(restored.project), 'more control').find((x) => x.group === 'Feedback')
  assert.equal(hit?.item, 'thread/' + t.id)
})

test('Independent requests merge while competing responses require a choice', () => {
  const game = windward()
  const a = report(game, 'First')
  const b = report(game, 'Second')
  const left = { ...game, feedback: [a] },
    right = { ...game, feedback: [b] }
  const merge = projectMerge(left, right, game)
  assert.equal(merge.assemble(merge.initial, 300).feedback?.length, 2)
  const reply = (body: string) => ({
    ...game,
    feedback: [{ ...a, history: [{ body, at: 1111, kind: 'reply' as const, build: a.build }] }],
  })
  const collision = projectMerge(reply('left'), reply('right'), left)
  assert.throws(() => collision.assemble(collision.initial, 300))
})

test('Malformed review backups are rejected and legacy projects stay unchanged', () => {
  const p = windward()
  assert.equal(parseProject(JSON.stringify(p)).feedback, undefined)
  const t = report(p, 'Boost change')
  for (const feedback of [
    [t, t],
    [{ ...t, body: ' ' }],
    [{ ...t, history: [{ kind: 'arbitrary', body: '', at: 1000, build: t.build }] }],
  ]) {
    assert.throws(() => parseProject(JSON.stringify({ ...p, feedback })), /feedback/)
  }
})
