import type { GameSystem, Row } from './systems.ts'

export const curves = ['linear', 'ease', 'in', 'out', 'hold'] as const
export type Curve = (typeof curves)[number]
export type Waypoint = { x: number; y: number; z: number; turn: number; seconds: number; curve: Curve }
export type Motion = { mode: 'once' | 'bounce' | 'loop'; delay: number; points: Waypoint[] }
export type Layout = Extract<GameSystem, { kind: 'stage' | 'scene' }>
export const maxPoints = 16
const plain = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const valid = (value: unknown, limit: number, scale = 1): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  Math.abs(value) <= limit &&
  Math.abs(value * scale - Math.round(value * scale)) < 1e-7
export function readMotion(value: unknown, flat: boolean): Motion | undefined {
  if (!plain(value) || Object.keys(value).some((k) => !['mode', 'delay', 'points'].includes(k))) return
  const { mode, delay = 0, points } = value
  if (
    (mode !== 'once' && mode !== 'bounce' && mode !== 'loop') ||
    !valid(delay, 600, 100) ||
    delay < 0 ||
    !Array.isArray(points) ||
    !points.length ||
    points.length > maxPoints
  )
    return
  const clean: Waypoint[] = []
  for (const step of points) {
    if (!plain(step) || Object.keys(step).some((k) => !['x', 'y', 'z', 'turn', 'seconds', 'curve'].includes(k)))
      return
    const { x = 0, y = 0, z = 0, turn = 0, seconds, curve = 'linear' } = step
    if (
      !valid(x, flat ? 960 : 1024, flat ? 1 : 100) ||
      !valid(y, flat ? 540 : 1024, flat ? 1 : 100) ||
      !valid(z, flat ? 0 : 1024, 100) ||
      !valid(turn, 1440) ||
      !valid(seconds, 600, 100) ||
      seconds < 0.01 ||
      !curves.includes(curve as Curve)
    )
      return
    clean.push({ x, y, z, turn, seconds, curve: curve as Curve })
  }
  return { mode, delay, points: clean }
}
export function trackOf(row: Row): Motion | undefined {
  return typeof row.motion === 'object' ? row.motion : undefined
}
export function span(motion: Motion) {
  return motion.points.reduce((n, p) => n + Math.round(p.seconds * 100), 0) / 100
}
export function endTime(motion: Motion) {
  return Math.round((motion.delay + span(motion) * (motion.mode === 'bounce' ? 2 : 1)) * 100) / 100
}
export function ease(curve: Curve, t: number) {
  if (t >= 1) return 1
  if (t <= 0 || curve === 'hold') return 0
  if (curve === 'in') return t * t
  if (curve === 'out') return t * (2 - t)
  if (curve === 'ease') return t * t * (3 - 2 * t)
  return t
}
const home = { x: 0, y: 0, z: 0, turn: 0 }
// Destinations are relative to the editable resting position. Clamp each
// endpoint before interpolation when a layout edit moves the whole route.
export function destination(row: Row, point: typeof home = home) {
  const spatial = typeof row.z === 'number'
  const bound = (base: number, offset: number, limit: number) =>
    Math.min(spatial ? 512 : limit, Math.max(spatial ? -512 : 0, Math.round((base + offset) * 100) / 100))
  return {
    x: bound(Number(row.x), point.x, 960),
    y: bound(Number(row.y), point.y, 540),
    z: spatial ? bound(Number(row.z), point.z, 512) : 0,
    turn: Number(spatial ? row.yaw : row.rotation) + point.turn,
  }
}
export function motionAt(row: Row, track: Motion, time: number) {
  const length = span(track)
  let t = Math.max(0, time - track.delay)
  if (track.mode === 'once') t = Math.min(length, t)
  else {
    const period = track.mode === 'loop' ? length : 2 * length
    t %= period
    if (t < 1e-9 || t > period - 1e-9) t = 0
    if (t > length) t = period - t
  }
  let previous = home
  for (const point of track.points) {
    if (t <= point.seconds + 1e-9) {
      const from = destination(row, previous),
        to = destination(row, point)
      const q = ease(point.curve, t >= point.seconds - 1e-9 ? 1 : t / point.seconds)
      const blend = (a: number, b: number) => (q === 1 ? b : q === 0 ? a : a + (b - a) * q)
      return {
        x: blend(from.x, to.x),
        y: blend(from.y, to.y),
        z: blend(from.z, to.z),
        turn: blend(from.turn, to.turn),
      }
    }
    previous = point
    t -= point.seconds
  }
  return destination(row, previous)
}
export function motionFrame<T extends Row>(row: T, time: number): T {
  const track = trackOf(row)
  if (!track) return row
  const { x, y, z, turn } = motionAt(row, track, time)
  const next = { ...row, x, y, ...(typeof row.z === 'number' ? { z, yaw: turn } : { rotation: turn }) }
  delete next.motion
  return next
}
// A stationary framing reference, including every waypoint. For rotating objects
// reserve their full plane of rotation so no corner crosses the outer bound.
export function layoutBounds(system: Layout) {
  const flat = system.kind === 'stage'
  const min = [Infinity, Infinity, Infinity],
    max = [-Infinity, -Infinity, -Infinity]
  for (const row of system.value) {
    const track = trackOf(row)
    const rotates = Number(flat ? row.rotation : row.yaw) % 180 !== 0 || track?.points.some((p) => p.turn !== 0)
    const width = Number(row.width),
      height = Number(row.height),
      depth = flat ? 0 : Number(row.depth)
    const diagonal = Math.hypot(width, flat ? height : depth)
    const dims = [
      rotates ? diagonal : width,
      rotates && flat ? diagonal : height,
      rotates && !flat ? diagonal : depth,
    ]
    for (const point of [undefined, ...(track?.points || [])]) {
      const p = destination(row, point)
      const coords = [p.x, p.y, p.z]
      for (let i = 0; i < 3; i++) {
        min[i] = Math.min(min[i], coords[i] - dims[i] / 2)
        max[i] = Math.max(max[i], coords[i] + dims[i] / 2)
      }
    }
  }
  const center = min.map((n, i) => (n + max[i]) / 2)
  const [width, height, depth] = max.map((n, i) => n - min[i])
  return { x: center[0], y: center[1], z: center[2], width, height, depth }
}

export function motionLabel(motion?: Motion) {
  if (!motion) return 'Still'
  const count = motion.points.length
  return (
    (motion.mode === 'once' ? 'Once' : motion.mode === 'bounce' ? 'Back and forth' : 'Repeat') +
    ' · ' +
    count +
    (count === 1 ? ' point' : ' points') +
    ' · ' +
    Number(endTime(motion).toFixed(2)) +
    's'
  )
}
