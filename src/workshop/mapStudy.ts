import type { Tile } from '../engine/cartridge/systems.ts'

export const patterns = ['Current board', 'Islands', 'Maze', 'Scatter'] as const
export type Pattern = (typeof patterns)[number]
export type Terrain = {
  pattern: Pattern
  ground: string
  barrier: string
  seed: number
  coverage: number
  loops: number
}
export type Movement = { start: number; end: number; walkable: string[]; diagonal: boolean }
export type Study = Terrain & Movement

export function firstStudy(rows: string[], tiles: Tile[]): Study {
  const ground = tiles[0].key
  const cells = rows.join('')
  const start = Math.max(0, cells.indexOf(ground))
  const last = cells.lastIndexOf(ground)
  const end = last > start ? last : start === cells.length - 1 ? 0 : cells.length - 1
  return {
    pattern: 'Current board',
    ground,
    barrier: tiles[1]?.key || '',
    seed: 17,
    coverage: 58,
    loops: 10,
    start,
    end,
    walkable: [ground],
    diagonal: false,
  }
}

function random(seed: number) {
  let state = seed | 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

function noise(w: number, h: number, grains: number, next: () => number) {
  const step = Math.max(1, Math.min(w, h) / grains)
  const cols = Math.ceil(w / step) + 1
  const values = Array.from({ length: cols * (Math.ceil(h / step) + 1) }, next)
  const blend = (a: number, b: number, t: number) => a + (b - a) * t * t * (3 - 2 * t)
  return (x: number, y: number) => {
    const u = x / step,
      v = y / step
    const i = Math.floor(u),
      j = Math.floor(v)
    const line = (n: number) => blend(values[n * cols + i], values[n * cols + i + 1], u - i)
    return blend(line(j), line(j + 1), v - j)
  }
}

function maze(w: number, h: number, next: () => number, loops: number) {
  const ground = new Set<number>()
  if (w < 5 || h < 5) return ground
  const stack = [1 + w]
  ground.add(stack[0])
  // Walk two cells between rooms, cutting one divider per new connection.
  while (stack.length) {
    const i = stack[stack.length - 1]
    const x = i % w,
      y = Math.floor(i / w)
    const directions = [
      ...(x - 2 > 0 ? [-1] : []),
      ...(x + 2 < w - 1 ? [1] : []),
      ...(y - 2 > 0 ? [-w] : []),
      ...(y + 2 < h - 1 ? [w] : []),
    ].filter((d) => !ground.has(i + d * 2))
    if (!directions.length) {
      stack.pop()
      continue
    }
    const d = directions[Math.floor(next() * directions.length)]
    ground.add(i + d)
    ground.add(i + d * 2)
    stack.push(i + d * 2)
  }
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      if (ground.has(i) || x % 2 === y % 2) continue
      if (
        ((ground.has(i - 1) && ground.has(i + 1)) || (ground.has(i - w) && ground.has(i + w))) &&
        next() * 100 < loops
      )
        ground.add(i)
    }
  return ground
}
function rebuild(rows: string[], cells: string[]) {
  const w = rows[0].length
  return rows.map((_, y) => cells.slice(y * w, (y + 1) * w).join(''))
}

// Only the two named tile kinds are replaceable. Start markers, collectibles
// and scripted terrain keep their coordinates even when the pattern changes.
export function terrain(rows: string[], plan: Terrain) {
  const { pattern, ground, barrier, seed, loops, coverage } = plan
  const w = rows[0].length,
    h = rows.length
  if (
    pattern === 'Current board' ||
    !barrier ||
    !ground ||
    barrier === ground ||
    (pattern === 'Maze' && (w < 5 || h < 5))
  )
    return rows
  const next = random(seed)
  const cells = [...rows.join('')]
  const places = cells.flatMap((tile, i) => (tile === ground || tile === barrier ? [i] : []))
  let land: Set<number>
  if (pattern === 'Maze') land = maze(w, h, next, loops)
  else {
    const large = noise(w, h, 2.7, next),
      fine = noise(w, h, 6, next)
    const ranked = places
      .map((i) => {
        const x = i % w,
          y = Math.floor(i / w)
        const edge = ((2 * x + 1) / w - 1) ** 2 + ((2 * y + 1) / h - 1) ** 2
        const score = pattern === 'Scatter' ? next() : large(x, y) + 0.38 * fine(x, y) - 0.32 * edge
        return { i, score }
      })
      .sort((a, b) => b.score - a.score || a.i - b.i)
    land = new Set(ranked.slice(0, Math.round((places.length * coverage) / 100)).map((item) => item.i))
  }
  for (const i of places) cells[i] = land.has(i) ? ground : barrier
  return rebuild(rows, cells)
}
function neighbors(i: number, w: number, size: number) {
  const x = i % w
  const list: number[] = []
  if (x + 1 < w) list.push(i + 1)
  if (i + w < size) list.push(i + w)
  if (x > 0) list.push(i - 1)
  if (i >= w) list.push(i - w)
  return list
}
export function studyRoute(rows: string[], plan: Movement) {
  const { start, end, walkable, diagonal } = plan
  const map = rows.join(''),
    w = rows[0].length
  const passable = Array.from(map, (k) => walkable.includes(k))
  const reached = new Set<number>()
  const parent = new Map<number, number>()
  const path: number[] = []
  const todo: number[] = []
  if (passable[start]) {
    todo.push(start)
    reached.add(start)
  }
  for (let at = 0; at < todo.length; at++) {
    const here = todo[at]
    const options = neighbors(here, w, map.length)
    // A diagonal needs open ground on both sides of the corner.
    if (diagonal)
      for (const dx of [-1, 1])
        for (const dy of [-w, w]) {
          if ((here % w) + dx >= 0 && (here % w) + dx < w && passable[here + dx] && passable[here + dy])
            options.push(here + dx + dy)
        }
    for (const candidate of options) {
      if (!passable[candidate] || reached.has(candidate)) continue
      parent.set(candidate, here)
      reached.add(candidate)
      todo.push(candidate)
    }
  }
  if (reached.has(end)) {
    let cell = end
    while (cell !== start) {
      path.push(cell)
      cell = parent.get(cell)!
    }
    path.push(cell)
    path.reverse()
  }
  const total = passable.filter(Boolean).length
  return { path, reached, total, passable, isolated: total - reached.size }
}

// A more expensive step through a barrier outweighs every free step on the
// board. Prefer the shortest route among those that repaint the fewest cells.
// Never cut diagonally or tunnel through any other blocked tile kind.
export function connectRoute(rows: string[], plan: Movement & Pick<Terrain, 'ground' | 'barrier'>) {
  const { start, end, walkable, ground, barrier } = plan
  if (!barrier || ground === barrier || !walkable.includes(ground) || walkable.includes(barrier)) return
  const cells = [...rows.join('')],
    w = rows[0].length,
    n = cells.length
  const cost = (i: number) => (walkable.includes(cells[i]) ? 1 : cells[i] === barrier ? n + 1 : Infinity)
  const unvisited = new Set([start])
  const best: number[] = Array(n).fill(Infinity)
  const previous: number[] = Array(n).fill(-1)
  best[start] = cost(start)
  if (!Number.isFinite(best[start])) return
  while (unvisited.size) {
    let here = -1
    for (const k of unvisited) if (here < 0 || best[k] < best[here]) here = k
    if (here === end) break
    unvisited.delete(here)
    for (const k of neighbors(here, w, n)) {
      const score = best[here] + cost(k)
      if (score >= best[k]) continue
      best[k] = score
      previous[k] = here
      unvisited.add(k)
    }
  }
  if (!Number.isFinite(best[end])) return
  const changes = new Set<number>()
  for (let i = end; i !== -1; i = previous[i])
    if (cells[i] === barrier) {
      cells[i] = ground
      changes.add(i)
    }
  return { rows: rebuild(rows, cells), changes }
}
