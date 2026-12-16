import { useState } from 'react'
import { ArrowUpRight, ClipboardCheck } from 'lucide-react'
import type { Project } from '../types'
import type { Build } from '../workshop/systems'
import { inspectTask, taskTargets } from './production'
import { phases, type Phase } from './tasks'
import { LinkedChecks } from './LinkedChecks'
import { taskChecks } from './results'
import { ticketTask, taskChange, type TaskTicket, type Decision } from './taskTicket'
import './taskReview.css'

// A preview may survive a reload. A decision to mark a task done or record a
// specific replay may not. Tie both to the exact reviewed project and game.
export function useTaskReview(project: Project, ticket?: TaskTicket, game?: Build) {
  const [last, set] = useState<Decision>()
  const task = ticketTask(project, ticket)
  const current = last && last.owner === project && last.game === game && last.task === task ? last : undefined
  function change(patch: Partial<Pick<Decision, 'report' | 'record' | 'phase'>>) {
    if (!task || !game) return
    set({ owner: project, game, task, ...current, ...patch })
  }
  function apply(item: Build) {
    return taskChange(project, item, game === item ? ticket : undefined, current)
  }
  return {
    ticket,
    task,
    current,
    project,
    game,
    change,
    apply,
    reset: () => set(undefined),
    changed: !!task && !!last?.report && last.task.id === task.id && !current?.report && !!game,
  }
}
export function TaskReview({
  review,
  open,
}: {
  review: ReturnType<typeof useTaskReview>
  open: (id: string) => void
}) {
  const { project, ticket, task, current, game, change, changed } = review
  if (!ticket) return null
  if (!task)
    return (
      <aside className="task-review">
        <strong>Production link needs review</strong>
        <span role="alert">
          The task or its checks changed. Applying this draft will leave the plan and recorded results alone.
        </span>
        <button type="button" className="ml-link" onClick={() => open(ticket.id)}>
          Review plan <ArrowUpRight />
        </button>
      </aside>
    )
  const checks = taskChecks(project, task.id)
  const { waiting, links } = inspectTask(project.tasks || [], task, taskTargets(project))
  const missing = links.filter((l) => !l.target)
  const passed = current?.report?.rows.filter((r) => r.runs[1]?.pass && !r.runs[1].error).length
  return (
    <aside className="task-review" aria-label="Production task">
      <div className="tr-line">
        <b>
          <ClipboardCheck size={16} /> {task.phase} · {task.title}
        </b>
        <button type="button" className="ml-link" onClick={() => open(task.id)}>
          Open task <ArrowUpRight />
        </button>
      </div>
      <span>
        <strong>Done when</strong> · {task.goal}
      </span>
      {!!waiting.length && <small>Waiting for {waiting.map((t) => t.title).join(', ')}</small>}
      {!!missing.length && (
        <small role="alert">Unavailable links · {missing.map((l) => l.saved.label).join(', ')}</small>
      )}
      {game && (
        <>
          <div className="tr-line">
            <label>
              On apply
              <select
                aria-label="Task status on apply"
                value={current?.phase || ''}
                onChange={(e) => change({ phase: (e.target.value || undefined) as Phase | undefined })}
              >
                <option value="">Keep {task.phase}</option>
                {phases
                  .filter((p) => p !== task.phase)
                  .map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
              </select>
            </label>
            <LinkedChecks
              project={project}
              proposed={game}
              taskId={task.id}
              selectReport={(report) => change({ report, record: false })}
            />
          </div>
          {current?.report && (
            <div className="tr-line tr-evidence">
              <b data-pass={passed === checks.length}>
                {passed} / {checks.length} passed
              </b>
              <label>
                <input
                  type="checkbox"
                  checked={!!current.record}
                  onChange={(e) => change({ record: e.target.checked })}
                />{' '}
                Record results with game
              </label>
            </div>
          )}
          {changed && (
            <small role="alert">The draft or project changed. Review the status and run task checks again.</small>
          )}
          {current?.phase === 'Done' &&
            (!!waiting.length || !!missing.length || (!!checks.length && passed !== checks.length)) && (
              <small role="alert">
                Some prerequisites, links or checks still need review. Applying will mark the task done.
              </small>
            )}
        </>
      )}
    </aside>
  )
}
