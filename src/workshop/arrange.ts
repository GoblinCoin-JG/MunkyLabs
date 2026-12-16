import { rowLimit, type Row } from '../engine/cartridge/systems.ts'

export const patterns = ['Transform', 'Line', 'Grid', 'Ring', 'Scatter'] as const
export type Plan = {
  pattern: (typeof patterns)[number]
  x: number
  y: number
  z: number
  angle: number
  scale: number
  copies: number
  columns: number
  spacing: number
  radius: number
  seed: number
  orient: boolean
  role: string
  color: string
}
export const defaults: Plan = {
  pattern: 'Transform',
  x: 0,
  y: 0,
  z: 0,
  angle: 0,
  scale: 100,
  copies: 5,
  columns: 3,
  spacing: 3,
  radius: 6,
  seed: 17,
  orient: true,
  role: '',
  color: '',
}

function sequence(seed: number) {
  let n = seed | 0
  return () => {
    n = (Math.imul(n, 1664525) + 1013904223) >>> 0
    return n / 4294967296
  }
}
const rounded = (n: number) => Number(n.toFixed(2))
function coordinate(v: number, dimension = false) {
  const n = rounded(v)
  if (n > 512 || n < (dimension ? 0.01 : -512))
    throw Error(
      dimension
        ? 'Sizes must stay between 0.01 and 512. Try a different scale.'
        : 'Part of this arrangement is outside the scene. Keep positions within ±512.',
    )
  return n
}
type Placement = { x: number; z: number; turn: number }
function rotate(x: number, z: number, turn: number) {
  const angle = (turn * Math.PI) / 180
  return { x: x * Math.cos(angle) + z * Math.sin(angle), z: z * Math.cos(angle) - x * Math.sin(angle) }
}

function placements(p: Plan): Placement[] {
  if (p.pattern === 'Transform') return [{ x: 0, z: 0, turn: p.angle }]
  const result: Placement[] = []
  const next = sequence(p.seed)
  const twist = sequence(p.seed ^ 0x51e52f)
  for (let i = 0; i < p.copies; i++) {
    if (p.pattern === 'Ring') {
      const turn = (i * 360) / p.copies + p.angle
      result.push({ ...rotate(0, p.radius, turn), turn: p.orient ? turn : 0 })
    } else if (p.pattern === 'Scatter') {
      // Keep whole groups together and repeat the same field for a given seed.
      let found = false
      for (let j = 0; j < 180; j++) {
        const r = Math.sqrt(next()) * p.radius
        const { x, z } = rotate(r, 0, next() * 360 + p.angle)
        if (r < p.spacing || result.some((v) => Math.hypot(x - v.x, z - v.z) < p.spacing)) continue
        result.push({ x, z, turn: p.orient ? p.angle + twist() * 360 : 0 })
        found = true
        break
      }
      if (!found)
        throw Error('These groups are too close. Increase the radius, reduce spacing or use fewer copies.')
    } else {
      // The selected group occupies the first slot in a line or grid.
      const n = i + 1
      const column = p.pattern === 'Grid' ? n % p.columns : n
      const line = p.pattern === 'Grid' ? Math.floor(n / p.columns) : 0
      result.push({ ...rotate(column * p.spacing, line * p.spacing, p.angle), turn: p.orient ? p.angle : 0 })
    }
  }
  return result
}

export function arrange(rows: Row[], ids: ReadonlySet<string>, p: Plan) {
  const group = rows.filter((o) => ids.has(String(o.id)))
  if (!group.length) throw Error('Choose at least one object.')
  const repeated = p.pattern !== 'Transform'
  const used = new Set(rows.map((r) => String(r.id)))
  const range = (n: number, min: number, max: number, whole = false) =>
    Number.isFinite(n) && (!whole || Number.isInteger(n)) && n >= min && n <= max
  if (
    !patterns.includes(p.pattern) ||
    ![p.x, p.y, p.z].every((n) => range(n, -1024, 1024)) ||
    !range(p.scale, 1, 1000) ||
    !range(p.angle, -360, 360)
  )
    throw Error('Check offsets, rotation and scale.')
  if (repeated) {
    if (!range(p.copies, 1, rowLimit, true) || p.copies * group.length + rows.length > rowLimit)
      throw Error('This layout fits up to ' + rowLimit + ' objects. Choose fewer copies or a smaller group.')
    if (p.pattern === 'Grid' && !range(p.columns, 1, rowLimit, true)) throw Error('Choose 1–64 columns.')
    if (p.pattern !== 'Ring' && !range(p.spacing, p.pattern === 'Scatter' ? 0 : 0.01, 512))
      throw Error('Check the spacing between groups.')
    if ((p.pattern === 'Ring' || p.pattern === 'Scatter') && !range(p.radius, 0.01, 512))
      throw Error('Choose a radius between 0.01 and 512.')
    if (p.pattern === 'Scatter' && !range(p.seed, 0, 999999, true))
      throw Error('Choose a whole-number seed from 0 to 999999.')
  }
  const center = (key: string) => group.reduce((sum, o) => sum + Number(o[key]), 0) / group.length
  const cx = center('x'),
    cz = center('z')
  // Scale from the lowest base so a set standing on the ground stays grounded.
  const base = Math.min(...group.map((o) => Number(o.y) - Number(o.height) / 2))
  const scale = p.scale / 100
  const affected = new Map<string, Row>()
  for (const [i, placement] of placements(p).entries()) {
    for (const row of group) {
      const offset = rotate((Number(row.x) - cx) * scale, (Number(row.z) - cz) * scale, placement.turn)
      let id = String(row.id)
      if (repeated) {
        let n = i + 1
        do {
          id = String(row.id).slice(0, 34) + '_' + n++
        } while (used.has(id))
        used.add(id)
      }
      const turn = Number(row.yaw) + placement.turn
      const next: Row = {
        ...row,
        id,
        label: repeated ? String(row.label || row.id).slice(0, 172) + ' ' + (i + 1) : row.label,
        x: coordinate(cx + offset.x + placement.x + p.x),
        y: coordinate(base + (Number(row.y) - base) * scale + p.y),
        z: coordinate(cz + offset.z + placement.z + p.z),
        yaw: Math.round(Math.abs(turn) <= 360 ? turn : turn % 360),
        width: coordinate(Number(row.width) * scale, true),
        height: coordinate(Number(row.height) * scale, true),
        depth: coordinate(Number(row.depth) * scale, true),
        role: p.role || row.role,
        color: p.color || row.color,
      }
      affected.set(id, next)
    }
  }
  const value = repeated ? [...rows, ...affected.values()] : rows.map((row) => affected.get(String(row.id)) || row)
  const highlight = new Set(affected.keys())
  const coincident = value.some((a, i) =>
    value
      .slice(i + 1)
      .some(
        (b) =>
          (highlight.has(String(a.id)) || highlight.has(String(b.id))) &&
          a.x === b.x &&
          a.y === b.y &&
          a.z === b.z,
      ),
  )
  return { value, highlight, coincident }
}
