import { stable } from '../engine/signature.ts'
export { stable }
import { windward } from '../model.ts'
import { asset } from '../assets.ts'
import type { Project } from '../types'

export function isDemo(p: Pick<Project, 'id' | 'name'>) {
  return p.id === 'windward' && p.name === 'Windward'
}

const suffix = ' · Browser copy'
export function originalName(name: string) {
  while (name.endsWith(suffix)) name = name.slice(0, -suffix.length)
  return name
}

export function copyName(name: string) {
  return originalName(name) + suffix
}

// Older manifests stored sample art as inline images. Compare actual bytes
// before treating a local URL and an embedded image as the same reference.
const art = new Map<string, Promise<string>>()
async function embedded(path: string) {
  const url = asset(path)
  if (url.startsWith('data:')) return url
  const response = await fetch(path, { redirect: 'error' })
  if (!response.ok) throw Error('Missing sample art.')
  const file = await response.blob()
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

async function sameContent(a: unknown, b: unknown) {
  const left = stable(a),
    right = stable(b)
  if (left === right) return true
  if (!left.includes('data:image/webp;base64,') && !right.includes('data:image/webp;base64,')) return false
  const paths = ['/art/isles.webp', '/art/glider.webp', '/art/courier.webp', '/art/sky.webp']
  const urls = new Map<string, string>()
  for (const path of paths) {
    if (!left.includes(path) && !right.includes(path)) continue
    if (!art.has(path))
      art.set(
        path,
        embedded(path).catch(() => path),
      )
    urls.set(path, await art.get(path)!)
  }
  if (!urls.size) return false
  // Map only image fields. A caption or a line of code mentioning an asset stays literal.
  function normalize(value: string) {
    return JSON.stringify(JSON.parse(value), (key, v) =>
      key === 'image' || key === 'cover' || key === 'raw' ? (urls.get(v) ?? v) : v,
    )
  }
  return normalize(left) === normalize(right)
}

export function sameProject(a: Project, b: Project) {
  return sameContent(a, b)
}

// Only compare across IDs when one side has an automatic recovery suffix.
export async function sameRecovery(a: Project, b: Project) {
  if (a.id === b.id) return sameProject(a, b)
  if (!a.name.endsWith(suffix) && !b.name.endsWith(suffix)) return false
  const strip = (p: Project) => ({
    ...p,
    id: '',
    name: originalName(p.name),
    game: { ...p.game, title: originalName(p.game.title) },
  })
  return sameProject(strip(a), strip(b))
}

// Older versions installed a fresh sample with random IDs and creation time.
// Ignore only those generated values, never just the name or edit count.
export async function untouchedDemo(p: Project) {
  if (
    (p.id !== 'windward' && !p.name.endsWith(suffix)) ||
    originalName(p.name) !== 'Windward' ||
    p.game.title !== p.name ||
    p.log.length !== 1
  )
    return false
  function comparable(project: Project) {
    const ids = new Map(project.cards.map((c, i) => [c.id, String(i)]))
    return {
      ...project,
      id: 'windward',
      name: 'Windward',
      game: { ...project.game, title: 'Windward' },
      log: project.log.map((entry) => ({ ...entry, at: 0 })),
      cards: project.cards.map((c, i) => ({ ...c, id: String(i) })),
      storyStart: project.storyStart ? ids.get(project.storyStart) : undefined,
      links: project.links.map((l, i) => ({
        ...l,
        id: String(i),
        from: ids.get(l.from),
        to: ids.get(l.to),
        requires: l.requires ? ids.get(l.requires) : undefined,
      })),
      sections: project.sections.map((s, i) => ({
        ...s,
        id: String(i),
        cardIds: s.cardIds?.map((id) => ids.get(id)),
      })),
      beats: project.beats.map((b, i) => ({ ...b, id: String(i) })),
    }
  }
  return sameContent(comparable(p), comparable(windward()))
}
