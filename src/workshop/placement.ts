import type { StageItem } from '../engine/cartridge/systems.ts'
import { inside, localPoint, radians } from '../engine/cartridge/stage.ts'
export type Point = { x: number; y: number }
export type Grip = 'move' | 'resize' | 'rotate'
export type Gesture = { start: Point; item: StageItem; grip: Grip }
export const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
const snap = (v: number, step: number) => Math.round(v / step) * step
export const wrapAngle = (angle: number) => ((((angle + 180) % 360) + 360) % 360) - 180

export function handleAt(item: StageItem, p: Point, size: number): Grip | undefined {
  const { x, y } = localPoint(item, p.x, p.y)
  if (Math.hypot(x, y + item.height / 2 + size * 2.6) < size) return 'rotate'
  if (Math.hypot(x - item.width / 2, y - item.height / 2) < size) return 'resize'
}
export function begin(items: StageItem[], selection: StageItem, p: Point, size: number): Gesture | undefined {
  const grip = handleAt(selection, p, size)
  if (grip) return { item: selection, grip, start: p }
  const hit = items
    .slice()
    .reverse()
    .find((item) => inside(item, p.x, p.y))
  if (hit) return { start: p, item: hit, grip: 'move' }
}
export function transform(gesture: Gesture, p: Point, step: number, shift: boolean): StageItem {
  const { start, item, grip } = gesture
  const dx = p.x - start.x,
    dy = p.y - start.y
  if (grip === 'move') {
    const dominant = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
    return {
      ...item,
      x: shift && dominant === 'y' ? item.x : clamp(snap(item.x + dx, step), 0, 960),
      y: shift && dominant === 'x' ? item.y : clamp(snap(item.y + dy, step), 0, 540),
    }
  }
  if (grip === 'rotate') {
    const angle = (q: Point) => Math.atan2(q.y - item.y, q.x - item.x)
    return {
      ...item,
      rotation: wrapAngle(snap(item.rotation + ((angle(p) - angle(start)) * 180) / Math.PI, shift ? 15 : 1)),
    }
  }
  const angle = radians(item.rotation)
  const w = item.width + 2 * (dx * Math.cos(angle) + dy * Math.sin(angle))
  const h = item.height + 2 * (dy * Math.cos(angle) - dx * Math.sin(angle))
  if (shift) {
    const scale = clamp(
      Math.max(w / item.width, h / item.height),
      Math.max(2 / item.width, 2 / item.height),
      Math.min(960 / item.width, 540 / item.height),
    )
    return { ...item, width: Math.round(item.width * scale), height: Math.round(item.height * scale) }
  }
  return { ...item, width: clamp(snap(w, step), 2, 960), height: clamp(snap(h, step), 2, 540) }
}
export function changeLayer(rows: StageItem[], item: StageItem, to: number) {
  const from = rows.indexOf(item)
  if (from < 0 || to === from || to < 0 || to >= rows.length) return rows
  const next = rows.slice()
  next.splice(from, 1)
  next.splice(to, 0, item)
  return next
}
export function originalRatio({ width, height }: { width: number; height: number }, item: StageItem) {
  const scale = clamp(item.width / width, 0, Math.min(960 / width, 540 / height))
  return { width: Math.max(2, Math.round(width * scale)), height: Math.max(2, Math.round(height * scale)) }
}

export function offsetGroup(items: StageItem[], dx: number, dy: number) {
  const xs = items.map((i) => i.x),
    ys = items.map((i) => i.y)
  const x = clamp(Math.round(dx), -Math.min(...xs), 960 - Math.max(...xs))
  const y = clamp(Math.round(dy), -Math.min(...ys), 540 - Math.max(...ys))
  return items.map((i) => ({ ...i, x: i.x + x, y: i.y + y }))
}

export type Align = 'center' | 'spread'
export function arrangeLayers(items: StageItem[], axis: 'x' | 'y', mode: Align) {
  const ordered = items.slice().sort((a, b) => a[axis] - b[axis])
  if (ordered.length < 2) return items
  const min = ordered[0][axis],
    max = ordered[ordered.length - 1][axis]
  return items.map((i) => ({
    ...i,
    [axis]: Math.round(
      mode === 'center' ? (min + max) / 2 : min + ((max - min) * ordered.indexOf(i)) / (ordered.length - 1),
    ),
  }))
}
