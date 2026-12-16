import { levelNames } from '../engine/levels.ts'
import type { Project, Section, WatchedValue } from '../types.ts'
import { digest, systemVersion } from '../engine/signature.ts'
export { systemVersion }
import { currentGame } from '../model.ts'

type Fact = { id: string; label: string; value: string }
function short(value: string) {
  return value.length > 200 ? value.slice(0, 199) + '…' : value
}
export function follow(project: Project, facts: Fact[]) {
  const game = currentGame(project)
  const sources = new Map<string, () => string>()
  if (game) {
    for (const s of game.systems || []) sources.set('system/' + game.id + '/' + s.key, () => systemVersion(s))
    for (const a of game.assets || []) sources.set('art/' + game.id + '/' + a.key, () => systemVersion(a))
    for (const c of project.playtests || [])
      if (c.gameId === game.id) sources.set('check/' + game.id + '/' + c.id, () => systemVersion(c))
    for (const m of game.models || [])
      sources.set('model/' + game.id + '/' + m.key, () => digest(m, () => m.geometry))
    for (const clip of game.sounds || [])
      sources.set('sound/' + game.id + '/' + clip.key, () => digest(clip, () => clip.audio))
  }
  if (!game && !project.concept && project.game.level?.kind === project.game.kind) {
    const level = project.game.level
    sources.set(levelNames[level.kind], () => systemVersion(level))
  }
  const readings = new Map(project.readings?.map((r) => [r.id, r.values]))
  const cards = new Map(project.cards.map((c) => [c.id, c]))
  return (section: Section) => {
    const links: WatchedValue[] = []
    const missing: string[] = []
    const tracked = !!section.locked || section.status !== 'Proposed'
    const prior = new Map(readings.get(section.id)?.map((f) => [f.key, f]))
    for (const id of new Set(section.factKeys)) {
      const f = facts.find((x) => x.id === id) || facts.find((x) => x.label === id)
      const key = 'fact/' + id
      if (!f) {
        missing.push((prior.get(key)?.label || short(id)) + ' · Game value unavailable')
        continue
      }
      links.push({ key, label: short(f.label), value: short(f.value), signature: sources.get(f.id)?.() || '' })
    }
    for (const id of new Set(section.cardIds)) {
      const card = cards.get(id),
        key = 'card/' + id
      if (!card) {
        missing.push((prior.get(key)?.label || 'Reference') + ' · Canvas item removed')
        continue
      }
      links.push({
        key,
        label: short(card.title || 'Canvas item'),
        value: short(card.text || card.colors?.join(' ') || card.kind),
        signature: digest(card, () => JSON.stringify([card.title, card.text, card.image, card.colors])),
      })
    }
    const changed: string[] = []
    for (const link of links) {
      const before = prior.get(link.key)
      if (!tracked || !before) continue
      if (before.value !== link.value) changed.push(link.label + ' · ' + before.value + ' → ' + link.value)
      else if (before.label !== link.label) changed.push(before.label + ' → ' + link.label)
      else if (before.signature !== link.signature) changed.push(link.label + ' · Content changed')
    }
    return { links, changed, missing, tracked }
  }
}

// Take the first reading when a link is approved, implemented, verified or
// locked. An older workspace can acquire its first reading before its next edit.
export function preserveReadings(previous: Project, next: Project, fields: (p: Project) => Fact[]) {
  if (!next.sections.some((s) => s.cardIds?.length || s.factKeys?.length)) return
  const prior = new Map(previous.sections.map((s) => [s.id, s]))
  const readings = new Map(previous.readings?.map((r) => [r.id, r.values]))
  const before = follow(previous, fields(previous)),
    after = follow(next, fields(next))
  const result: NonNullable<Project['readings']> = []
  for (const s of next.sections) {
    if ((!s.locked && s.status === 'Proposed') || (!s.factKeys?.length && !s.cardIds?.length)) continue
    const existing = prior.get(s.id)
    const initial =
      readings.get(s.id) ||
      (existing && (existing.locked || existing.status !== 'Proposed') ? before(existing).links : [])
    const values = new Map(initial.map((r) => [r.key, r]))
    const keys = new Set([
      ...(s.factKeys || []).map((k) => 'fact/' + k),
      ...(s.cardIds || []).map((k) => 'card/' + k),
    ])
    for (const link of after(s).links) if (!values.has(link.key)) values.set(link.key, link)
    const active = [...values.values()].filter((r) => keys.has(r.key))
    if (active.length) result.push({ id: s.id, values: active })
  }
  return result.length ? result : undefined
}
