import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUpRight,
  ArrowDown,
  ArrowUp,
  CalendarCheck,
  Check,
  CircleAlert,
  ChevronRight,
  ClipboardList,
  Link2,
  MessageCircle,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { PanelProps, Project, Message } from '../types'
import { Modal, Icon } from '../ui'
import { LinkedChecks } from './LinkedChecks'
import {
  inspectTask,
  blankTask,
  taskTargets,
  planRows,
  removeTask,
  selectTasks,
  suggestion,
  taskBrief,
  writeTask,
  linkTo,
  type Target,
} from './production'
import { linkLimit, phases, taskKey, taskLimit, type Phase, type Task, type PlanAction } from './tasks'
import './production.css'

type Props = PanelProps & {
  inspectCheck: (id: string) => void
  connected: boolean
  connect: () => void
  openTool: (id: string) => void
  prepare: (prompt: string, task: Task) => void
  pending: boolean
}
type DialogProps = {
  project: Project
  close: () => void
  save: (tasks: Task[], reason: string, id: string, proposal?: Message, kept?: number[]) => void
}
function TaskEditor({
  project,
  close,
  save,
  initial,
  targets,
}: DialogProps & { initial: Task; targets: Map<string, Target> }) {
  const [draft, edit] = useState(initial)
  const [query, search] = useState('')
  const [kind, filter] = useState('')
  const [issue, warn] = useState('')
  const [owner] = useState(project)
  const tasks = project.tasks || []
  const existing = tasks.some((t) => t.id === initial.id)
  const stale = project !== owner
  function update(patch: Partial<Task>) {
    edit({ ...draft, ...patch })
    warn('')
  }
  function cancel() {
    if (JSON.stringify(initial) === JSON.stringify(draft) || window.confirm('Discard your changes to this task?'))
      close()
  }
  function keep() {
    if (stale) return
    try {
      const next = writeTask(tasks, draft)
      save(next, (existing ? 'Edited' : 'Added') + ' production task · ' + draft.title.trim(), draft.id)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  const others = tasks.filter((t) => t.id !== initial.id)
  const values = [...targets.values()]
  const term = query.trim().toLowerCase()
  const options = values.filter(
    (t) =>
      (!kind || kind === t.kind) &&
      (!term || (t.label + ' ' + t.detail).toLowerCase().includes(term)) &&
      !draft.links.some((l) => l.key === t.key),
  )
  return (
    <Modal wide title={existing ? 'Edit task' : 'New production task'} close={cancel}>
      <div className="ml-stack pd-editor">
        <label>
          Task name
          <input
            autoFocus
            value={draft.title}
            maxLength={100}
            onChange={(e) => update({ title: e.target.value })}
            placeholder="Give the player a reason to visit the market"
          />
        </label>
        <label>
          What to do
          <textarea
            rows={3}
            value={draft.details}
            maxLength={1200}
            onChange={(e) => update({ details: e.target.value })}
            placeholder="Describe the change, question or experiment."
          />
        </label>
        <label>
          Done when
          <textarea
            rows={2}
            value={draft.goal}
            maxLength={480}
            onChange={(e) => update({ goal: e.target.value })}
            placeholder="The player can sell a bundle and see the new balance."
          />
        </label>
        {!!others.length && (
          <details className="pd-after">
            <summary>Prerequisite tasks ({draft.after.length})</summary>
            <div>
              {others.map((t) => {
                const on = draft.after.includes(t.id)
                return (
                  <label key={t.id}>
                    <input
                      type="checkbox"
                      disabled={!on && draft.after.length >= linkLimit}
                      checked={on}
                      onChange={() =>
                        update({ after: on ? draft.after.filter((id) => id !== t.id) : [...draft.after, t.id] })
                      }
                    />
                    <span>
                      {t.title}
                      <small>{t.phase}</small>
                    </span>
                  </label>
                )
              })}
            </div>
          </details>
        )}
        {(values.length > 0 || draft.links.length > 0) && (
          <div className="pd-linkbox">
            <strong>
              Linked work ({draft.links.length}/{linkLimit})
            </strong>
            {!!draft.links.length && (
              <div className="pd-tags">
                {draft.links.map((link) => {
                  const target = targets.get(link.key)
                  return (
                    <button
                      type="button"
                      aria-label={'Unlink ' + (target?.label || link.label)}
                      key={link.key}
                      onClick={() => update({ links: draft.links.filter((l) => l.key !== link.key) })}
                    >
                      <span>
                        {target?.kind || 'Missing'} · {target?.label || link.label}
                      </span>{' '}
                      <X size={13} />
                    </button>
                  )
                })}
              </div>
            )}
            {!!values.length && (
              <>
                <div className="pd-search">
                  <select aria-label="Kind of link" value={kind} onChange={(e) => filter(e.target.value)}>
                    <option value="">All kinds</option>
                    {Array.from(new Set(values.map((t) => t.kind))).map((k) => (
                      <option key={k}>{k}</option>
                    ))}
                  </select>
                  <input
                    type="search"
                    aria-label="Find work to link"
                    placeholder="Find a decision, editor or check"
                    value={query}
                    onChange={(e) => search(e.target.value)}
                  />
                </div>
                <div className="pd-targets">
                  {options.slice(0, 48).map((t) => (
                    <button
                      type="button"
                      aria-label={'Link ' + t.kind + ' · ' + t.label}
                      key={t.key}
                      disabled={draft.links.length >= linkLimit}
                      onClick={() => update({ links: [...draft.links, linkTo(t)] })}
                    >
                      <Plus size={15} />
                      <span>
                        {t.kind} · <b>{t.label}</b>
                        <small>{t.detail.slice(0, 125)}</small>
                      </span>
                    </button>
                  ))}
                  {!options.length && (
                    <small>No more matches. Try another search or create a new item in the project.</small>
                  )}
                  {options.length > 48 && (
                    <small>Showing 48 of {options.length}. Narrow your search for more items.</small>
                  )}
                </div>
              </>
            )}
          </div>
        )}
        {(stale || issue) && (
          <p className="danger" role="alert">
            {stale ? 'The project changed. Reopen the task to use the latest version.' : issue}
          </p>
        )}
        <div className="ml-actions">
          <button type="button" className="ml-btn" onClick={cancel}>
            Cancel
          </button>
          <button
            type="button"
            className="ml-btn primary"
            disabled={stale || !draft.title.trim() || !draft.goal.trim()}
            onClick={keep}
          >
            {existing ? 'Save task' : 'Add task'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function Proposal({
  project,
  save,
  close,
  message,
  action,
}: DialogProps & { message: Message; action: PlanAction }) {
  const [owner] = useState(project)
  const [rows] = useState(() => planRows(project, action.steps, message.planGame))
  const [chosen, select] = useState(() => rows.map((t) => t.id))
  const selected = rows.filter((t) => chosen.includes(t.id))
  const [error, warn] = useState('')
  const stale = owner !== project || !project.messages.includes(message) || message.applied || message.dismissed
  const conflict = selected.find((t) => project.tasks?.some((other) => taskKey(other.title) === taskKey(t.title)))
  const room = taskLimit - (project.tasks?.length || 0)
  function keep() {
    if (!selected.length || stale) return
    try {
      let tasks = project.tasks || []
      for (const t of selected) tasks = writeTask(tasks, t)
      save(
        tasks,
        'Added ' + selected.length + ' proposed production ' + (selected.length === 1 ? 'task' : 'tasks'),
        selected[0].id,
        message,
        selected.map((t) => rows.indexOf(t) + 1),
      )
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <Modal wide title="Review production tasks" close={close}>
      <div className="ml-stack pd-editor">
        <p>
          Select the tasks to keep. Including a task includes its prerequisites. This adds plans only. You choose
          when to start each task.
        </p>
        <div className="pd-proposals">
          {rows.map((t, i) => (
            <label key={t.id}>
              <input
                type="checkbox"
                checked={chosen.includes(t.id)}
                onChange={(e) => {
                  select(selectTasks(rows, chosen, t.id, e.currentTarget.checked))
                  warn('')
                }}
              />
              <span>
                <b>
                  {i + 1}. {t.title}
                </b>
                <span>{t.details}</span>
                <span>
                  <strong>Done when</strong> · {t.goal}
                </span>
                {!!t.after.length && (
                  <small>
                    After ·{' '}
                    {rows
                      .filter((r) => t.after.includes(r.id))
                      .map((r) => r.title)
                      .join(', ')}
                  </small>
                )}
                {action.steps[i].editor && (
                  <small>
                    {t.links.length
                      ? 'Editor · ' + t.links[0].label
                      : 'The proposed editor is unavailable. You can add a link later.'}
                  </small>
                )}
              </span>
            </label>
          ))}
        </div>
        {(stale || conflict || selected.length > room || error) && (
          <p className="danger" role="alert">
            {stale
              ? 'The project changed. Open this proposal again.'
              : conflict
                ? '“' + conflict.title + '” already exists. Deselect this task or rename the existing one.'
                : selected.length > room
                  ? 'This project has room for ' + room + ' more tasks.'
                  : error}
          </p>
        )}
        <div className="ml-actions">
          <button type="button" className="ml-btn" onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className="ml-btn primary"
            disabled={!!stale || !!conflict || selected.length > room || !selected.length}
            onClick={keep}
          >
            Add {selected.length} {selected.length === 1 ? 'task' : 'tasks'} to plan
          </button>
        </div>
      </div>
    </Modal>
  )
}
export function Production({
  project: p,
  update,
  navigate,
  ask,
  jump,
  inspectCheck,
  openTool,
  prepare,
  pending,
  connected,
  connect,
}: Props) {
  const targets = useMemo(() => taskTargets(p), [p])
  const items = p.tasks || []
  const [editing, edit] = useState<Task>()
  const [proposal, review] = useState<{ message: Message; action: PlanAction }>()
  const [selected, select] = useState('')
  const [filter, show] = useState('All')
  const [query, search] = useState('')
  const [issue, report] = useState('')
  const sample = useMemo(() => suggestion(p, targets), [p, targets])
  const complete = items.filter((t) => t.phase === 'Done').length
  const states = items.map((t) => ({ t, ...inspectTask(items, t, targets) }))
  const next = ['In progress', 'In review', 'Planned']
    .map((phase) => states.find((s) => s.t.phase === phase && !s.waiting.length)?.t)
    .find((t) => !!t)
  const text = query.trim().toLowerCase()
  const visible = states.filter(
    ({ t, waiting, attention }) =>
      (filter === 'All' ||
        filter === t.phase ||
        (filter === 'Waiting' && !!waiting.length) ||
        (filter === 'Needs attention' && !!attention.length)) &&
      (!text ||
        [t.title, t.details, t.goal, ...t.links.map((l) => targets.get(l.key)?.label || l.label)]
          .join(' ')
          .toLowerCase()
          .includes(text)),
  )
  function reveal(id: string) {
    show('All')
    search('')
    select(id)
    requestAnimationFrame(() => {
      const node = document.getElementById('pd-task-' + id)
      node?.focus({ preventScroll: true })
      node?.scrollIntoView({ block: 'nearest' })
    })
  }
  useEffect(() => {
    if (!jump?.id.startsWith('production/')) return
    const id = jump.id.slice('production/'.length)
    report('')
    if (id.startsWith('new/')) {
      const link = targets.get(id.slice(4))
      if (link) edit(blankTask(link))
      else report('The selected item is no longer available.')
    } else if (id.startsWith('review/')) {
      const message = p.messages.find((m) => m.id === id.slice(7))
      const action = message?.actions?.[0]
      if (message && !message.applied && !message.dismissed && action?.type === 'planWork')
        review({ message, action })
      else report('This proposal has already been reviewed or removed.')
    } else if (id) reveal(id)
  }, [jump])
  function close() {
    edit(undefined)
    review(undefined)
  }
  function save(tasks: Task[], reason: string, id: string, message?: Message, kept?: number[]) {
    update(
      {
        tasks,
        ...(message
          ? { messages: p.messages.map((m) => (m === message ? { ...m, applied: true, kept } : m)) }
          : {}),
      },
      reason,
      message ? 'Before adding production tasks' : undefined,
    )
    report('')
    close()
    reveal(id)
  }
  function change(t: Task, phase: Phase) {
    const { waiting, attention } = inspectTask(items, t, targets)
    if (
      phase === 'Done' &&
      (waiting.length || attention.length) &&
      !window.confirm(
        'Some prerequisites, links or checks need attention. Mark this task done and keep the warnings visible?',
      )
    )
      return
    update(
      { tasks: items.map((v) => (v === t ? { ...v, phase } : v)) },
      t.title + ' · ' + phase,
      phase === 'Done' ? 'Before completing task' : undefined,
    )
  }
  function move(t: Task, offset: number) {
    const list = items.slice()
    const i = list.indexOf(t)
    if (i < 0 || i + offset < 0 || i + offset >= items.length) return
    list.splice(i, 1)
    list.splice(i + offset, 0, t)
    update({ tasks: list }, 'Reordered production tasks')
  }
  function remove(t: Task) {
    const count = items.filter((v) => v.after.includes(t.id)).length
    if (
      !window.confirm(
        'Remove “' +
          t.title +
          '” from the plan? ' +
          (count
            ? 'This also removes it as a prerequisite from ' +
              count +
              ' other ' +
              (count === 1 ? 'task.' : 'tasks.')
            : 'Linked items stay in the project.'),
      )
    )
      return
    update({ tasks: removeTask(items, t.id) }, 'Removed task · ' + t.title, 'Before removing production task')
    select('')
  }
  function visit(link: Target) {
    switch (link.kind) {
      case 'Playtest':
        return inspectCheck(link.id)
      case 'Decision':
        return navigate('doc', undefined, link.id)
      case 'Canvas':
        return navigate('canvas', undefined, link.id)
      case 'Editor':
        return navigate('tools', 'system/' + link.id)
      case 'Storyboard':
        return navigate('storyboard', undefined, link.id)
      case 'Tool':
        return openTool(link.id)
    }
  }
  const portal = document.querySelector('.studio') || document.body
  const atLimit = items.length >= taskLimit
  return (
    <div className="pd-plan">
      <header className="pd-head">
        <div>
          <div className="gd-kicker">{p.name}</div>
          <h2>Production plan</h2>
        </div>
        <div className="pd-actions">
          <button
            className="gd-outline"
            onClick={() =>
              connected
                ? ask(
                    'Propose a production plan for ' +
                      p.name +
                      '. Give me a short sequence of tasks for ' +
                      (p.concept ? 'the first playable prototype' : 'the next playable improvement') +
                      '. Include prerequisites, useful game editors and a concrete way to check each result. Avoid repeating existing tasks.',
                  )
                : connect()
            }
          >
            <Sparkles />
            Plan with Codex
          </button>
          <button className="gd-fill" disabled={atLimit} onClick={() => edit(blankTask())}>
            <Plus />
            New task
          </button>
        </div>
      </header>
      {issue && (
        <p className="danger" role="alert">
          {issue}
        </p>
      )}
      {!items.length ? (
        <section className="pd-empty">
          <ClipboardList />
          <h3>What should you be able to play next?</h3>
          <p>Give each task an outcome. Link the ideas, game tools and checks you’ll use to get there.</p>
          <div className="pd-starter">
            <small>Suggested first task</small>
            <b>{sample.title}</b>
            <p>{sample.goal}</p>
            <button className="gd-outline" onClick={() => edit(sample)}>
              Use suggestion
              <ArrowUpRight />
            </button>
          </div>
        </section>
      ) : (
        <>
          <div className="pd-progress">
            <div>
              <strong>
                {complete} of {items.length} done
              </strong>
              <progress max={items.length} value={complete} aria-label="Production progress" />
            </div>
            {next ? (
              <button onClick={() => reveal(next.id)}>
                Next · {next.title} <ChevronRight />
              </button>
            ) : (
              <span>All tasks marked done</span>
            )}
          </div>
          <div className="pd-tools">
            <label>
              <Search />
              <input
                type="search"
                aria-label="Search production tasks"
                placeholder="Search tasks and links"
                value={query}
                onChange={(e) => search(e.target.value)}
              />
            </label>
            <select value={filter} aria-label="Filter tasks" onChange={(e) => show(e.target.value)}>
              {['All', ...phases, 'Waiting', 'Needs attention'].map((s) => (
                <option key={s} value={s}>
                  {s === 'All' ? 'All tasks' : s}
                </option>
              ))}
            </select>
            <LinkedChecks project={p} update={update} inspect={inspectCheck} />
          </div>
          {atLimit && <small>The plan holds {taskLimit} tasks. Remove an earlier task to add another.</small>}
          {!visible.length && (
            <p>
              No matching tasks.{' '}
              <button
                onClick={() => {
                  show('All')
                  search('')
                }}
              >
                Clear filters
              </button>
            </p>
          )}
          <div className="pd-tasks">
            {visible.map(({ t, waiting, before, links, attention }) => {
              const expanded = selected === t.id
              const index = items.indexOf(t)
              const inProgress = t.phase === 'In progress'
              const done = t.phase === 'Done'
              return (
                <article
                  className={'pd-task' + (expanded ? ' expanded' : '')}
                  key={t.id}
                  tabIndex={-1}
                  id={'pd-task-' + t.id}
                >
                  <div className="pd-row">
                    <button
                      aria-expanded={expanded}
                      aria-label={'Task · ' + t.title}
                      onClick={() => select(expanded ? '' : t.id)}
                    >
                      <ChevronRight />
                      <span>{done ? <Check /> : String(index + 1).padStart(2, '0')}</span>
                      <b>{t.title}</b>
                    </button>
                    <select
                      aria-label={'Status · ' + t.title}
                      className={done ? 'done' : inProgress ? 'active' : ''}
                      value={t.phase}
                      onChange={(e) => change(t, e.target.value as Phase)}
                    >
                      {phases.map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </div>
                  <div className="pd-body">
                    <p>
                      <b>Done when</b> · {t.goal}
                    </p>
                    {(!!waiting.length || !!attention.length || links.length > 0) && (
                      <div className="pd-flags">
                        {waiting.length > 0 && (
                          <span>
                            <CalendarCheck />
                            Waiting for {waiting.length} {waiting.length === 1 ? 'task' : 'tasks'}
                          </span>
                        )}
                        {attention.length > 0 && (
                          <span>
                            <CircleAlert />
                            {attention
                              .map(({ target, saved }) =>
                                target
                                  ? target.label + ' · ' + target.detail.split(' · ')[0]
                                  : saved.label + ' · Missing',
                              )
                              .join(' / ')}
                          </span>
                        )}
                        {links.length > 0 && !attention.length && (
                          <small>
                            <Link2 />
                            {links.length} {links.length === 1 ? 'link' : 'links'}
                            {links.some((l) => l.target?.kind === 'Playtest') ? ' · Linked checks passed' : ''}
                          </small>
                        )}
                      </div>
                    )}
                    {expanded && (
                      <div className="pd-open">
                        {t.details && <p>{t.details}</p>}
                        {!!before.length && (
                          <div className="pd-deps">
                            After{' '}
                            {before.map((dep) => (
                              <button key={dep.id} onClick={() => reveal(dep.id)}>
                                {dep.title} · {dep.phase} <ArrowUpRight />
                              </button>
                            ))}
                          </div>
                        )}
                        {!!links.length && (
                          <div className="pd-links">
                            {links.map(({ saved, target }) =>
                              target ? (
                                <button
                                  key={saved.key}
                                  onClick={() => visit(target)}
                                  aria-label={'Open ' + target.kind + ' · ' + target.label}
                                >
                                  <span>
                                    <b>
                                      {target.kind} · {target.label}
                                    </b>
                                    <small>{target.detail}</small>
                                  </span>
                                  <ArrowUpRight />
                                </button>
                              ) : (
                                <button key={saved.key} onClick={() => edit(t)}>
                                  Reconnect {saved.label}
                                  <Link2 />
                                </button>
                              ),
                            )}
                          </div>
                        )}
                        <div className="pd-actions">
                          <button
                            className="gd-outline"
                            aria-label={'Edit task · ' + t.title}
                            onClick={() => edit(t)}
                          >
                            <PenLine />
                            Edit task
                          </button>
                          <button
                            className="gd-outline"
                            onClick={() =>
                              ask(
                                'Help me decide how to approach this task. Suggest one concrete next step.\n' +
                                  taskBrief(p, t, targets),
                              )
                            }
                          >
                            <MessageCircle />
                            Discuss
                          </button>
                          <button
                            className="gd-fill"
                            disabled={pending}
                            onClick={() =>
                              prepare(
                                (p.concept
                                  ? 'Build a first playable prototype.\n'
                                  : 'Prepare a game change for this task.\n') + taskBrief(p, t, targets),
                                t,
                              )
                            }
                          >
                            Prepare game brief <ArrowUpRight />
                          </button>
                          <button
                            aria-label={'Move earlier · ' + t.title}
                            disabled={!index || !!text || filter !== 'All'}
                            onClick={() => move(t, -1)}
                          >
                            <ArrowUp />
                          </button>
                          <button
                            aria-label={'Move later · ' + t.title}
                            disabled={index === items.length - 1 || !!text || filter !== 'All'}
                            onClick={() => move(t, 1)}
                          >
                            <ArrowDown />
                          </button>
                          <button
                            className="danger"
                            aria-label={'Remove task · ' + t.title}
                            onClick={() => remove(t)}
                          >
                            <Trash2 />
                          </button>
                        </div>
                        <small>
                          {pending
                            ? 'Review the open game preview before preparing another brief.'
                            : 'Discuss and Prepare game brief include linked text. Review before sending.'}
                        </small>
                      </div>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        </>
      )}
      {editing &&
        createPortal(
          <TaskEditor project={p} initial={editing} targets={targets} close={close} save={save} />,
          portal,
        )}
      {proposal && createPortal(<Proposal project={p} {...proposal} close={close} save={save} />, portal)}
    </div>
  )
}
