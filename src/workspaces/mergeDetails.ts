import { digest } from '../engine/signature.ts'
import type { Difference } from './merge.ts'

const friendly: Record<string, string> = {
  x: 'Horizontal position',
  y: 'Vertical position',
  w: 'Width',
  h: 'Height',
  text: 'Text',
  body: 'Text',
  code: 'Program',
  value: 'Value',
  key: 'Key',
  id: 'Identifier',
  cover: 'Cover',
  cartridges: 'Games and tools',
  detail: 'Result',
  lock: 'Locked',
  gamePalette: 'Game palette',
  links: 'Connections',
  tools: 'Project tools',
  toolLayout: 'Project tools',
  marks: 'Drawing',
  raw: 'Original picture',
}
const fieldLabel = (s: string) =>
  Object.hasOwn(friendly, s)
    ? friendly[s]
    : /^\d+$/.test(s)
      ? 'Item ' + (Number(s) + 1)
      : s.charAt(0).toUpperCase() +
        s.slice(1).replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => a + ' ' + b.toLowerCase())
const container = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object'
export type FieldView = { text: string; picture?: string; color?: string }
export type Compared = { name: string; tab: FieldView; disk: FieldView }

function valueView(key: string, value: unknown): FieldView {
  if (value === undefined || value === null) return { text: 'Absent' }
  if (typeof value === 'boolean') return { text: value ? 'Yes' : 'No' }
  if (typeof value === 'number') return { text: String(value) }
  if (typeof value !== 'string') return { text: Array.isArray(value) ? value.length + ' entries' : 'Present' }
  if (!value.length) return { text: 'Empty' }
  if (
    ['image', 'raw', 'cover', 'poster'].includes(key) &&
    /^(?:data:image\/(?:png|webp|jpeg);base64,|\/art\/(?:isles|glider|sky|courier)\.webp$)/.test(value)
  )
    return { text: 'Image', picture: value }
  if (/^#[0-9a-f]{6}$/i.test(value)) return { text: value, color: value }
  // Never dump code, model geometry or embedded files into the review.
  if (['code', 'geometry', 'audio'].includes(key) || /^data:/.test(value)) {
    const id = digest({}, () => value).split('.')[1]
    return {
      text:
        (key === 'code' ? value.split('\n').length + ' lines' : Math.ceil(value.length / 1024) + ' KB') +
        ' · Revision ' +
        id,
    }
  }
  return { text: value }
}

// Compute this only for the row being inspected. Records come from the
// project validator. Keep large worlds, tile maps and drawings navigable.
export function compareValues(row: Difference, limit = 40) {
  const fields: Compared[] = []
  let more = false
  function visit(a: unknown, b: unknown, key: string, path: string[]) {
    if (a === b || more) return
    if ((container(a) || a == null) && (container(b) || b == null) && (container(a) || container(b))) {
      const left = container(a) ? a : {},
        right = container(b) ? b : {}
      const keys = new Set([...Object.keys(left), ...Object.keys(right)])
      if (keys.size) {
        for (const k of keys) {
          if (more) break
          const x = Object.hasOwn(left, k) ? left[k] : undefined,
            y = Object.hasOwn(right, k) ? right[k] : undefined
          const item = container(x) ? x : container(y) ? y : undefined
          const title = item?.title || item?.name || item?.label
          const label =
            /^\d+$/.test(k) && typeof title === 'string'
              ? fieldLabel(k) + ' · ' + title.slice(0, 50)
              : fieldLabel(k)
          visit(x, y, k, [...path, label])
        }
        return
      }
      if (container(a) && container(b) && Array.isArray(a) === Array.isArray(b)) return
    }
    if (fields.length >= limit) {
      more = true
      return
    }
    fields.push({ name: path.join(' / ') || row.title, tab: valueView(key, a), disk: valueView(key, b) })
  }
  visit(row.values.tab, row.values.disk, '', [])
  return { fields, more }
}
