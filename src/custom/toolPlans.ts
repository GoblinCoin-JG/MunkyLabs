import { systemVersion } from '../book/watch.ts'
import { logicVersion, type Build } from '../workshop/systems.ts'

// A plan is an unsubmitted choice of data, never a tool binding. Reconstruct it
// only against the current game. No record values, source or images are cached.
export type ToolPlan = {
  game: string
  version: string
  primary: string
  read: string[]
  edit: string[]
}
export const planKey = (project: string, tool: string) => 'ml-tool-plans-v1/' + JSON.stringify([project, tool])
function version(game: Build) {
  return systemVersion({
    logic: logicVersion(game),
    schemas: game.systems?.map(({ value: _, ...schema }) => schema) || [],
  })
}
export function makePlan(game: Build, primary: string, read: string[], edit: string[]): ToolPlan {
  return { game: game.id, version: version(game), primary, read, edit }
}
export function checkPlan(game: Build, text: string, fixed?: string) {
  if (!text || text.length > 2000) return
  try {
    const plan = JSON.parse(text) as ToolPlan
    if (!plan || game.id !== plan.game || plan.version !== version(game)) return
    const keys = new Set(game.systems?.map((s) => s.key))
    if (!keys.has(plan.primary) || (fixed && fixed !== plan.primary)) return
    keys.delete(plan.primary)
    const subset = (values: string[], allowed: Set<string>) =>
      Array.isArray(values) &&
      values.length <= 5 &&
      values.every((k) => allowed.has(k)) &&
      new Set(values).size === values.length
    if (!subset(plan.read, keys) || !subset(plan.edit, new Set(plan.read))) return
    return makePlan(game, plan.primary, plan.read, plan.edit)
  } catch {
    return
  }
}
