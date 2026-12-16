import type { SpriteSheet } from '../engine/cartridge/sheets'
import type { Project } from '../types'

export function gallery(p: Project, owner?: string, includeClips = false) {
  const seen = new Map<string, Set<string>>()
  const options = [
    ...(p.references || []),
    ...p.cards,
    ...p.beats,
    { title: p.name + ' cover', image: p.cover },
    ...(p.cartridges
      ?.filter((c) => c.id !== owner)
      .flatMap((c) => c.assets?.map((art) => ({ ...art, source: c.title })) ?? []) ?? []),
  ]
  return options.flatMap((entry) => {
    const { title, image } = entry
    const sheet: SpriteSheet | undefined = includeClips && 'sheet' in entry ? entry.sheet : undefined
    const variant = sheet ? JSON.stringify(sheet) : ''
    if (
      !image ||
      seen.get(image)?.has(variant) ||
      !/^(data:image\/(?:png|jpeg|webp);base64,|\/art\/[a-z0-9-]+\.(?:png|webp|jpe?g)$)/i.test(image)
    )
      return []
    const variants = seen.get(image) ?? new Set<string>()
    variants.add(variant)
    seen.set(image, variants)
    return [{ sheet, title: title || 'Project image', image, from: 'source' in entry ? String(entry.source) : '' }]
  })
}
