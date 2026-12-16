import { readModels, readSounds, type Media } from '../engine/cartridge/media.ts'
import { readAssets } from '../engine/cartridge/assets.ts'
import type { Cartridge } from '../engine/cartridge/guide.ts'
import { systemVersion } from '../book/watch.ts'

export type Selection = { assets?: Cartridge['assets']; media?: Media }
export type Staging = Selection & { target: string; source: string }
export const retention = 7 * 86400000
export const selectionTime = (id: string) => (/^\d+\/[\w-]+$/.test(id) ? Number(id.split('/')[0]) : 0)
export const validPointer = (id: string) => selectionTime(id) >= Date.now() - retention
export function stagingTarget(projectId: string, toolId?: string, gameId?: string) {
  return 'ml-staged-v1/' + JSON.stringify([projectId, toolId ? 'tool' : 'game', toolId || gameId || 'first'])
}
// A changed prompt, camera or score leaves the staged assets useful. Replacing
// artwork in a saved version must never overwrite it on a later request.
export function mediaVersion(game?: Pick<Cartridge, 'models' | 'sounds' | 'assets'>) {
  return systemVersion({ assets: game?.assets || [], sounds: game?.sounds || [], models: game?.models || [] })
}
export function includesSelection(source: Pick<Cartridge, 'models' | 'sounds' | 'assets'>, selection: Selection) {
  const { assets, media } = selection
  return (
    mediaVersion(source) ===
    mediaVersion({
      assets: assets ?? source.assets,
      models: media ? media.models : source.models,
      sounds: media ? media.sounds : source.sounds,
    })
  )
}
export function readStaging(raw: unknown, target: string): Staging | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
  const row = raw as Staging
  if (
    row.target !== target ||
    typeof row.source !== 'string' ||
    !/^\d+\.[a-z0-9]+\.[a-z0-9]+$/.test(row.source) ||
    row.source.length > 64
  )
    return
  const clean: Staging = { target, source: row.source }
  if (row.assets !== undefined) {
    const assets = readAssets(row.assets)
    if (!assets) return
    clean.assets = assets
  }
  if (row.media !== undefined) {
    if (!row.media || typeof row.media !== 'object' || Array.isArray(row.media)) return
    const { models, sounds } = row.media
    clean.media = {}
    if (models !== undefined) {
      const list = readModels(models)
      if (!list) return
      clean.media.models = list
    }
    if (sounds !== undefined) {
      const list = readSounds(sounds)
      if (!list) return
      clean.media.sounds = list
    }
  }
  if (clean.assets || clean.media) return clean
}
