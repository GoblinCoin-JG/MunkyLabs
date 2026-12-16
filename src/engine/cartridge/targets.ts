/** Optional interaction areas in a live 2D frame. Data references are
 * resolved separately by the studio and never authorize an edit. */
export type ScreenTarget = {
  id: string
  x: number
  y: number
  w: number
  h: number
  system?: string
  row?: number
  column?: number
  field?: string
}
export const targetLimit = 160
function integer(v: unknown, limit: number): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < limit
}
const name = (v: unknown): v is string => typeof v === 'string' && /^[A-Za-z][A-Za-z_0-9]{0,31}$/.test(v)
export function readTargets(data: unknown): ScreenTarget[] {
  if (data === undefined || data === null) return []
  if (!Array.isArray(data) || data.length > targetLimit) throw Error('Use up to 160 named targets per frame.')
  const ids = new Set<string>()
  return data.map((value) => {
    const { id, x, y, w, h, system, row, column, field } = value || {}
    if (typeof id !== 'string' || !id.trim() || id.length > 80 || /[\u0000-\u001f]/.test(id) || ids.has(id.trim()))
      throw Error('Give each 2D target a unique name of up to 80 characters.')
    const key = id.trim()
    ids.add(key)
    if (![x, y, w, h].every((n) => Number.isFinite(n) && Math.abs(n) <= 100000) || !(w > 0 && h > 0))
      throw Error('Use finite x and y positions and positive w and h dimensions for each 2D target.')
    const target: ScreenTarget = { id: key, x, y, w, h }
    if (system !== undefined) {
      if (!name(system)) throw Error('Use a game data key for the target system.')
      target.system = system
    }
    if (field !== undefined) {
      if (!system || !name(field) || row !== undefined)
        throw Error('Choose a field from a game system without a row.')
      target.field = field
    }
    if (row !== undefined) {
      if (!system || !integer(row, 64)) throw Error('Use a zero-based game data row for this target.')
      target.row = row
    }
    if (column !== undefined) {
      if (row === undefined || !integer(column, 48) || row >= 32)
        throw Error('Use zero-based row and column numbers for a tile.')
      target.column = column
    }
    return target
  })
}

export function targetAt(targets: ScreenTarget[], x: number, y: number) {
  for (let i = targets.length - 1; i >= 0; i--) {
    const t = targets[i]
    if (x >= t.x && x < t.x + t.w && y >= t.y && y < t.y + t.h) return t
  }
}
