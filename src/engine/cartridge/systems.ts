// Structured game data travels with the game's source. Visual tools read only
// the selected systems and can propose changes to authorized targets.
import { readMotion, type Motion } from './motion.ts'
import { behaviorFields, stateLimit, validStateId, type BehaviorState } from './behavior.ts'
import { validClipName } from './sheets.ts'
import { hasPaths, flowFromRows } from './missionFlow.ts'

type Label = { key: string; label: string }
export type Field = Label &
  (
    | { type: 'number'; min: number; max: number; step: number }
    | { type: 'choice'; options: string[] }
    | { type: 'text' | 'color' | 'toggle' }
  )
export type Tile = Label & { color: string }
export type Cell = string | number | boolean
export type Row = Record<string, Cell | Motion>
export type StageItem = Row & {
  id: string
  label: string
  role: string
  shape: string
  clip: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
  color: string
  opacity: number
}
type Header = { key: string; title: string; description?: string }
export type GameSystem = Header &
  (
    | { kind: 'fields'; fields: Field[]; value: Row }
    | { kind: 'table' | 'path'; fields: Field[]; value: Row[] }
    | { kind: 'behavior'; signals: string[]; fields: Field[]; value: BehaviorState[] }
    | { kind: 'stage'; fields: Field[]; roles: string[]; value: StageItem[] }
    | { kind: 'scene'; fields: Field[]; roles: string[]; value: Row[] }
    | { kind: 'grid'; tiles: Tile[]; value: string[] }
  )
export type EditorLink = {
  gameId: string
  system: GameSystem
  inputs?: GameSystem[]
  editableInputs?: string[]
  logicVersion?: string
}
export type GameData = Record<string, GameSystem['value']>
export const systemLimit = 6
export const rowLimit = 64
const maxLength = 32_000
const array = (s: unknown, max: number): s is unknown[] => Array.isArray(s) && s.length > 0 && s.length <= max
const record = (s: unknown): s is Record<string, unknown> => !!s && typeof s === 'object' && !Array.isArray(s)
const text = (s: unknown, n: number): s is string =>
  typeof s === 'string' && !!s.trim() && !s.includes('\0') && s.length <= n
const key = (s: unknown): s is string =>
  text(s, 32) && /^[a-zA-Z][a-zA-Z0-9_]*$/.test(s) && s !== 'prototype' && !Object.hasOwn(Object.prototype, s)
const color = (s: unknown): s is string => typeof s === 'string' && /^#[a-f\d]{6}$/i.test(s)
const number = (s: unknown): s is number => typeof s === 'number' && Number.isFinite(s) && Math.abs(s) <= 1_000_000
const unique = (items: unknown[]) => new Set(items).size === items.length

function field(raw: unknown): Field | undefined {
  if (!record(raw) || !key(raw.key) || !text(raw.label, 60)) return
  const { label, type } = raw
  const id = raw.key
  if (type === 'number') {
    const { min, max, step } = raw
    if (!number(min) || !number(max) || !number(step) || max <= min || step < 0.000001 || step > max - min + 1e-9)
      return
    return { key: id, label, type, min, max, step }
  }
  if (type === 'choice') {
    if (!array(raw.options, 24) || !unique(raw.options) || !raw.options.every((v) => text(v, 60))) return
    return { key: id, label, type, options: raw.options }
  }
  if (type === 'toggle' || type === 'text' || type === 'color') return { key: id, label, type }
}

export function acceptsField(field: Field, v: unknown): boolean {
  switch (field.type) {
    case 'toggle':
      return typeof v === 'boolean'
    case 'color':
      return color(v)
    case 'text':
      return typeof v === 'string' && v.length <= 180 && !v.includes('\0')
    case 'choice':
      return typeof v === 'string' && field.options.includes(v)
    case 'number': {
      if (!number(v) || v < field.min || v > field.max) return false
      const steps = (v - field.min) / field.step
      // Preserve the step grid across wide ranges where subtracting the
      // minimum can lose more than a millionth of one step to floating point.
      const roundoff =
        (4 * Number.EPSILON * Math.max(Math.abs(v), Math.abs(field.min), Math.abs(v - field.min))) / field.step
      return v === field.max || Math.abs(steps - Math.round(steps)) <= Math.max(1e-6, roundoff)
    }
  }
}

function row(raw: unknown, fields: Field[]): Row | undefined {
  if (!record(raw) || Object.keys(raw).length !== fields.length) return
  const result: Row = {}
  for (const f of fields) {
    const v = raw[f.key]
    if (!Object.hasOwn(raw, f.key) || !acceptsField(f, v)) return
    result[f.key] = v as Row[string]
  }
  return result
}

export const flatShapes = ['rect', 'oval', 'diamond', ...Array.from({ length: 8 }, (_, i) => 'art' + (i + 1))]
function stageSystem(raw: Record<string, unknown>, header: Header): GameSystem | undefined {
  const roles = raw.roles ?? ['Prop']
  if (
    !array(roles, 16) ||
    !unique(roles) ||
    !roles.every((s): s is string => text(s, 40)) ||
    !array(raw.value, rowLimit)
  )
    return
  const unit = (key: string, label: string, min: number, max: number): Field => ({
    key,
    label,
    type: 'number',
    min,
    max,
    step: 1,
  })
  const fields: Field[] = [
    { key: 'id', label: 'ID', type: 'text' },
    { key: 'label', label: 'Object name', type: 'text' },
    { key: 'role', label: 'Role', type: 'choice', options: roles },
    { key: 'shape', label: 'Appearance', type: 'choice', options: flatShapes },
    unit('x', 'Center X', 0, 960),
    unit('y', 'Center Y', 0, 540),
    unit('width', 'Width', 2, 960),
    unit('height', 'Height', 2, 540),
    unit('rotation', 'Rotation (°)', -360, 360),
    unit('opacity', 'Opacity (%)', 1, 100),
    { key: 'clip', label: 'Animation', type: 'text' },
    { key: 'color', label: 'Color', type: 'color' },
  ]
  const rows: StageItem[] = []
  for (const item of raw.value) {
    if (
      !record(item) ||
      typeof item.id !== 'string' ||
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(item.id) ||
      rows.some((r) => r.id === item.id)
    )
      return
    const { motion, ...base } = item
    const parsed = row(
      {
        label: item.id,
        role: roles[0],
        shape: 'rect',
        clip: '',
        width: 64,
        height: 64,
        rotation: 0,
        opacity: 100,
        color: '#86cdc9',
        ...base,
      },
      fields,
    )
    if (
      !parsed ||
      (parsed.clip !== '' && (!validClipName(parsed.clip) || !String(parsed.shape).startsWith('art')))
    )
      return
    if (motion !== undefined) {
      const track = readMotion(motion, true)
      if (!track) return
      parsed.motion = track
    }
    rows.push(parsed as StageItem)
  }
  return { ...header, kind: 'stage', roles, fields, value: rows }
}
export const solidNames = ['box', 'sphere', 'cylinder', 'cone', 'model1', 'model2', 'model3', 'model4']
function sceneSystem(raw: Record<string, unknown>, header: Header): GameSystem | undefined {
  const { value } = raw
  const roles = raw.roles ?? ['Prop']
  if (
    !array(roles, 16) ||
    !unique(roles) ||
    !roles.every((s): s is string => text(s, 40)) ||
    !array(value, rowLimit)
  )
    return
  const distance = (key: string, label: string, dimension = false): Field => ({
    key,
    label,
    type: 'number',
    min: dimension ? 0.01 : -512,
    max: 512,
    step: 0.01,
  })
  const fields: Field[] = [
    { key: 'id', label: 'ID', type: 'text' },
    { key: 'label', label: 'Object name', type: 'text' },
    { key: 'role', label: 'Role', type: 'choice', options: roles },
    { key: 'shape', label: 'Shape', type: 'choice', options: solidNames },
    distance('x', 'X'),
    distance('y', 'Y'),
    distance('z', 'Z'),
    distance('width', 'Width', true),
    distance('height', 'Height', true),
    distance('depth', 'Depth', true),
    { key: 'yaw', label: 'Rotation (°)', type: 'number', min: -360, max: 360, step: 1 },
    { key: 'color', label: 'Tint', type: 'color' },
  ]
  const rows: Row[] = []
  for (const item of value) {
    if (
      !record(item) ||
      typeof item.id !== 'string' ||
      !/^[a-zA-Z][a-zA-Z0-9_-]{0,39}$/.test(item.id) ||
      rows.some((r) => r.id === item.id)
    )
      return
    const { motion, ...base } = item
    const parsed = row(
      { label: item.id, role: roles[0], width: 1, height: 1, depth: 1, yaw: 0, color: '#86cdc9', ...base },
      fields,
    )
    if (!parsed) return
    if (motion !== undefined) {
      const track = readMotion(motion, false)
      if (!track) return
      parsed.motion = track
    }
    rows.push(parsed)
  }
  return { ...header, kind: 'scene', roles, fields, value: rows }
}
function behaviorSystem(raw: Record<string, unknown>, header: Header): GameSystem | undefined {
  const { signals = [], fields = [], value } = raw
  if (
    !Array.isArray(signals) ||
    signals.length > 12 ||
    !signals.every((name): name is string => text(name, 40) && name === name.trim() && name !== 'timer') ||
    !unique(signals) ||
    !Array.isArray(fields) ||
    fields.length > 12 ||
    !array(value, stateLimit)
  )
    return
  const parsed = fields.map(field)
  if (!parsed.every((f) => f !== undefined) || !unique(parsed.map((f) => f.key))) return
  // Built-in fields are always derived here, including on re-reading a saved system.
  const extra = parsed.filter((f) => !behaviorFields.some((b) => f.key === b.key))
  if (extra.length > 3) return
  const all = [...behaviorFields, ...extra]
  const states: BehaviorState[] = []
  for (const item of value) {
    if (!record(item)) return
    const state = row({ seconds: 0, after: '', event: '', next: '', alternate: '', other: '', ...item }, all) as
      BehaviorState | undefined
    if (!state || !validStateId(state.id) || !text(state.label, 60) || state.label !== state.label.trim()) return
    if (
      !!state.after !== state.seconds > 0 ||
      !!state.event !== !!state.next ||
      !!state.alternate !== !!state.other
    )
      return
    if (
      (state.event && !signals.includes(state.event)) ||
      (state.alternate && !signals.includes(state.alternate)) ||
      (state.event && state.event === state.alternate)
    )
      return
    states.push(state)
  }
  const ids = states.map((s) => s.id)
  if (!unique(ids) || states.some((s) => [s.next, s.other, s.after].some((v) => v && !ids.includes(v)))) return
  return { ...header, kind: 'behavior', signals: [...signals], fields: all, value: states }
}

function readSystem(raw: unknown): GameSystem | undefined {
  if (!record(raw) || !key(raw.key) || !text(raw.title, 80)) return
  const { kind, description, value } = raw
  if (description !== undefined && description !== '' && !text(description, 240)) return
  const header: Header = { key: raw.key, title: raw.title }
  if (description) header.description = description
  if (kind === 'behavior') return behaviorSystem(raw, header)
  if (kind === 'stage') return stageSystem(raw, header)
  if (kind === 'scene') return sceneSystem(raw, header)
  if (kind === 'grid') {
    if (!array(raw.tiles, 16) || !array(value, 32)) return
    const tiles: Tile[] = []
    for (const t of raw.tiles) {
      if (
        !record(t) ||
        typeof t.key !== 'string' ||
        !/^[-A-Za-z0-9.#_]$/.test(t.key) ||
        !text(t.label, 48) ||
        !color(t.color)
      )
        return
      tiles.push({ key: t.key, label: t.label, color: t.color })
    }
    const keys = tiles.map((t) => t.key)
    if (
      !unique(keys) ||
      !value.every(
        (s): s is string =>
          typeof s === 'string' && s.length >= 1 && s.length <= 48 && [...s].every((c) => keys.includes(c)),
      )
    )
      return
    if (!value.every((s) => s.length === value[0].length)) return
    return { ...header, kind, tiles, value }
  }
  if (!array(raw.fields, 12)) return
  const fields = raw.fields.map(field)
  if (!fields.every((f) => f !== undefined) || !unique(fields.map((f) => f.key))) return
  if (kind === 'fields') {
    const single = row(value, fields)
    if (single) return { ...header, kind, fields, value: single }
  }
  if (kind === 'table' || kind === 'path') {
    if (!array(value, rowLimit)) return
    if (
      kind === 'path' &&
      (value.length < 2 || !['x', 'y'].every((k) => fields.some((f) => f.key === k && f.type === 'number')))
    )
      return
    const rows = value.map((v) => row(v, fields))
    if (rows.every((r) => r !== undefined)) {
      const system: GameSystem = { ...header, kind, fields, value: rows }
      if (hasPaths(system) && !flowFromRows(rows)) return
      return system
    }
  }
}
export function readSystems(input: unknown): GameSystem[] | undefined {
  if (!Array.isArray(input) || input.length > systemLimit) return
  const all = input.map(readSystem)
  if (
    !all.every((v) => v !== undefined) ||
    !unique(all.map((s) => s.key)) ||
    JSON.stringify(all).length > maxLength
  )
    return
  return all
}
export function readEditor(input: unknown): EditorLink | undefined {
  if (!record(input) || !text(input.gameId, 160) || !/^[a-z0-9][a-z0-9_:-]*$/i.test(input.gameId)) return
  const logicVersion = input.logicVersion
  if (logicVersion !== undefined && (!text(logicVersion, 48) || !/^\d+\.[a-z0-9]+\.[a-z0-9]+$/.test(logicVersion)))
    return
  const extra = input.inputs === undefined ? [] : input.inputs
  if (!Array.isArray(extra) || extra.length >= systemLimit) return
  const all = readSystems([input.system, ...extra])
  const writes = input.editableInputs ?? []
  if (
    input.editableInputs === null ||
    !Array.isArray(writes) ||
    writes.length >= systemLimit ||
    !unique(writes) ||
    writes.some((id) => typeof id !== 'string' || !all?.slice(1).some((s) => s.key === id))
  )
    return
  if (all?.length)
    return {
      gameId: input.gameId,
      ...(writes.length ? { editableInputs: [...writes] } : {}),
      system: all[0],
      ...(logicVersion ? { logicVersion } : {}),
      ...(all.length > 1 ? { inputs: all.slice(1) } : {}),
    }
}

// Changes may edit values but never replace the schema or resize a fixed board.
export function reviseSystem(original: GameSystem, value: unknown): GameSystem {
  const revised = readSystems([{ ...original, value }])?.[0]
  if (!revised) throw Error('Check the values, ranges and required fields in ' + original.title + '.')
  if (
    original.kind === 'grid' &&
    revised.kind === 'grid' &&
    (original.value.length !== revised.value.length || original.value[0].length !== revised.value[0].length)
  )
    throw Error('The layout must keep its original width and height.')
  return revised
}
// The creator chooses the permitted keys in the workshop. Each gesture may
// change several values, but no value becomes visible until all of them pass.
export function editableExtras(editor: EditorLink) {
  return (editor.inputs || []).filter((s) => editor.editableInputs?.includes(s.key))
}
export function readOnlyExtras(editor: EditorLink) {
  return (editor.inputs || []).filter((s) => !editor.editableInputs?.includes(s.key))
}
export function reviseEditor(editor: EditorLink, edit: unknown): EditorLink {
  const allowed = [editor.system, ...editableExtras(editor)]
  const updates = Array.isArray(edit) ? edit : [edit]
  if (!updates.length || updates.length > systemLimit) throw Error('Return one change per editable data set.')
  const proposed = new Map<string, GameSystem>()
  for (const patch of updates) {
    const original = record(patch) && allowed.find((s) => s.key === patch.key)
    if (!original || !record(patch) || !Object.hasOwn(patch, 'value'))
      throw Error('This tool can only propose changes to ' + allowed.map((s) => s.title).join(', ') + '.')
    if (proposed.has(original.key)) throw Error('Return only one change for ' + original.title + '.')
    // Older linked tools reconstruct rows from fields and may omit motion.
    // Retain paths by object ID unless a proposal explicitly edits them.
    let value = patch.value
    if ((original.kind === 'stage' || original.kind === 'scene') && Array.isArray(value)) {
      const tracks = new Map(original.value.filter((r) => r.motion).map((r) => [r.id, r.motion]))
      value = value.map((row) =>
        record(row) && typeof row.id === 'string' && !Object.hasOwn(row, 'motion') && tracks.has(row.id)
          ? { ...row, motion: tracks.get(row.id) }
          : row,
      )
    }
    proposed.set(original.key, reviseSystem(original, value))
  }
  const next = (s: GameSystem) => proposed.get(s.key) ?? s
  const system = next(editor.system),
    inputs = editor.inputs?.map(next)
  if (!readSystems([system, ...(inputs ?? [])]))
    throw Error('The proposed tool values exceed the game data limit.')
  return { ...editor, system, ...(inputs ? { inputs } : {}) }
}

export function sameSchema(a: GameSystem, b: GameSystem) {
  const schema = (s: GameSystem) => {
    if (s.kind === 'grid')
      return {
        key: s.key,
        kind: s.kind,
        keys: s.tiles.map((t) => t.key),
        height: s.value.length,
        width: s.value[0].length,
      }
    return {
      key: s.key,
      kind: s.kind,
      ...(s.kind === 'behavior' ? { signals: s.signals } : {}),
      fields: s.fields.map((f) =>
        f.type === 'number'
          ? [f.key, f.type, f.min, f.max, f.step]
          : f.type === 'choice'
            ? [f.key, f.type, f.options]
            : [f.key, f.type],
      ),
    }
  }
  return JSON.stringify(schema(a)) === JSON.stringify(schema(b))
}
export function systemData(systems?: GameSystem[]): GameData | undefined {
  if (!systems?.length) return
  return Object.fromEntries(systems.map((s) => [s.key, s.value]))
}
export function systemSummary(s: GameSystem) {
  if (s.kind === 'grid')
    return s.value[0].length + ' × ' + s.value.length + ' board · ' + s.tiles.length + ' tiles'
  if (s.kind === 'scene' || s.kind === 'stage')
    return (
      s.value.length +
      (s.value.length === 1 ? ' object' : ' objects') +
      ' · ' +
      s.roles.length +
      (s.roles.length === 1 ? ' role' : ' roles') +
      (s.value.some((r) => r.motion) ? ' · ' + s.value.filter((r) => r.motion).length + ' animated' : '')
    )
  if (s.kind === 'behavior')
    return (
      s.value.length +
      (s.value.length === 1 ? ' state' : ' states') +
      ' · ' +
      s.signals.length +
      (s.signals.length === 1 ? ' event' : ' events')
    )
  if (s.kind === 'path') return s.value.length + ' waypoints'
  if (s.kind === 'table')
    return s.value.length + (s.value.length === 1 ? ' entry' : ' entries') + ' · ' + s.fields.length + ' columns'
  return s.fields.length + (s.fields.length === 1 ? ' property' : ' properties')
}
