import type { Project } from '../types.ts'
import { currentGame, uid } from '../model.ts'
import { expected } from '../checks/model.ts'
import { checkLink, evidenceFor } from './results.ts'
import { systemSummary } from '../engine/cartridge/systems.ts'
import { readTasks, taskKey, validOrder, taskLimit, type Task, type TaskLink, type WorkStep } from './tasks.ts'

export type Destination = 'Decision' | 'Canvas' | 'Storyboard' | 'Editor' | 'Playtest' | 'Tool'
export type Target = TaskLink & { kind: Destination; id: string; detail: string; issue?: boolean }
type Catalog = Map<string, Target>
function label(text: string, fallback: string) {
  return text.trim().slice(0, 130) || fallback
}
export function taskTargets(p: Project): Catalog {
  const game = currentGame(p)
  const targets: Catalog = new Map()
  function add(kind: Destination, key: string, id: string, name: string, detail: string, issue = false) {
    targets.set(key, { kind, key, id, label: label(name, kind), detail: detail.trim().slice(0, 320), issue })
  }
  for (const section of p.sections)
    add(
      'Decision',
      'section/' + section.id,
      section.id,
      section.title,
      (section.locked ? 'Locked · ' : '') + section.status + ' · ' + section.body,
    )
  if (game) {
    for (const s of game.systems || [])
      add('Editor', 'system/' + game.id + '/' + s.key, s.key, s.title, systemSummary(s))
    for (const c of p.playtests || []) {
      if (c.gameId !== game.id) continue
      const r = evidenceFor(p, c)
      add('Playtest', checkLink(c), c.id, c.name, r.status + ' · ' + expected(c.expect), r.status !== 'Passed')
    }
  }
  for (const tool of p.cartridges || [])
    if (tool.kind === 'tool') add('Tool', 'tool/' + tool.id, tool.id, tool.title, tool.description)
  for (const card of p.cards) add('Canvas', 'card/' + card.id, card.id, card.title, card.text || card.kind)
  for (const beat of p.beats)
    add(
      'Storyboard',
      'beat/' + beat.id,
      beat.id,
      beat.title,
      beat.notes || beat.objective?.goal || 'Storyboard beat',
    )
  return targets
}
export const linkTo = ({ key, label }: TaskLink): TaskLink => ({ key, label })
export function inspectTask(tasks: Task[], task: Task, targets: Catalog) {
  const before = tasks.filter((t) => task.after.includes(t.id))
  const waiting = before.filter((t) => t.phase !== 'Done')
  const links = task.links.map((saved) => ({ saved, target: targets.get(saved.key) }))
  const attention = links.filter(({ target }) => !target || target.issue)
  return { before, waiting, links, attention }
}
export function writeTask(tasks: Task[], next: Task) {
  const existing = tasks.some((t) => t.id === next.id)
  if (!existing && tasks.length >= taskLimit)
    throw Error('Finish and remove an earlier task before adding another.')
  const item = { ...next, title: next.title.trim(), details: next.details.trim(), goal: next.goal.trim() }
  if (!item.title || !item.goal) throw Error('Give this task a name and a way to tell when it is done.')
  if (tasks.some((t) => t.id !== item.id && taskKey(t.title) === taskKey(item.title)))
    throw Error('Another task already uses that name.')
  const updated = existing ? tasks.map((t) => (t.id === item.id ? item : t)) : [...tasks, item]
  if (!validOrder(updated))
    throw Error('This would make a loop. A task cannot depend on itself, even through another task.')
  if (!readTasks(updated)) throw Error('Check the lengths, links and prerequisites for this task.')
  return updated
}
export function removeTask(tasks: Task[], id: string) {
  return tasks
    .filter((t) => t.id !== id)
    .map((t) => (t.after.includes(id) ? { ...t, after: t.after.filter((item) => item !== id) } : t))
}
export function taskBrief(p: Project, task: Task, targets = taskTargets(p)) {
  const { before, links } = inspectTask(p.tasks || [], task, targets)
  const text = links.map(({ saved, target }) =>
    target ? target.kind + ' · ' + target.label + ' · ' + target.detail : 'Link unavailable · ' + saved.label,
  )
  return [
    'Production task for ' + p.name + ' · ' + task.title,
    task.details,
    'Done when · ' + task.goal,
    before.length ? 'Prerequisites · ' + before.map((t) => t.title + ' (' + t.phase + ')').join(', ') : '',
    ...text,
    'Follow the locked design decisions. Preserve unrelated work.',
  ]
    .filter(Boolean)
    .join('\n')
    .slice(0, 5700)
}
export function planRows(p: Project, steps: WorkStep[], gameId?: string) {
  const game = currentGame(p)
  const rows: Task[] = []
  for (const step of steps) {
    const system =
      step.editor && game && game.id === gameId ? game.systems?.find((s) => s.key === step.editor) : undefined
    const links = system && game ? [{ key: 'system/' + game.id + '/' + system.key, label: system.title }] : []
    rows.push({
      id: uid(),
      phase: 'Planned',
      title: step.title,
      details: step.details,
      goal: step.goal,
      links,
      after: (step.after || []).map((n) => rows[n - 1].id),
    })
  }
  return rows
}
// Selecting a dependent also selects prerequisites. Excluding a
// prerequisite removes all its dependents from this proposed batch.
export function selectTasks(rows: Task[], current: string[], id: string, on: boolean) {
  const chosen = new Set(current)
  function toggle(id: string) {
    if (on) {
      if (chosen.has(id)) return
      chosen.add(id)
      rows.find((t) => t.id === id)?.after.forEach(toggle)
    } else {
      if (!chosen.delete(id)) return
      rows.filter((t) => t.after.includes(id)).forEach((t) => toggle(t.id))
    }
  }
  toggle(id)
  return rows.filter((t) => chosen.has(t.id)).map((t) => t.id)
}

export function blankTask(target?: Target): Task {
  return {
    id: uid(),
    title: target?.label.slice(0, 100) || '',
    details: '',
    goal: '',
    phase: 'Planned',
    after: [],
    links: target ? [linkTo(target)] : [],
  }
}

export function suggestion(p: Project, catalog: Catalog) {
  const game = currentGame(p)
  const checks = [...catalog.values()].filter((t) => t.kind === 'Playtest')
  const first = checks.find((t) => t.issue)
  const decision = [...catalog.values()].find((t) => t.kind === 'Decision')
  const editor = [...catalog.values()].find((t) => t.kind === 'Editor')
  if (p.concept)
    return {
      ...blankTask(decision),
      title: 'Try the first playable moment',
      details:
        'Build a short scene for ' +
        p.name +
        ' with one action, clear feedback and a visible goal. ' +
        p.description.slice(0, 700),
      goal: 'I can start the scene, use the control and see how to reach the goal.',
    }
  if (first)
    return {
      ...blankTask(first),
      title: ('Verify ' + first.label).slice(0, 100),
      details:
        'Replay the linked check and compare the result with the intended behavior. Review any proposed change before applying.',
      goal: 'The check passes on the saved game and the result is recorded.',
    }
  if (game && !checks.length)
    return {
      ...blankTask(editor),
      title: 'Check the opening controls',
      details: 'Play ' + game.title + ' from the start. Record a short sequence showing what a new player can do.',
      goal: 'A saved playtest check confirms the expected result on replay.',
    }
  return {
    ...blankTask(editor || decision),
    title: 'Play from a fresh start',
    details:
      'Preview the exported player for ' +
      p.name +
      ' at phone and desktop sizes. Review controls, instructions and score.',
    goal: 'I can start and play without opening the studio. The controls and goal are easy to find.',
  }
}
