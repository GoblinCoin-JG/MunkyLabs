import type { Project } from '../types.ts'
import type { StoredCheck } from '../checks/model.ts'
import { systemVersion } from '../book/watch.ts'
import { currentGame, uid } from '../model.ts'
import {
  positionCount,
  variableName,
  variables,
  currentValue,
  experimentValues,
  maxTests,
  maxSamples,
  type Variable,
  type Range,
} from './experiment.ts'

export const maxExperiments = 48
export type SavedExperiment = {
  id: string
  gameId: string
  title: string
  description: string
  parameter: string
  schema: string
  at: number
  subject: string
  order: string
  fixed?: boolean
  start: number
  end: number
  samples: number
  picked: string[]
  checks: { id: string; version: string }[]
}
export type Recipe = {
  selection: { variable: Variable; at: number; range: Range; picked: string[] }
  checks: StoredCheck[]
}

function schema(v: Variable) {
  const s = v.system
  return systemVersion({
    field: v.field,
    kind: s?.kind,
    grid: s?.kind === 'grid' ? [s.tiles, s.value.length, s.value[0].length] : undefined,
  })
}
function identity(v: Variable, at: number) {
  const s = v.system
  if (!s || s.kind === 'fields' || s.kind === 'grid') return { subject: systemVersion({ at }), order: '' }
  const row = s.value[at]
  const key = ['id', 'key', 'name', 'title', 'label'].find(
    (k) => k !== v.field.key && typeof row[k] === 'string' && String(row[k]).trim(),
  )
  const subject = key
    ? { key, value: row[key] }
    : Object.fromEntries(Object.entries(row).filter(([k]) => k !== v.field.key))
  return { subject: systemVersion(subject), order: systemVersion(s.value) }
}
// The position alone identifies a cell. A named row can move, but only
// when it identified one item both at save time and at reopen time.
function positions(v: Variable, selected: { at: number; subject: string }) {
  const count = positionCount(v)
  if (!v.system || v.system.kind === 'fields' || v.system.kind === 'grid') {
    return selected.at >= 0 && selected.at < count && identity(v, selected.at).subject === selected.subject
      ? [selected.at]
      : []
  }
  const matches: number[] = []
  for (let i = 0; i < count; i++) if (identity(v, i).subject === selected.subject) matches.push(i)
  return matches
}
function resolveItem(v: Variable, saved: SavedExperiment) {
  const matches = positions(v, saved)
  if (!saved.fixed && matches.length === 1) return matches[0]
  if (matches.includes(saved.at) && identity(v, saved.at).order === saved.order) return saved.at
  throw Error('The saved item was renamed, removed or is ambiguous. Select it again before using this setup.')
}
export function storeExperiment(project: Project, input: Recipe, name: string, replace?: string) {
  const all = project.experiments || []
  const game = currentGame(project)
  const {
    selection: { variable: v, at, range, picked },
    checks,
  } = input
  const title = name.trim()
  if (!title || title.length > 64 || /[\x00-\x1f]/.test(title))
    throw Error('Name the experiment in 1–64 characters.')
  if (
    !game ||
    game !== v.source ||
    !checks.length ||
    checks.length > maxTests ||
    checks.some((c) => c.gameId !== game.id || !project.playtests?.includes(c)) ||
    new Set(checks).size !== checks.length
  )
    throw Error('The game or checks changed. Open the experiment again.')
  if (replace && !all.some((e) => e.gameId === game.id && e.id === replace))
    throw Error('The saved experiment has changed.')
  if (all.some((e) => e.id !== replace && e.gameId === game.id && e.title.toLowerCase() === title.toLowerCase()))
    throw Error('An experiment already uses this name.')
  if (!replace && all.length >= maxExperiments) throw Error('Remove an experiment before saving another.')
  const values = experimentValues(v, at, range, picked)
  const numeric = v.field.type === 'number'
  const link = identity(v, at)
  const fixed = positions(v, { at, ...link }).length !== 1
  const preset: SavedExperiment = {
    id: replace || uid(),
    title,
    gameId: game.id,
    description: variableName(v, at),
    parameter: v.id,
    schema: schema(v),
    at,
    ...link,
    ...(fixed ? { fixed: true } : {}),
    start: numeric ? Number(range.start) : 0,
    end: numeric ? Number(range.end) : 0,
    samples: numeric ? range.count : 2,
    picked: v.field.type === 'choice' ? values.map(String) : [],
    checks: checks.map((c) => ({ id: c.id, version: systemVersion(c) })),
  }
  return { preset, experiments: replace ? all.map((e) => (e.id === replace ? preset : e)) : [...all, preset] }
}
export function resolveExperiment(project: Project, saved: SavedExperiment) {
  const game = currentGame(project)
  if (!game || game.id !== saved.gameId) throw Error('This experiment belongs to a different game.')
  const variable = variables(game).find((v) => v.id === saved.parameter)
  if (!variable || schema(variable) !== saved.schema)
    throw Error('The setting or its range changed. Choose the current setting to reconnect.')
  const at = resolveItem(variable, saved)
  const notes: string[] = []
  if (saved.fixed) notes.push('Several items share this identity. Reconnect after changing the rows.')
  if (at !== saved.at) notes.push('The item moved to ' + variableName(variable, at) + '.')
  const checks = saved.checks.map((link) => {
    const check = project.playtests?.find((c) => c.gameId === game.id && c.id === link.id)
    if (!check) throw Error('A check was removed. Select a replacement before using this setup.')
    if (systemVersion(check) !== link.version)
      notes.push('“' + check.name + '” changed. Review its current goal and inputs.')
    return check
  })
  const value = currentValue(variable, at)
  const picked = saved.picked.filter((x) => x !== value)
  if (picked.length > maxSamples)
    throw Error('The saved game uses a new option. Select up to eight alternatives again.')
  const range = { start: String(saved.start), end: String(saved.end), count: saved.samples }
  experimentValues(variable, at, range, picked)
  return { selection: { variable, at, range, picked }, checks, notes }
}
export function removeExperiment(project: Project, id: string): Partial<Project> {
  const active = project.experiments?.find((e) => e.id === id)
  if (!active || active.gameId !== project.activeGameId) throw Error('Open the game that owns this experiment.')
  const layout = project.toolLayout
  const keep = (key: string) => key !== 'experiment/' + id
  return {
    experiments: project.experiments?.filter((e) => e !== active),
    ...(layout ? { toolLayout: { hidden: layout.hidden.filter(keep), pinned: layout.pinned.filter(keep) } } : {}),
  }
}
