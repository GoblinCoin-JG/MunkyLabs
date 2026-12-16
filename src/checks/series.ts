import type { CheckFrame, Run } from './run'
import type { Expectation } from './model'

type Track =
  | { type: 'score' | 'goal'; key: string; title: string }
  | { type: 'measurement'; key: string; title: string }
  | { type: 'screen' | 'world'; key: string; title: string; system?: string }
type Coordinate = 0 | 1 | 2
type Value = number | undefined
const limit = 512

export function measurementNames(runs: Run[]) {
  const names = new Set<string>()
  for (const run of runs)
    for (const f of run.frames) for (const key of Object.keys(f.state.measurements || {})) names.add(key)
  return [...names]
}

export function tracks(runs: Run[]): Track[] {
  const result: Track[] = [
    { type: 'score', key: 'score', title: 'Score' },
    { type: 'goal', key: 'goal', title: 'Goal' },
  ]
  for (const name of measurementNames(runs)) result.push({ type: 'measurement', key: 'm/' + name, title: name })
  const subjects = new Map<string, Track>()
  for (const run of runs)
    for (const frame of run.frames) {
      for (const t of frame.targets || []) {
        const key = '2/' + t.id
        if (subjects.size < limit) subjects.set(key, { key, type: 'screen', title: t.id })
      }
      for (const o of frame.scene?.objects || []) {
        const key = '3/' + JSON.stringify([o.system, o.id])
        if (subjects.size < limit) subjects.set(key, { key, type: 'world', title: o.id, system: o.system })
      }
    }
  result.push(...[...subjects.values()].sort((a, b) => a.title.localeCompare(b.title)))
  return result
}

export function reading(frame: CheckFrame, track: Track, axis: Coordinate): Value {
  switch (track.type) {
    case 'score':
      return frame.state.score
    case 'goal':
      return frame.state.goal
    case 'measurement':
      return frame.state.measurements?.[track.title]
    case 'screen': {
      const t = frame.targets?.find((x) => x.id === track.title)
      if (t && axis !== 2) return axis === 0 ? t.x + t.w / 2 : t.y + t.h / 2
      return
    }
    case 'world': {
      const items = frame.scene?.objects.filter((x) => x.id === track.title && x.system === track.system)
      // Never connect two objects that happen to have the same label.
      if (items?.length === 1) return items[0].position[axis]
    }
  }
}

export function series(runs: Run[], track: Track, axis: Coordinate) {
  const rows = runs.map((run) => run.frames.map((f) => reading(f, track, axis)))
  const values = rows.flat().filter((v): v is number => v !== undefined)
  if (!values.length) return
  const low = Math.min(...values),
    high = Math.max(...values)
  const span = high - low
  const last = Math.max(1, ...rows.map((r) => r.length - 1))
  const x = (index: number) => (index / last) * 96 + 2
  const y = (v: number) => (span ? 90 - ((v - low) / span) * 80 : 50)
  return { rows, low, high, last, x, y }
}

export function finalCondition(track: Track, last: Value): Expectation | undefined {
  if (last === undefined) return
  if (track.type === 'score' && Math.abs(last) <= 1e6) return { kind: 'score', minimum: last }
  if (track.type === 'measurement')
    return { kind: 'measurement', name: track.title, value: last, compare: 'atLeast' }
}
