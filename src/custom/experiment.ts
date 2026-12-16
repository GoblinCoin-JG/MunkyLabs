import type { CartridgeStatus } from '../engine/cartridge/guide.ts'
import { acceptsField, reviseSystem, type Field, type Row, type GameSystem } from '../engine/cartridge/systems.ts'
import { expected, type StoredCheck } from '../checks/model.ts'
import type { Run } from '../checks/run.ts'
import { displayValue } from './feel.ts'
import { withSystem, type Build } from '../workshop/systems.ts'
import { nearest } from '../workshop/balanceValues.ts'
import { isCanvasGame } from '../canvas/connection.ts'

export type Value = Row[string]
export type Variable = { id: string; group: string; field: Field; source: Build; system?: GameSystem }
export type Range = { start: string; end: string; count: number }
export const maxSamples = 8,
  maxTests = 3
export type Outcome = { pass: boolean; error?: string; state?: CartridgeStatus; actions: number }
export type Reading = { value: Value; results: Outcome[]; build?: Build }
export type Experiment = { variable: Variable; at: number; checks: StoredCheck[]; rows: Reading[]; current: Value }

export function variables(source: Build) {
  const items: Variable[] = source.controls.map(({ value, ...c }) => ({
    id: 'control/' + c.key,
    group: 'Game controls',
    field: { ...c, type: 'number' },
    source,
  }))
  for (const system of source.systems || []) {
    const item = (field: Field) =>
      items.push({ source, id: 'data/' + system.key + '/' + field.key, group: system.title, field, system })
    if (system.kind === 'grid') {
      if (system.tiles.length > 1)
        item({ type: 'choice', key: 'tile', label: 'Tile', options: system.tiles.map((t) => t.key) })
      continue
    }
    for (const f of system.fields) {
      if (f.type !== 'number' && f.type !== 'choice' && f.type !== 'toggle') continue
      if (f.type === 'choice' && f.options.length < 2) continue
      if ((system.kind === 'stage' || system.kind === 'scene') && f.key === 'shape') continue
      if (isCanvasGame(source) && system.key === 'storyScenes' && f.key === 'id') continue
      if (system.kind === 'behavior' && f.key === 'seconds' && f.type === 'number') {
        if (system.value.some((row) => row.after)) item({ ...f, min: 0.01 })
        continue
      }
      item(f)
    }
  }
  return items
}
export function positionCount({ system: s }: Variable) {
  if (!s || s.kind === 'fields') return 1
  return s.kind === 'grid' ? s.value[0].length * s.value.length : s.value.length
}
export function availablePosition(v: Variable, at: number) {
  const system = v.system
  return system?.kind !== 'behavior' || v.field.key !== 'seconds' || !!system.value[at]?.after
}
export function firstPosition(v: Variable) {
  if (v.system?.kind === 'behavior' && v.field.key === 'seconds')
    return Math.max(
      0,
      v.system.value.findIndex((row) => !!row.after),
    )
  return 0
}
export function positionName({ system: s }: Variable, at: number) {
  if (!s || s.kind === 'fields') return ''
  if (s.kind === 'grid')
    return 'Column ' + ((at % s.value[0].length) + 1) + ' · Row ' + (Math.floor(at / s.value[0].length) + 1)
  const row = s.value[at]
  const key = s.fields.find((f) => f.type === 'text' && f.key !== 'id' && row[f.key])
  const name = row.label || row.name || row.title || (key && row[key.key]) || row.id
  return (
    (s.kind === 'behavior'
      ? 'State '
      : s.kind === 'path'
        ? 'Point '
        : s.kind === 'stage' || s.kind === 'scene'
          ? 'Object '
          : 'Row ') +
    (at + 1) +
    (name ? ' · ' + String(name).slice(0, 64) : '')
  )
}
export function variableName(v: Variable, at: number) {
  return [v.group, positionName(v, at), v.field.label].filter(Boolean).join(' / ')
}
export function valueLabel({ system: s }: Variable, value: Value) {
  return s?.kind === 'grid' ? (s.tiles.find((t) => t.key === value)?.label ?? String(value)) : displayValue(value)
}
export function currentValue(v: Variable, at: number): Value {
  const { system: s, field: f, source } = v
  if (!Number.isInteger(at) || at < 0 || at >= positionCount(v)) throw Error('Choose an item from this game.')
  if (!s) return source.controls.find((c) => c.key === f.key)!.value
  if (s.kind === 'grid') return s.value[Math.floor(at / s.value[0].length)][at % s.value[0].length]
  const row = s.kind === 'fields' ? s.value : s.value[at]
  return row[f.key]
}
export function variant(v: Variable, at: number, value: Value): Build {
  const { field: f, system: s, source } = v
  if (!availablePosition(v, at)) throw Error('Choose a state that uses a timer.')
  if (value === currentValue(v, at)) return source
  if (!acceptsField(f, value)) throw Error('Choose a valid value for ' + f.label + '.')
  if (!s)
    return {
      ...source,
      controls: source.controls.map((c) => (c.key === f.key ? { ...c, value: Number(value) } : c)),
    }
  const field = (row: Row) => ({ ...row, [f.key]: value })
  let data: unknown
  if (s.kind === 'grid') {
    const x = at % s.value[0].length,
      y = Math.floor(at / s.value[0].length)
    data = s.value.map((r, i) => (i === y ? r.slice(0, x) + value + r.slice(x + 1) : r))
  } else if (s.kind === 'fields') data = field(s.value)
  else data = s.value.map((r, i) => (i === at ? field(r) : r))
  return withSystem(source, s, reviseSystem(s, data))
}

export function defaultRange(v: Variable, at: number): Range {
  const f = v.field
  if (f.type !== 'number') return { start: '', end: '', count: 5 }
  const current = Number(currentValue(v, at))
  const interval = Math.min(
    (f.max - f.min) / 2,
    Math.max(2 * f.step, Math.abs(current) * 0.5, (f.max - f.min) * 0.08),
  )
  const start = Math.max(f.min, Math.min(current - interval, f.max - 2 * interval))
  return { start: String(nearest(f, start)), end: String(nearest(f, start + 2 * interval)), count: 5 }
}
export function experimentValues(v: Variable, at: number, range: Range, picked: string[]) {
  const f = v.field
  if (!availablePosition(v, at)) throw Error('Choose a state that uses a timer.')
  const current = currentValue(v, at)
  let values: Value[]
  if (f.type === 'number') {
    const start = Number(range.start),
      end = Number(range.end),
      { count } = range
    if (
      !range.start.trim() ||
      !range.end.trim() ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < f.min ||
      end > f.max ||
      end <= start ||
      !Number.isInteger(count) ||
      count < 2 ||
      count > maxSamples
    )
      throw Error(
        'Use an increasing range from ' + f.min + ' to ' + f.max + ' with 2 to ' + maxSamples + ' samples.',
      )
    values = Array.from({ length: count }, (_, i) => nearest(f, start + ((end - start) * i) / (count - 1)))
    values.push(current)
    values.sort((a, b) => Number(a) - Number(b))
  } else if (f.type === 'toggle') values = [false, true]
  else if (f.type === 'choice') values = f.options.filter((n) => picked.includes(n) || n === current)
  else throw Error('Choose a number, switch or option to test.')
  const result = [...new Set(values)]
  if (result.length < 2 || result.length > maxSamples + 1)
    throw Error('Test between 1 and ' + maxSamples + ' alternatives to the saved value.')
  return result
}
export function initialOptions(v: Variable, at: number) {
  return v.field.type === 'choice'
    ? v.field.options.filter((o) => o !== currentValue(v, at)).slice(0, maxSamples)
    : []
}
export function outcome(run: Run): Outcome {
  const state = run.error ? undefined : run.frames.at(-1)?.state
  return {
    pass: !!state && run.pass,
    error: run.error || (!state ? 'The game returned no final state.' : undefined),
    state,
    actions: Math.max(0, run.frames.length - 1),
  }
}
export function measurements(rows: Reading[]) {
  return Array.from(
    new Set(rows.flatMap((row) => row.results.flatMap((r) => Object.keys(r.state?.measurements ?? {})))),
  )
}
export function reading(result: Outcome | undefined, key: string) {
  if (!result?.state) return
  if (key === 'score') return result.state.score
  if (key === 'steps') return result.actions
  if (key === 'won') return result.state.won ? 1 : 0
  if (key === 'goal') return result.state.goal
  if (key.startsWith('m/')) return result.state.measurements?.[key.slice(2)]
}

// Replay one initialized player at a time, starting with the saved value.
// Retain final states only. A broken alternative is visible in the results
// and never prevents the other valid settings from being measured.
export async function runExperiment(
  input: Pick<Experiment, 'variable' | 'at' | 'checks'> & { values: Value[] },
  signal: AbortSignal,
  play: (build: Build, check: StoredCheck, signal: AbortSignal) => Promise<Run>,
  report: (value: Experiment) => void,
) {
  const { variable, at, checks, values } = input
  const current = currentValue(variable, at)
  if (
    !checks.length ||
    checks.length > maxTests ||
    checks.some((c) => c.gameId !== variable.source.id) ||
    new Set(checks.map((c) => c.id)).size !== checks.length
  )
    throw Error('Select up to three checks for this game.')
  if (
    values.length < 2 ||
    values.length > maxSamples + 1 ||
    !values.includes(current) ||
    new Set(values).size !== values.length
  )
    throw Error('Include the saved value and up to eight alternatives.')
  let rows: Reading[] = values.map((value) => ({ value, results: [] }))
  function emit() {
    const result = { variable, at, checks, current, rows }
    report(result)
    return result
  }
  signal.throwIfAborted()
  emit()
  let final: Experiment | undefined
  for (const value of [current, ...values.filter((v) => v !== current)]) {
    signal.throwIfAborted()
    let build: Build | undefined
    let problem = ''
    try {
      build = variant(variable, at, value)
    } catch (e) {
      problem = (e as Error).message
    }
    const results: Outcome[] = []
    for (const check of checks) {
      signal.throwIfAborted()
      try {
        results.push(
          build ? outcome(await play(build, check, signal)) : { pass: false, error: problem, actions: 0 },
        )
      } catch (e) {
        signal.throwIfAborted()
        results.push({ pass: false, error: (e as Error).message, actions: 0 })
      }
      signal.throwIfAborted()
      rows = rows.map((r) => (r.value === value ? { value, results: [...results], build } : r))
      final = emit()
    }
  }
  return final!
}

function csvValue(value: unknown) {
  if (value == null) return ''
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  const raw = String(value).replace(/[\r\n\t]+/g, ' ')
  const text = /^[\s\u0000-\u001f]*[=+@\-]/.test(raw) ? "'" + raw : raw
  return '"' + text.replaceAll('"', '""') + '"'
}
export function experimentCSV({ variable: v, at, checks, rows, current }: Experiment) {
  const metrics = measurements(rows)
  const lines: unknown[][] = [
    [
      'Game',
      'Variable',
      'Value',
      'Saved',
      'Check',
      'Expected',
      'Result',
      'Score',
      'Goal',
      'Completed',
      'Actions',
      'Hint',
      'Problem',
      ...metrics.map((n) => 'Reading · ' + n),
    ],
  ]
  for (const row of rows) {
    for (const [i, result] of row.results.entries()) {
      const state = result.state
      lines.push([
        v.source.title,
        variableName(v, at),
        typeof row.value === 'number' ? row.value : valueLabel(v, row.value),
        row.value === current ? 'Yes' : 'No',
        checks[i].name,
        expected(checks[i].expect),
        result.error ? 'Error' : result.pass ? 'Passed' : 'Failed',
        state?.score,
        state?.goal,
        state ? (state.won ? 'Yes' : 'No') : '',
        state ? result.actions : '',
        state?.hint,
        result.error,
        ...metrics.map((name) => state?.measurements?.[name]),
      ])
    }
  }
  return '\ufeff' + lines.map((line) => line.map(csvValue).join(',')).join('\r\n') + '\r\n'
}
