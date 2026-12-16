import type { Project } from '../types.ts'
import {
  maxBankSeconds,
  soundRate,
  seconds,
  type Media,
  type ModelAsset,
  type SoundAsset,
} from '../engine/cartridge/media.ts'

export type Item = ModelAsset | SoundAsset
export type Mode = 'models' | 'sounds'
export const isModel = (a: Item): a is ModelAsset => 'geometry' in a
export function all(media: Media): Item[] {
  return [...(media.models ?? []), ...(media.sounds ?? [])]
}
export function firstAvailable(mode: Mode, items: Item[]) {
  for (let i = 1; i <= (mode === 'models' ? 4 : 6); i++) {
    const key = (mode === 'models' ? 'model' : 'sound') + i
    if (!items.some((a) => a.key === key)) return key
  }
}
export function same(a: Item, b?: Item) {
  return (
    !!b &&
    a.key === b.key &&
    a.title.trim() === b.title &&
    (isModel(a)
      ? isModel(b) && a.color === b.color && a.geometry === b.geometry
      : !isModel(b) && a.gain === b.gain && a.audio === b.audio)
  )
}

export type Option = { item: Item; from: string; source: string }
export function projectMedia(project: Project, owner?: string): Option[] {
  const result: Option[] = []
  const add = (media: Media, from: string, source: string) => {
    for (const item of all(media)) result.push({ item, from, source: source + '/' + item.key })
  }
  if (owner !== 'library' && project.mediaLibrary) add(project.mediaLibrary, 'Project library', 'library')
  for (const c of project.cartridges ?? []) {
    if (owner === 'build/' + c.id) continue
    add(c, (c.kind === 'tool' ? 'Tool' : 'Game') + ' · ' + c.title, 'build/' + c.id)
  }
  return result
}

// Keep the destination's key so existing source and scene references keep working.
// No shared mutable records or live dependencies between games, tools and library.
export function reuse(list: Item[], item: Item, replace?: string) {
  const model = isModel(item)
  const key = replace || firstAvailable(model ? 'models' : 'sounds', list)
  if (!key) throw Error('No free slots. Pick a file to replace or remove one first.')
  const previous = list.find((a) => a.key === key)
  if (replace && (!previous || isModel(previous) !== model)) throw Error('Choose a matching file to replace.')
  const copy = { ...item, key }
  if (same(copy, previous)) throw Error('That file already has these settings.')
  const next = replace ? list.map((a) => (a.key === replace ? copy : a)) : [...list, copy]
  const length = next.reduce((sum, a) => sum + (isModel(a) ? 0 : Math.round(seconds(a.audio) * soundRate)), 0)
  if (length > maxBankSeconds * soundRate) throw Error('Choose clips totaling up to 90 seconds.')
  return { next, key }
}
