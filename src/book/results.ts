import { actual, type StoredCheck } from '../checks/model.ts'
import type { SuiteResult } from '../checks/Suite.tsx'
import { currentGame } from '../model.ts'
import type { Project, Section } from '../types.ts'
import { systemVersion } from './watch.ts'

export type RecordedCheck = {
  id: string
  gameId: string
  game: string
  check: string
  time: number
  passed: boolean
  detail: string
}
export const checkLink = (c: StoredCheck) => 'check/' + c.gameId + '/' + c.id

export function linkedChecks(p: Project, selected?: Section) {
  const game = currentGame(p)
  if (!game) return []
  const sections = selected ? [selected] : p.sections
  return (p.playtests || []).flatMap((check) => {
    if (check.gameId !== game.id) return []
    const key = checkLink(check)
    const decisions = sections.filter((s) => s.factKeys?.includes(key))
    const tasks = selected ? [] : (p.tasks || []).filter((t) => t.links.some((l) => l.key === key))
    return decisions.length || tasks.length ? [{ check, decisions, tasks, key }] : []
  })
}
export function taskChecks(p: Project, id: string) {
  return linkedChecks(p).filter(({ tasks }) => tasks.some((t) => t.id === id))
}
export function evidenceFor(p: Project, check: StoredCheck) {
  const game = currentGame(p)
  const record = p.checkResults?.find((r) => r.id === check.id && r.gameId === check.gameId)
  if (!record || !game || game.id !== check.gameId) return { status: 'No recorded run', outdated: false }
  const status =
    record.check !== systemVersion(check)
      ? 'Check changed'
      : record.game !== systemVersion(game)
        ? 'Game changed'
        : undefined
  return { status: status || (record.passed ? 'Passed' : 'Failed'), outdated: !!status, record }
}
export function recordedText(p: Project, check: StoredCheck) {
  const { status, outdated, record } = evidenceFor(p, check)
  if (!record) return status
  const when = new Date(record.time)
  const date = Number.isFinite(when.valueOf())
    ? when.toISOString().slice(0, 16).replace('T', ' ') + ' UTC'
    : 'Unknown date'
  return (
    (outdated ? status + ' · Run again · Earlier result · ' : '') +
    (record.passed ? 'Passed' : 'Failed') +
    ' · ' +
    date +
    ' · ' +
    record.detail
  )
}

// Only record completed runs that match the game being saved. Keep
// one summary per check. Mark past runs stale when inputs or source change.
export function recordSuite(
  owner: Project,
  current: Project,
  suite: SuiteResult,
  now = Date.now(),
): Partial<Project> {
  const game = currentGame(current)
  if (
    owner !== current ||
    !game ||
    !suite.rows.length ||
    suite.error ||
    suite.count !== suite.rows.length ||
    suite.titles.length !== 1
  )
    throw Error('Run all linked checks on the current saved game first.')
  return recordCompleted(current, suite, linkedChecks(current), 0, now)
}
export function recordCompleted(
  current: Project,
  suite: SuiteResult,
  linked: ReturnType<typeof linkedChecks>,
  index: 0 | 1,
  now = Date.now(),
) {
  const game = currentGame(current)
  if (
    !game ||
    !suite.rows.length ||
    suite.error ||
    suite.count !== suite.rows.length ||
    suite.titles.length !== index + 1
  )
    throw Error('Run all the checks in this set first.')
  const checks = current.playtests ?? []
  if (suite.rows.length !== linked.length || linked.some(({ check }, index) => check !== suite.rows[index].check))
    throw Error('The linked checks changed. Replay the current set.')
  const items = (current.checkResults ?? []).filter(
    (r) =>
      checks.some((t) => t.id === r.id && t.gameId === r.gameId) &&
      !suite.rows.some((row) => row.check.id === r.id && row.check.gameId === r.gameId),
  )
  for (const { check, runs } of suite.rows) {
    if (
      check.gameId !== game.id ||
      !checks.includes(check) ||
      runs.length !== index + 1 ||
      runs.some((run) => !run.complete && !run.error)
    )
      throw Error('The playtest changed or did not finish. Run it again.')
    const run = runs[index],
      last = run.frames.at(-1)
    const detail = run.error || (last ? actual(last.state, check.expect) : 'No final state')
    items.push({
      id: check.id,
      gameId: game.id,
      check: systemVersion(check),
      game: systemVersion(game),
      time: now,
      passed: run.pass && !run.error,
      detail: detail.slice(0, 400),
    })
  }
  return { checkResults: items }
}
