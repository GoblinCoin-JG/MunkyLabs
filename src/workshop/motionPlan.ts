import { destination, maxPoints, type Motion, type Waypoint } from '../engine/cartridge/motion.ts'
import type { Row } from '../engine/cartridge/systems.ts'

const round = (n: number) => Math.round(n * 100) / 100
const step = (x = 0, y = 0, z = 0): Waypoint => ({
  x: round(x),
  y: round(y),
  z: round(z),
  seconds: 1.5,
  turn: 0,
  curve: 'ease',
})
export function motionPreset(row: Row, style: 'slide' | 'lift' | 'spin' | 'square'): Motion {
  const spatial = typeof row.z === 'number'
  const dx = spatial ? (Number(row.x) > 508 ? -4 : 4) : Number(row.x) > 735 ? -200 : 200
  const dy = spatial ? (Number(row.y) > 510 ? -2 : 2) : Number(row.y) < 150 ? 120 : -120
  const dz = Number(row.z) > 507 ? -4 : 4
  if (style === 'square') {
    const dy2 = spatial ? 0 : dy
    const side = spatial ? dz : 0
    return { mode: 'loop', delay: 0, points: [step(dx), step(dx, dy2, side), step(0, dy2, side), step()] }
  }
  if (style === 'spin')
    return { mode: 'loop', delay: 0, points: [{ ...step(), turn: 360, seconds: 3, curve: 'linear' }] }
  return { mode: 'bounce', delay: 0, points: [style === 'lift' ? step(0, dy) : step(dx)] }
}
export function pointTime(track: Motion, index: number) {
  return round(track.delay + track.points.slice(0, index + 1).reduce((n, p) => n + p.seconds, 0))
}
export function setPoint(track: Motion, i: number, patch: Partial<Waypoint>) {
  return { ...track, points: track.points.map((p, j) => (i === j ? { ...p, ...patch } : p)) }
}
export function locate(row: Row, x: number, y: number, z = 0) {
  const spatial = typeof row.z === 'number'
  const relative = (key: string, value: number, limit: number) => {
    const n = Math.max(spatial ? -512 : 0, Math.min(spatial ? 512 : limit, value))
    return round((spatial ? round(n) : Math.round(n)) - Number(row[key]))
  }
  return { x: relative('x', x, 960), y: relative('y', y, 540), z: spatial ? relative('z', z, 512) : 0 }
}
export function insertPoint(track: Motion, row: Row, i: number, origin: boolean) {
  const next = track.points.slice()
  if (next.length >= maxPoints) return track
  const old = next[i],
    pose = destination(row, old)
  const dx = typeof row.z === 'number' ? (pose.x > 510 ? -2 : 2) : pose.x > 846 ? -108 : 108
  next.splice(i + 1, 0, origin ? step() : { ...old, ...locate(row, pose.x + dx, pose.y, pose.z) })
  return { ...track, points: next }
}
export function movePoint(track: Motion, i: number, to: number) {
  if (i < 0 || to < 0 || i >= track.points.length || to >= track.points.length) return track
  const points = track.points.slice()
  points.splice(i, 1)
  points.splice(to, 0, track.points[i])
  return { ...track, points }
}
export function withMotion<T extends Row>(rows: T[], row: T, motion?: Motion): T[] {
  return rows.map((item) => {
    if (item.id !== row.id) return item
    const next: Row = { ...item }
    if (motion) next.motion = motion
    else delete next.motion
    return next as T
  })
}
