import type { Row, GameSystem } from './systems.ts'

export const missionLimit = 16
export const missionKey = 'storyMission'
export type Rule = { requires: number[]; match: 'All' | 'Any' }
export type Flow = { rules: Rule[]; ends: number[]; levels: number[][] }
export type Progress = { ready: number[]; done: number[]; ends: number[]; finished: boolean }

// Mission step numbers are one-based throughout, matching the storyboard.
// The authoring model retains beat IDs and rebuilds the numbers on each sync.
export function hasPaths(system?: GameSystem) {
  return (
    system?.kind === 'table' &&
    system.key === missionKey &&
    ['beat', 'objective', 'trigger', 'requires', 'match'].every((k) => system.fields.some((f) => f.key === k))
  )
}
export function buildFlow(rules: Rule[]): Flow | undefined {
  if (!rules.length || rules.length > missionLimit) return
  const steps = rules.map((_, i) => i + 1)
  const linked = new Set<number>()
  for (const rule of rules) {
    if (
      !['All', 'Any'].includes(rule.match) ||
      new Set(rule.requires).size !== rule.requires.length ||
      (!rule.requires.length && rule.match === 'Any')
    )
      return
    for (const id of rule.requires) {
      if (!steps.includes(id)) return
      linked.add(id)
    }
  }
  // Even a reachable "Any" cycle makes the designer's dependencies ambiguous.
  const pending = new Set(steps)
  const levels: number[][] = []
  while (pending.size) {
    const level = [...pending].filter((id) => rules[id - 1].requires.every((n) => !pending.has(n)))
    if (!level.length) return
    levels.push(level)
    for (const id of level) pending.delete(id)
  }
  return { rules, levels, ends: steps.filter((id) => !linked.has(id)) }
}
export function flowFromRows(rows: Row[]) {
  const rules: Rule[] = []
  const beats = new Set<string>()
  if (rows.length > missionLimit) return
  for (const r of rows) {
    if (
      typeof r.beat !== 'string' ||
      !r.beat.trim() ||
      beats.has(r.beat) ||
      typeof r.requires !== 'string' ||
      (r.requires !== '' && !/^[1-9]\d?(,[1-9]\d?)*$/.test(r.requires)) ||
      (r.match !== 'All' && r.match !== 'Any')
    )
      return
    beats.add(r.beat)
    rules.push({ requires: r.requires ? r.requires.split(',').map(Number) : [], match: r.match })
  }
  return buildFlow(rules)
}

export function missionProgress(flow: Flow, done: number[] = []): Progress {
  const finished = flow.ends.every((id) => done.includes(id))
  const ready: number[] = []
  if (!finished)
    flow.rules.forEach((rule, i) => {
      if (done.includes(i + 1)) return
      const met = (id: number) => done.includes(id)
      if (rule.match === 'Any' ? rule.requires.some(met) : rule.requires.every(met)) ready.push(i + 1)
    })
  return { ready, done, ends: flow.ends, finished }
}

export function advanceMission(flow: Flow, state: Progress, id: unknown): Progress {
  if (typeof id !== 'number' || !state.ready.includes(id)) return state
  return missionProgress(flow, [...state.done, id])
}
