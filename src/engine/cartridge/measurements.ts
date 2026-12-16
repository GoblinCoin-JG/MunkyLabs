export type Measurements = Record<string, number>
export function measurementName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    !!value &&
    value.length <= 40 &&
    value.trim() === value &&
    !/[\u0000-\u001f]/.test(value) &&
    value !== 'prototype' &&
    !Object.hasOwn(Object.prototype, value)
  )
}

// A guest can supply a small set of named numbers. Ignore an invalid optional
// block so older games with unrelated output fields can still play.
export function readMeasurements(raw: unknown): Measurements | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
  const entries = Object.entries(raw)
  if (!entries.length || entries.length > 8) return
  const values: Measurements = {}
  for (const [name, value] of entries) {
    if (!measurementName(name) || typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e9)
      return
    values[name] = value
  }
  return values
}

export function sameMeasurements(a?: Measurements, b?: Measurements) {
  if (a === b) return true
  if (!a || !b) return false
  const names = Object.keys(a)
  return names.length === Object.keys(b).length && names.every((k) => a[k] === b[k])
}

export function measurementText(values: Measurements) {
  return Object.entries(values)
    .map(([name, value]) => name + ' ' + value)
    .join(' · ')
}
