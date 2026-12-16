import { seeded, type GameConfig } from './types.ts'

export type PuzzleBoard = { kind: 'puzzle'; rows: string[] }
export type Stop = { y: number; x?: number; width?: number }
export type Course = { kind: 'flight2d' | 'flight3d' | 'platformer'; points: Stop[] }
export type TemplateLevel = PuzzleBoard | Course
export const maxStops = 30
export const puzzleWidth = (goal: number) => Math.max(2, Math.floor(Math.sqrt(goal)))
export const levelNames = {
  puzzle: 'Puzzle designer',
  platformer: 'Platform designer',
  flight2d: 'Flight path',
  flight3d: 'Flight path',
}
export const levelGoal = (level: TemplateLevel) =>
  level.kind === 'puzzle' ? level.rows.length ** 2 : level.points.length

export function switchLights(cells: boolean[], n: number, x: number, y: number) {
  for (const [dx, dy] of [
    [0, 0],
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1],
  ]) {
    const u = x + dx,
      v = y + dy
    if (u >= 0 && u < n && v >= 0 && v < n) cells[v * n + u] = !cells[v * n + u]
  }
}
export const lightCells = (rows: string[]) => Array.from(rows.join(''), (c) => c === '1')
export function boardFromCells(cells: boolean[], n: number): PuzzleBoard {
  const rows = Array.from({ length: n }, (_, y) =>
    cells
      .slice(y * n, (y + 1) * n)
      .map((v) => (v ? '1' : '0'))
      .join(''),
  )
  return { kind: 'puzzle', rows }
}
export function shuffledBoard(size: number, seed: number) {
  const random = seeded(seed)
  const cells = Array<boolean>(size * size).fill(false)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (random() < 0.48) switchLights(cells, size, x, y)
  if (!cells.includes(true)) switchLights(cells, size, size - 1, size - 1)
  return boardFromCells(cells, size)
}

// A press cancels its own repeat and all presses commute. Once the
// first row is known, the only remaining way to clear a lit cell is a
// press just below it. Trying all 2^n first rows gives a shortest solution.
export function solveLights(rows: string[]) {
  const n = rows.length
  if (n < 2 || n > 5 || rows.some((row) => row.length !== n || !/^[01]+$/.test(row))) return
  let best: number[] | undefined
  for (let mask = 0; mask < 1 << n; mask++) {
    const cells = lightCells(rows)
    const moves: number[] = []
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (y ? cells[(y - 1) * n + x] : mask & (1 << x)) {
          switchLights(cells, n, x, y)
          moves.push(y * n + x)
        }
      }
    if (!cells.includes(true) && (!best || moves.length < best.length)) best = moves
  }
  return best
}

export const limits = {
  flight3d: { min: -20, max: 29, side: 90 },
  flight2d: { min: 58, max: 498 },
  platformer: { min: 355, max: 420, narrow: 132, wide: 180 },
}
const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const inRange = (value: unknown, from: number, to: number): value is number =>
  typeof value === 'number' && value >= from && value <= to
export function readLevel(raw: unknown, editing = false): TemplateLevel | undefined {
  if (!isRecord(raw) || Object.keys(raw).length !== 2) return
  const { kind, rows, points } = raw
  if (kind === 'puzzle') {
    if (
      !Array.isArray(rows) ||
      rows.length < 2 ||
      rows.length > 5 ||
      !rows.every((r) => typeof r === 'string' && r.length === rows.length && /^[01]+$/.test(r))
    )
      return
    if (editing || solveLights(rows)?.length) return { kind, rows: [...rows] }
    return
  }
  if (kind !== 'flight3d' && kind !== 'flight2d' && kind !== 'platformer') return
  if (!Array.isArray(points) || !points.length || points.length > maxStops) return
  const checked: Stop[] = []
  const { min, max } = limits[kind]
  for (const p of points) {
    if (!isRecord(p) || !inRange(p.y, min, max) || Object.keys(p).length !== (kind === 'flight2d' ? 1 : 2)) return
    if (kind === 'flight3d') {
      if (!inRange(p.x, -limits.flight3d.side, limits.flight3d.side)) return
      checked.push({ x: p.x, y: p.y })
    } else if (kind === 'platformer') {
      if (!inRange(p.width, limits.platformer.narrow, limits.platformer.wide)) return
      checked.push({ y: p.y, width: p.width })
    } else checked.push({ y: p.y })
  }
  return { kind, points: checked }
}

// A slider or preset may change the count. Keep the author's data in
// the project so restoring the matching size reactivates the layout.
export function activeLevel(c: GameConfig) {
  const level = c.level
  if (!level || level.kind !== c.kind) return
  return (level.kind === 'puzzle' ? level.rows.length === puzzleWidth(c.goal) : level.points.length === c.goal)
    ? level
    : undefined
}

export const stepSpacing = 193
export const gateDepth = (index: number) => -22 - index * 39
export const airSpacing = 418
export function platformPosts(seed: number, goal: number, level?: Course) {
  const random = seeded(seed)
  return Array.from({ length: Math.max(6, goal + 4) }, (_, i) => {
    const y = 410 + (i % 4 < 2 ? 0 : -45) + Math.round(random() * 10)
    const data = level?.kind === 'platformer' ? level.points[i - 1] : undefined
    return { x: i * stepSpacing, y: data?.y ?? y, w: data?.width ?? 145, kind: i % 4 }
  })
}
export function generatedLevel(c: Pick<GameConfig, 'kind' | 'goal' | 'seed'>): TemplateLevel {
  const { kind, goal, seed } = c
  switch (kind) {
    case 'puzzle':
      return shuffledBoard(puzzleWidth(goal), seed)
    case 'platformer':
      return {
        kind,
        points: platformPosts(seed, goal)
          .slice(1, goal + 1)
          .map((p) => ({ y: p.y, width: p.w })),
      }
    case 'flight3d':
      return {
        kind,
        points: Array.from({ length: goal }, (_, i) => ({
          x: i ? Math.sin(i * 1.7) * 14 : 0,
          y: i ? Math.sin(i * 1.1) * 6 : 0,
        })),
      }
    case 'flight2d': {
      const random = seeded(seed)
      // Older flyers consumed the platform sequence before placing targets.
      for (let i = 0; i < Math.max(6, goal + 4); i++) random()
      return { kind, points: Array.from({ length: goal }, (_, i) => ({ y: i ? 128 + random() * 290 : 270 })) }
    }
  }
}

export function chosenLevel(c: GameConfig) {
  return activeLevel(c) ?? generatedLevel(c)
}

export function coursePlaces(course: Course) {
  return course.points.map((p, i) =>
    course.kind === 'flight3d'
      ? { x: p.x!, y: p.y, z: gateDepth(i) }
      : course.kind === 'platformer'
        ? { x: (i + 1) * stepSpacing, y: p.y - 46, z: 0 }
        : { x: (i + 1) * airSpacing, y: p.y, z: 0 },
  )
}
