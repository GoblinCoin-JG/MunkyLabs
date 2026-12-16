import type { Field, GameSystem, Row } from './systems.ts'

export type BehaviorState = Row & {
  id: string
  label: string
  color: string
  seconds: number
  after: string
  event: string
  next: string
  alternate: string
  other: string
}
export type Behavior = Extract<GameSystem, { kind: 'behavior' }>
export type Progress = {
  id: string
  row: BehaviorState
  elapsed: number
  entered: boolean
  previous: string
  via: string
}
export type BehaviorReport = Record<string, string>
export function validBehaviorKey(s: unknown): s is string {
  return (
    typeof s === 'string' &&
    /^[a-zA-Z][a-zA-Z0-9_]{0,31}$/.test(s) &&
    s !== 'prototype' &&
    !Object.hasOwn(Object.prototype, s)
  )
}
export function readBehaviorReport(data: unknown): BehaviorReport | undefined {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return
  const entries = Object.entries(data)
  if (!entries.length || entries.length > 6 || !entries.every(([k, v]) => validBehaviorKey(k) && validStateId(v)))
    return
  return Object.fromEntries(entries)
}
export const stateLimit = 20
export const validStateId = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z][\w-]{0,39}$/.test(s)
export const behaviorFields: Field[] = [
  { key: 'id', label: 'State ID', type: 'text' },
  { key: 'label', label: 'Name', type: 'text' },
  { key: 'color', label: 'Color', type: 'color' },
  { key: 'seconds', label: 'Seconds', type: 'number', min: 0, max: 600, step: 0.01 },
  { key: 'after', label: 'After timer', type: 'text' },
  { key: 'event', label: 'First event', type: 'text' },
  { key: 'next', label: 'First destination', type: 'text' },
  { key: 'alternate', label: 'Second event', type: 'text' },
  { key: 'other', label: 'Second destination', type: 'text' },
]
export function transitions(row: BehaviorState) {
  const options: { to: string; event: string; delay?: number }[] = []
  if (row.after) options.push({ to: row.after, event: '', delay: row.seconds })
  if (row.event) options.push({ to: row.next, event: row.event })
  if (row.alternate) options.push({ to: row.other, event: row.alternate })
  return options
}
export function reachable(rows: BehaviorState[], start = rows[0].id) {
  const found = new Set([start])
  for (const id of found) {
    const row = rows.find((r) => r.id === id)
    if (row) for (const link of transitions(row)) found.add(link.to)
  }
  return found
}
export function initialBehavior(system: Behavior): Progress {
  const row = system.value[0]
  return { id: row.id, row, elapsed: 0, entered: true, previous: '', via: '' }
}
// Advance once per simulation frame. A matching event takes precedence
// over a timer ending on this frame. No cascading transitions or wall time.
export function advanceBehavior(system: Behavior, current: Progress, dt: number, signal?: unknown): Progress {
  const { row } = current
  const elapsed = current.elapsed + dt
  const first = !!row.event && row.event === signal
  const second = !!row.alternate && row.alternate === signal
  const id = first ? row.next : second ? row.other : row.after && elapsed + 1e-9 >= row.seconds ? row.after : ''
  if (!id) return { ...current, elapsed, entered: false }
  const next = system.value.find((s) => s.id === id)!
  return {
    id,
    row: next,
    elapsed: 0,
    entered: true,
    previous: row.id,
    via: first ? row.event : second ? row.alternate : 'timer',
  }
}
export function sameBehavior(a?: BehaviorReport, b?: BehaviorReport) {
  return (
    a === b ||
    !!(a && b && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every((k) => a[k] === b[k]))
  )
}
export type SavedBehavior = {
  key: string
  id: string
  elapsed: number
  previous: string
  via: string
  signal?: string
}
// Restore only verified state IDs and clocks. Rebuild the rows from the
// current game and consume any pending signal once on the next tick.
export function behaviorRunner(systems: GameSystem[]) {
  const flows = systems.filter((s): s is Behavior => s.kind === 'behavior')
  if (!flows.length) return
  const active: Record<string, Progress> = Object.fromEntries(flows.map((s) => [s.key, initialBehavior(s)]))
  let signals: Record<string, unknown> | undefined
  return {
    input(dt: number, reset = false) {
      for (const s of flows)
        active[s.key] = reset ? initialBehavior(s) : advanceBehavior(s, active[s.key], dt, signals?.[s.key])
      signals = undefined
      return active
    },
    listen(value: unknown) {
      if (!value || typeof value !== 'object' || Array.isArray(value)) return
      signals = value as Record<string, unknown>
    },
    save(): SavedBehavior[] {
      return flows.map(({ key, signals: allowed }) => {
        const { id, elapsed, previous, via } = active[key]
        const event = signals?.[key]
        return {
          key,
          id,
          elapsed,
          previous,
          via,
          ...(typeof event === 'string' && allowed.includes(event) ? { signal: event } : {}),
        }
      })
    },
    restore(saved: unknown) {
      if (!Array.isArray(saved) || saved.length !== flows.length)
        throw Error('This file needs different behavior states.')
      const pending: Record<string, string> = {}
      const list = flows.map((flow, i) => {
        const item = saved[i]
        const row = flow.value.find((r) => r.id === item?.id)
        if (
          !item ||
          flow.key !== item.key ||
          !row ||
          !Number.isFinite(item.elapsed) ||
          item.elapsed < 0 ||
          item.elapsed > 1e9 ||
          (item.previous !== '' && !flow.value.some((r) => r.id === item.previous)) ||
          (item.via !== '' && item.via !== 'timer' && !flow.signals.includes(item.via)) ||
          (item.signal !== undefined && !flow.signals.includes(item.signal))
        )
          throw Error('Invalid saved behavior for ' + flow.title + '.')
        if (item.signal) pending[flow.key] = item.signal
        return { row, id: row.id, elapsed: item.elapsed, previous: item.previous, via: item.via, entered: false }
      })
      flows.forEach(({ key }, i) => {
        active[key] = list[i]
      })
      signals = pending
      return active
    },
    report(): BehaviorReport {
      return Object.fromEntries(flows.map((s) => [s.key, active[s.key].id]))
    },
  }
}
