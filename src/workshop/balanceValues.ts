import { acceptsField, type Field, type Row } from '../engine/cartridge/systems.ts'

export type NumberField = Extract<Field, { type: 'number' }>
export type EditMethod = 'add' | 'percent' | 'set' | 'ramp'
export type Adjustment = { method: EditMethod; first: number; last?: number }

// Steps begin at the declared minimum. An explicit upper bound can be
// legal even when it is between the last two multiples of the step.
export function nearest(f: NumberField, value: number) {
  if (!Number.isFinite(value)) throw Error('Enter a finite number.')
  if (value <= f.min) return f.min
  if (value >= f.max) return f.max
  const stepped = f.min + Math.round((value - f.min) / f.step) * f.step
  const proposed = Math.abs(f.max - value) <= Math.abs(stepped - value) ? f.max : stepped
  if (proposed === f.max || proposed === f.min) return proposed
  for (const n of [Number(proposed.toFixed(10)), proposed]) if (acceptsField(f, n)) return n
  throw Error('This number cannot be represented at the current step. Choose a larger increment.')
}

export function projectValues(rows: Row[], f: NumberField, picks: number[], edit: Adjustment) {
  const { first, last, method } = edit
  if (!picks.length) throw Error('Select at least one row.')
  if (new Set(picks).size !== picks.length || picks.some((i) => !Number.isInteger(i) || !rows[i]))
    throw Error('Check the selected rows.')
  if (!Number.isFinite(first)) throw Error('Enter an amount to preview the change.')
  if (method === 'ramp' && (!Number.isFinite(last) || picks.length < 2))
    throw Error('A progression needs an end value and at least two rows.')
  const next = rows.slice()
  let changed = 0,
    limited = 0,
    rounded = 0
  for (const [position, i] of picks.entries()) {
    const before = Number(rows[i][f.key])
    const target =
      method === 'add'
        ? before + first
        : method === 'percent'
          ? before * (1 + first / 100)
          : method === 'set'
            ? first
            : first + ((last! - first) * position) / (picks.length - 1)
    const value = nearest(f, target)
    const difference = Math.abs(target - value)
    if (difference > Math.max(1e-10, Number.EPSILON * Math.abs(target) * 8)) {
      if (target < f.min || target > f.max) limited++
      else rounded++
    }
    if (value !== before) {
      next[i] = { ...rows[i], [f.key]: value }
      changed++
    }
  }
  return { next, changed, limited, rounded }
}

export function groups(fields: Field[], rows: Row[]) {
  const sets: { name: string; ids: number[] }[] = [{ name: 'All rows', ids: rows.map((_, i) => i) }]
  for (const f of fields) {
    const values = f.type === 'choice' ? f.options : f.type === 'toggle' ? [true, false] : []
    for (const value of values) {
      const ids = sets[0].ids.filter((i) => rows[i][f.key] === value)
      if (ids.length && ids.length < rows.length)
        sets.push({ name: f.label + ' · ' + (typeof value === 'boolean' ? (value ? 'On' : 'Off') : value), ids })
    }
  }
  return sets
}
