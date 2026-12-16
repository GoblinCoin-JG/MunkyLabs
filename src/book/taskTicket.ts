import type { Project } from '../types.ts'
import type { SuiteResult } from '../checks/Suite.tsx'
import { gamePatch, currentGame } from '../model.ts'
import { systemVersion } from './watch.ts'
import { taskChecks, recordCompleted } from './results.ts'
import { type Task, type Phase, phases } from './tasks.ts'
import { writeTask } from './production.ts'

type Build = NonNullable<ReturnType<typeof currentGame>>
export type TaskTicket = { id: string; version: string }
export function readTicket(value: unknown): TaskTicket | undefined {
  if (!value || typeof value !== 'object') return
  const { id, version } = value as TaskTicket
  if (
    typeof id !== 'string' ||
    !/^[\w:-]{1,160}$/.test(id) ||
    typeof version !== 'string' ||
    !/^\d{1,9}\.\w{1,10}\.\w{1,10}$/.test(version)
  )
    return
  return { id, version }
}

// Only the originating task and the exact checks it refers to travel with a
// local preview. A new brief is required after rewriting the goal or the tests.
export function taskTicket(project: Project, task: Task): TaskTicket {
  const checks = taskChecks(project, task.id).map((r) => r.check)
  return { id: task.id, version: systemVersion({ task, checks }) }
}
export function ticketTask(project: Project, ticket?: TaskTicket) {
  const task = ticket && project.tasks?.find((t) => t.id === ticket.id)
  if (task && taskTicket(project, task).version === ticket.version) return task
}
export type Decision = {
  owner: Project
  game: Build
  task: Task
  phase?: Phase
  report?: SuiteResult
  record?: boolean
}
export function taskChange(project: Project, item: Build, ticket?: TaskTicket, decision?: Decision) {
  const task = ticketTask(project, ticket)
  const patch: Partial<Project> = {}
  if (!task) return { patch }
  if (decision && decision.owner === project && decision.game === item && decision.task === task) {
    const { phase, report, record } = decision
    if (phase && phases.includes(phase) && phase !== task.phase)
      patch.tasks = writeTask(project.tasks || [], { ...task, phase })
    if (record && report) {
      const expected = taskChecks(project, task.id)
      const next = { ...project, ...gamePatch(project, item) }
      const proposed = currentGame(next)
      if (!proposed || item.id !== proposed.id || report.titles.length !== 2 || report.titles[1] !== 'Proposed')
        throw Error('Compare the task checks on this draft again.')
      Object.assign(patch, recordCompleted(next, report, expected, 1))
    }
  }
  return { patch, task }
}
