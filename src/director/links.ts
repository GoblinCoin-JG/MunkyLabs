import type { Cartridge } from '../engine/cartridge/guide.ts'
import type { ScreenTarget } from '../engine/cartridge/targets.ts'
import type { WorldIndex } from '../book/world.ts'
import { valueKey, worldKey } from '../book/world.ts'
import { missionKey } from './mission.ts'
import type { Beat } from './types.ts'

export type ScreenLink = { entry: string; label: string; cell?: { row: number; column: number } }
export type Pin = { x: number; y: number; area?: ScreenTarget; link?: ScreenLink }

// The guest may point to a data entry, but cannot supply a navigation
// address. Convert indices to stable IDs at capture time, before a reorder.
export function screenLink(game: Cartridge | undefined, area?: ScreenTarget): ScreenLink | undefined {
  if (!area?.system || !game) return
  const system = game.systems?.find((s) => s.key === area.system)
  if (!system) return
  const { field, row, column } = area
  const base = { entry: worldKey('system', game.id, system.key), label: system.title }
  if (field !== undefined) {
    if (system.kind !== 'fields') return
    const f = system.fields.find((v) => v.key === field)
    if (f) return { entry: worldKey('field', game.id, system.key, field), label: system.title + ' · ' + f.label }
    return
  }
  if (row === undefined) return base
  if (system.kind === 'grid') {
    if (column === undefined || !system.value[row]?.[column]) return
    return {
      ...base,
      cell: { row, column },
      label: system.title + ' · Column ' + (column + 1) + ', row ' + (row + 1),
    }
  }
  if (column !== undefined || system.kind === 'fields') return
  const item = system.value[row]
  if (!item) return
  const label =
    system.title + ' · ' + String(item.label || item.name || item.title || item.id || 'Row ' + (row + 1))
  if (system.kind === 'scene' || system.kind === 'stage')
    return { entry: worldKey('object', game.id, system.key, String(item.id)), label }
  const keys = system.value.map((r) => valueKey(r, system.key === missionKey))
  const id = keys[row]
  if (!id || keys.indexOf(id) !== keys.lastIndexOf(id)) return base
  return { entry: worldKey('row', game.id, system.key, id), label }
}

export function resolveScreen(game: Cartridge | undefined, subject: Beat['subject'], world: WorldIndex) {
  const pin = subject?.screen
  if (!pin?.entry || !game || game.id !== subject?.game) return
  const item = world.items.get(pin.entry)
  if (!item?.open || item.ambiguous || item.missing) return
  const [view, key, jump] = item.open
  if (view !== 'tools' || !key?.startsWith('system/')) return
  const system = game.systems?.find((s) => 'system/' + s.key === key)
  if (!system) return
  if (pin.cell) {
    const { row, column } = pin.cell
    if (system.kind !== 'grid' || !system.value[row]?.[column]) return
    return { system, jump: 'cell/' + row + '/' + column }
  }
  return { system, jump }
}

export function describePin(pin: Pin) {
  const { x, y, area, link } = pin
  return [
    (area ? 'Selected 2D target ' + area.id : 'Selected point') +
      ' at pixel ' +
      x +
      ', ' +
      y +
      ' on a 960 × 540 frame.',
    area &&
      'Region from top left (' +
        Math.round(area.x) +
        ', ' +
        Math.round(area.y) +
        '), size ' +
        Math.round(area.w) +
        ' × ' +
        Math.round(area.h) +
        '.',
    link && 'Game data · ' + link.label + '.',
  ]
    .filter(Boolean)
    .join('\n')
}
