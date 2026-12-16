import { acceptsField, reviseSystem, systemLimit, type GameSystem, type Row } from '../engine/cartridge/systems.ts'
import { missionKey } from '../director/mission.ts'
import { withProposal, displayValue, type Build } from '../workshop/systems.ts'
import { systemVersion } from '../book/watch.ts'

type Atomic = Row[string]
type Edit = { system?: string; row?: number; field?: string; column?: number; before: Atomic; value: Atomic }
export type DataAction = { type: 'editData'; system: string; changes: Edit[] }
export type ToolAction = { type: 'designTool'; system?: string; inputs?: string[] }
export type Target = { gameId: string; version: string; summary?: string }
const allowedKey = (s: unknown): s is string =>
  typeof s === 'string' &&
  /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(s) &&
  s !== 'prototype' &&
  !Object.hasOwn(Object.prototype, s)
const atom = (v: unknown): v is Atomic =>
  (typeof v === 'string' && v.length <= 180 && !v.includes('\0')) ||
  (typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1_000_000) ||
  typeof v === 'boolean'
const index = (v: unknown, limit: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v > 0 && v <= limit
export function dataAction(raw: Record<string, unknown>): DataAction | ToolAction | undefined {
  if (raw.type === 'designTool') {
    if (Object.keys(raw).length === 1) return { type: 'designTool' }
    if (!allowedKey(raw.system) || Object.keys(raw).some((k) => !['type', 'system', 'inputs'].includes(k))) return
    if (raw.inputs === undefined) return { type: 'designTool', system: raw.system }
    if (
      !Array.isArray(raw.inputs) ||
      !raw.inputs.length ||
      raw.inputs.length > 5 ||
      !raw.inputs.every(allowedKey) ||
      new Set([raw.system, ...raw.inputs]).size !== raw.inputs.length + 1
    )
      return
    return { type: 'designTool', system: raw.system, inputs: raw.inputs }
  }
  if (
    raw.type !== 'editData' ||
    !allowedKey(raw.system) ||
    Object.keys(raw).length !== 3 ||
    !Array.isArray(raw.changes) ||
    !raw.changes.length ||
    raw.changes.length > 24
  )
    return
  const changes: Edit[] = []
  const used = new Set<string>()
  for (const entry of raw.changes) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return
    const { before, value, row, field, column } = entry
    const system = entry.system === undefined ? raw.system : entry.system
    if (!allowedKey(system)) return
    const target = system === raw.system ? {} : { system }
    if (!atom(before) || !atom(value) || typeof value !== typeof before || value === before) return
    if (Object.keys(entry).some((k) => !['system', 'before', 'value', 'row', 'field', 'column'].includes(k)))
      return
    const address = JSON.stringify([system, row, field, column])
    if (used.has(address)) return
    used.add(address)
    if (column !== undefined) {
      if (
        !index(column, 48) ||
        !index(row, 48) ||
        field !== undefined ||
        typeof value !== 'string' ||
        value.length !== 1 ||
        typeof before !== 'string' ||
        before.length !== 1
      )
        return
      changes.push({ ...target, before, value, row, column })
    } else {
      if (!allowedKey(field) || (row !== undefined && !index(row, 64))) return
      changes.push({ ...target, field, before, value, ...(row !== undefined ? { row } : {}) })
    }
  }
  if (
    !changes.some((c) => c.system === undefined) ||
    new Set(changes.map((c) => c.system || raw.system)).size > systemLimit
  )
    return
  return { type: 'editData', system: raw.system, changes }
}
const obsolete = 'This game data changed. Ask for a new proposal using the current values.'
const invalidEdit = 'These changes do not match the editable fields. Ask for a smaller change or open the editor.'

function related(game: Build, action: DataAction) {
  const keys = [
    ...new Set(action.changes.map((c) => c.system).filter((k): k is string => !!k && k !== action.system)),
  ]
  const extra = keys.map((k) => game.systems?.find((s) => s.key === k))
  if (extra.every((s) => s !== undefined)) return extra
}
export function targetFor(game: Build | undefined, action: DataAction | ToolAction): Target | undefined {
  const system = game?.systems?.find((s) => s.key === action.system)
  if (!game || !system) return
  const lines = [system.title]
  let version = systemVersion(system)
  if (action.type === 'designTool' && action.inputs) {
    const extra = action.inputs.map((k) => game.systems?.find((s) => s.key === k))
    if (!extra.every((s) => s !== undefined)) return
    lines.push('Reads ' + extra.map((s) => s.title).join(', '))
    version = systemVersion([system, ...extra])
  }
  if (action.type === 'editData') {
    const extra = related(game, action)
    if (!extra) return
    if (extra.length) version = systemVersion([system, ...extra])
    lines.length = 0
    const groups = [system, ...extra]
    for (const system of groups) {
      const changes = action.changes.filter((c) => (c.system ?? action.system) === system.key)
      lines.push(system.title)
      for (const c of changes.slice(0, extra.length ? 1 : 3)) {
        const name = system.kind === 'grid' ? undefined : system.fields.find((f) => f.key === c.field)?.label
        const row =
          system.kind === 'grid' || system.kind === 'fields' || !c.row ? undefined : system.value[c.row - 1]
        const item = row?.label || row?.title || row?.name || row?.id || (c.row ? 'Row ' + c.row : '')
        const value = (v: Atomic) =>
          system.kind === 'grid'
            ? system.tiles.find((t) => t.key === v)?.label || displayValue(v)
            : displayValue(v)
        lines.push(
          [item, name || c.field || 'Column ' + c.column, value(c.before) + ' → ' + value(c.value)]
            .filter(Boolean)
            .join(' · '),
        )
      }
      const more = changes.length - (extra.length ? 1 : 3)
      if (more > 0) lines.push('And ' + more + ' more')
    }
  }
  return { gameId: game.id, version, summary: lines.join('\n').slice(0, 2200) }
}
export function matchingSystem(game: Build | undefined, action: DataAction | ToolAction, target?: Target) {
  const system = game?.systems?.find((s) => s.key === action.system)
  if (!target || !system || game?.id !== target.gameId || targetFor(game, action)?.version !== target.version)
    throw Error(obsolete)
  return system
}
export function reviewData(game: Build | undefined, action: DataAction, target?: Target) {
  if (!game) throw Error(obsolete)
  const system = matchingSystem(game, action, target)
  const inputs = related(game, action)
  if (!inputs) throw Error(obsolete)
  const editor = {
    gameId: game.id,
    system,
    ...(inputs.length ? { inputs, editableInputs: inputs.map((s) => s.key) } : {}),
  }
  const proposed = reviseValues(system, action)
  const extras = inputs.map((s) => reviseValues(s, action))
  withProposal(game, editor, proposed, extras)
  return { editor, proposed, ...(extras.length ? { extras } : {}) }
}
function reviseValues(system: GameSystem, action: DataAction) {
  const changes = action.changes.filter((c) => (c.system ?? action.system) === system.key)
  if (!changes.length) throw Error(invalidEdit)
  let proposed: GameSystem
  if (system.kind === 'grid') {
    const cells = [...system.value]
    for (const change of changes) {
      const { row, column, before, value } = change
      if (
        row === undefined ||
        column === undefined ||
        typeof value !== 'string' ||
        !system.tiles.some((t) => t.key === value)
      )
        throw Error(invalidEdit)
      const line = cells[row - 1]
      if (line?.[column - 1] !== before) throw Error(obsolete)
      cells[row - 1] = line.slice(0, column - 1) + value + line.slice(column)
    }
    proposed = reviseSystem(system, cells)
  } else {
    const rows = system.kind === 'fields' ? [{ ...system.value }] : system.value.map((r) => ({ ...r }))
    for (const change of changes) {
      const { row, field, before, value } = change
      const input = system.fields.find((f) => field === f.key)
      if (
        !field ||
        !input ||
        !acceptsField(input, value) ||
        (system.kind === 'fields') !== (row === undefined) ||
        ((system.kind === 'scene' || system.kind === 'stage' || system.kind === 'behavior') && field === 'id') ||
        (system.key === missionKey && ['beat', 'requires', 'match'].includes(field))
      )
        throw Error(invalidEdit)
      const current = rows[(row ?? 1) - 1]
      if (!current || current[field] !== before) throw Error(obsolete)
      current[field] = value
    }
    proposed = reviseSystem(system, system.kind === 'fields' ? rows[0] : rows)
  }
  return proposed
}

// Include whole rows with explicit 1-based addresses. Favor a named subject
// over blindly clipping a long table. Never include scripts or encoded media.
export function editableValues(systems: GameSystem[], query: string, budget: number) {
  const terms = [...new Set(query.toLowerCase().match(/[\p{L}\d]+/gu))].filter((t) => t.length > 1).slice(0, 40)
  const score = (value: unknown) => {
    const words = JSON.stringify(value).toLowerCase()
    return terms.reduce((n, t) => n + (words.includes(t) ? Math.min(t.length, 10) : 0), 0)
  }
  const entries = systems
    .map((s) => {
      const { key, kind } = s
      const rows = kind === 'fields' ? [{ values: s.value }] : s.value.map((values, i) => ({ row: i + 1, values }))
      const schema =
        kind === 'grid'
          ? { key, kind, tiles: s.tiles }
          : {
              key,
              kind,
              fields: s.fields.map((f) =>
                f.type === 'number'
                  ? [f.key, f.type, f.min, f.max, f.step]
                  : f.type === 'choice'
                    ? [f.key, f.type, f.options]
                    : [f.key, f.type],
              ),
            }
      const ranked = rows
        .map((row) => {
          const values = row.values
          const names =
            typeof values === 'string' ? [] : [values.id, values.key, values.title, values.name, values.label]
          const named = names.some(
            (n) => typeof n === 'string' && n.trim() && query.toLowerCase().includes(n.trim().toLowerCase()),
          )
          return { row, weight: score(values) + 4 * score(names) + (named ? 80 : 0) }
        })
        .sort((a, b) => b.weight - a.weight)
      return { schema, ranked, weight: score([s.key, s.title]) + (ranked[0]?.weight || 0) }
    })
    .sort((a, b) => b.weight - a.weight)
  // Allocate the best matching row in each data set first. One long table
  // should not hide a second requested rule, waypoint or object.
  const result: { rows: { row?: number; values: Row | string }[] }[] = []
  const pending = entries.map(({ schema, ranked }) => ({
    record: { ...schema, rows: [] as { row?: number; values: Row | string }[] },
    ranked,
  }))
  budget -= 2
  for (let i = 0; i < Math.max(0, ...pending.map((e) => e.ranked.length)); i++) {
    for (const { record, ranked } of pending) {
      const row = ranked[i]?.row
      if (!row) continue
      const charge =
        JSON.stringify(row).length +
        (record.rows.length ? 1 : JSON.stringify(record).length + (result.length ? 1 : 0))
      if (charge > budget) continue
      if (!record.rows.length) result.push(record)
      record.rows.push(row)
      budget -= charge
    }
  }
  for (const record of result) record.rows.sort((a, b) => (a.row || 0) - (b.row || 0))
  return result.length ? result : undefined
}
