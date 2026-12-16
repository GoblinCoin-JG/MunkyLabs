export const phases = ['Planned', 'In progress', 'In review', 'Done'] as const
export type Phase = (typeof phases)[number]
export const taskLimit = 80
export const linkLimit = 8
export type TaskLink = { key: string; label: string }
export type Task = {
  id: string
  title: string
  details: string
  goal: string
  phase: Phase
  after: string[]
  links: TaskLink[]
}
export type WorkStep = { title: string; details: string; goal: string; after?: number[]; editor?: string }
export type PlanAction = { type: 'planWork'; steps: WorkStep[] }

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): v is string =>
  typeof v === 'string' && v.length <= max && !v.includes('\0')
const named = (v: unknown, max: number): v is string => text(v, max) && !!v.trim()
const unique = (items: unknown[]) => new Set(items).size === items.length
const id = (v: unknown): v is string => typeof v === 'string' && /^[\w:-]{1,160}$/.test(v)
const linkPattern =
  /^(?:(?:section|card|beat|tool)\/[\w:-]{1,160}|check\/[\w:-]{1,160}\/[\w:-]{1,160}|system\/[\w:-]{1,160}\/[a-zA-Z]\w{0,31})$/
export function taskKey(title: string) {
  return title.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
}

// Model steps can only depend on earlier steps from the same proposal.
// IDs, status and references are assigned locally on review.
export function planAction(raw: unknown): PlanAction | undefined {
  if (
    !object(raw) ||
    raw.type !== 'planWork' ||
    Object.keys(raw).some((k) => !['type', 'steps'].includes(k)) ||
    !Array.isArray(raw.steps) ||
    !raw.steps.length ||
    raw.steps.length > 6
  )
    return
  const steps: WorkStep[] = []
  for (const s of raw.steps) {
    if (
      !object(s) ||
      Object.keys(s).some((k) => !['title', 'details', 'goal', 'after', 'editor'].includes(k)) ||
      !named(s.title, 100) ||
      !named(s.details, 1200) ||
      !named(s.goal, 480) ||
      (s.after !== undefined &&
        (!Array.isArray(s.after) ||
          s.after.length > 5 ||
          !unique(s.after) ||
          !s.after.every((i) => Number.isInteger(i) && i >= 1 && i <= steps.length))) ||
      (s.editor !== undefined &&
        (typeof s.editor !== 'string' ||
          !/^[A-Za-z]\w{0,31}$/.test(s.editor) ||
          Object.hasOwn(Object.prototype, s.editor) ||
          s.editor === 'prototype'))
    )
      return
    const step: WorkStep = { title: s.title.trim(), details: s.details.trim(), goal: s.goal.trim() }
    if (s.after?.length) step.after = s.after.slice()
    if (s.editor) step.editor = s.editor
    steps.push(step)
  }
  if (!unique(steps.map((s) => taskKey(s.title)))) return
  return { type: 'planWork', steps }
}

export function validOrder(tasks: Pick<Task, 'id' | 'after'>[]) {
  const all = new Map(tasks.map((t) => [t.id, t]))
  const complete = new Set<string>()
  const visiting = new Set<string>()
  function visit(key: string): boolean {
    if (complete.has(key)) return true
    const t = all.get(key)
    if (!t || visiting.has(key)) return false
    visiting.add(key)
    if (!t.after.every(visit)) return false
    visiting.delete(key)
    complete.add(key)
    return true
  }
  return all.size === tasks.length && tasks.every((t) => visit(t.id))
}
export function readTasks(raw: unknown): Task[] | undefined {
  if (!Array.isArray(raw) || raw.length > taskLimit) return
  const tasks: Task[] = []
  for (const t of raw) {
    if (
      !object(t) ||
      !id(t.id) ||
      !named(t.title, 100) ||
      !text(t.details, 1200) ||
      !named(t.goal, 480) ||
      !phases.some((p) => p === t.phase) ||
      !Array.isArray(t.after) ||
      t.after.length > linkLimit ||
      !t.after.every(id) ||
      !unique(t.after) ||
      !Array.isArray(t.links) ||
      t.links.length > linkLimit
    )
      return
    const links: TaskLink[] = []
    for (const ref of t.links) {
      if (
        !object(ref) ||
        !named(ref.label, 130) ||
        !named(ref.key, 330) ||
        !linkPattern.test(ref.key) ||
        links.some((l) => l.key === ref.key)
      )
        return
      links.push({ key: ref.key, label: ref.label })
    }
    tasks.push({
      id: t.id,
      title: t.title,
      details: t.details,
      goal: t.goal,
      phase: t.phase as Phase,
      after: t.after.slice(),
      links,
    })
  }
  return validOrder(tasks) && unique(tasks.map((t) => taskKey(t.title))) ? tasks : undefined
}
