import { paintSprite, type Sprite } from './sheets.ts'
import type { StageItem } from './systems.ts'
import type { ScreenTarget } from './targets.ts'

export type Stages = Map<string, StageItem[]>
export const radians = (degrees: number) => (degrees * Math.PI) / 180
export function localPoint(item: StageItem, x: number, y: number) {
  const cos = Math.cos(radians(item.rotation)),
    sin = Math.sin(radians(item.rotation))
  return { x: (x - item.x) * cos + (y - item.y) * sin, y: (y - item.y) * cos - (x - item.x) * sin }
}
export function inside(item: StageItem, x: number, y: number) {
  const p = localPoint(item, x, y)
  const u = Math.abs((2 * p.x) / item.width),
    v = Math.abs((2 * p.y) / item.height)
  return item.shape === 'oval' ? u * u + v * v <= 1 : item.shape === 'diamond' ? u + v <= 1 : u <= 1 && v <= 1
}
export function stageTarget(key: string, row: number, item: StageItem): ScreenTarget {
  const cos = Math.abs(Math.cos(radians(item.rotation))),
    sin = Math.abs(Math.sin(radians(item.rotation)))
  const w = cos * item.width + sin * item.height,
    h = sin * item.width + cos * item.height
  return { id: key + '/' + item.id, x: item.x - w / 2, y: item.y - h / 2, w, h, system: key, row }
}

// Both the native editor and the game use these exact drawing operations.
// Only checked local rows reach this code. Game code can request a layout
// by its key and omit individual objects, never provide arbitrary sources.
export function drawStage(
  g: CanvasRenderingContext2D,
  key: string,
  items: StageItem[],
  images: ReadonlyMap<string, Sprite>,
  budget: number,
  skip: unknown = [],
  targets?: ScreenTarget[],
  time = 0,
) {
  if (!Array.isArray(skip) || skip.length > 64 || skip.some((id) => typeof id !== 'string' || id.length > 40))
    throw Error('Hide up to 64 object IDs in a 2D layout.')
  const hidden = new Set(skip)
  for (const [index, item] of items.entries()) {
    if (hidden.has(item.id)) continue
    const { x, y, width, height, shape, color, rotation, opacity } = item
    const art = shape.startsWith('art')
    const image = art && images.get(shape)
    if (art && !image)
      throw Error('The 2D layout needs ' + shape + '. Assign the image or choose a different appearance.')
    if (art) {
      budget -= width * height
      if (budget < 0) throw Error('Too much overlapping sprite artwork in the 2D layout.')
    }
    g.save()
    g.translate(x, y)
    g.rotate(radians(rotation))
    g.globalAlpha = opacity / 100
    g.fillStyle = color
    const w = width / 2,
      h = height / 2
    if (image) paintSprite(g, image, width, height, time, item.clip)
    else if (shape === 'rect') g.fillRect(-w, -h, width, height)
    else {
      g.beginPath()
      if (shape === 'oval') g.ellipse(0, 0, w, h, 0, 0, Math.PI * 2)
      else {
        g.moveTo(0, -h)
        g.lineTo(w, 0)
        g.lineTo(0, h)
        g.lineTo(-w, 0)
        g.closePath()
      }
      g.fill()
    }
    g.restore()
    targets?.push(stageTarget(key, index, item))
  }
  return budget
}
