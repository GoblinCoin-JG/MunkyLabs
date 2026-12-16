import { pickObject } from './scene.ts'
import { inside, type Stages } from './stage.ts'
import type { CartridgeScene } from './guide.ts'
import type { ScreenTarget } from './targets.ts'

export type Hit = { id: string; system?: string; row?: number; column?: number; field?: string }

// Evaluate a press against the scene the player actually saw. Keep only
// stable identification and edit links. Geometry never goes to guest code.
export function hitAt(
  x: number,
  y: number,
  scene: CartridgeScene | undefined,
  targets: ScreenTarget[],
  stages: Stages,
): Hit | undefined {
  if (!(x >= 0 && x < 960 && y >= 0 && y < 540)) return
  if (scene) {
    const obj = pickObject(scene, x, y)
    return obj ? { id: obj.id, ...(obj.system ? { system: obj.system } : {}) } : undefined
  }
  for (let i = targets.length - 1; i >= 0; --i) {
    const area = targets[i]
    if (x < area.x || y < area.y || x >= area.x + area.w || y >= area.y + area.h) continue
    const { id, system, row, column, field } = area
    const layer = system && row !== undefined && stages.get(system)?.[row]
    if (layer && id === system + '/' + layer.id) {
      if (!inside(layer, x, y)) continue
      return { id: layer.id, system, row }
    }
    return {
      id,
      ...(system && { system }),
      ...(row !== undefined && { row }),
      ...(column !== undefined && { column }),
      ...(field && { field }),
    }
  }
}
