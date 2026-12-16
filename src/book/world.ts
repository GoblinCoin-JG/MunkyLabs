import { studioSubjects, worldKey as key } from './worldSources.ts'
import { transitions } from '../engine/cartridge/behavior.ts'
import type { Project, View } from '../types.ts'
import { currentGame } from '../model.ts'
import { missionKey, dependsOn } from '../director/mission.ts'
import { systemSummary, type Row } from '../engine/cartridge/systems.ts'

export type Subject = { id: string; title: string }
export type WorldNote = Subject & { kind: string; body: string; picture?: Subject }
export type Relationship = { from: Subject; label: string; to: Subject }
export type World = { notes: WorldNote[]; links: Relationship[] }
export const worldNotes = 300
export const worldLinks = 1200
export const emptyWorld: World = { notes: [], links: [] }
export const own = (id: string) => id.startsWith('own/')
export type Item = Subject & {
  kind: string
  summary: string
  group?: string
  picture?: string
  color?: string
  note?: WorldNote
  missing?: boolean
  ambiguous?: boolean
  destination?: { kind: 'check' | 'experiment' | 'tool'; id: string }
  open?: [View, string?, string?]
}
export type Edge = { from: string; label: string; to: string; custom?: number }
export const worldKey = key
const titleOf = (text: string) => text.trim().slice(0, 180) || 'Untitled'
export const subject = (item: Subject) => ({ id: item.id, title: titleOf(item.title) })
const tidy = (value: Row[string]) => (typeof value === 'boolean' ? (value ? 'On' : 'Off') : String(value))
export const valueKey = (r: Row, mission: boolean) => {
  const fields = mission ? ['beat'] : ['id', 'key', 'name', 'label', 'title']
  for (const field of fields) {
    if ((typeof r[field] === 'string' && String(r[field]).trim()) || typeof r[field] === 'number')
      return key(field, r[field] as string | number)
  }
}

// Rebuild live subjects on demand. Persist only the author's additions and
// explicit connections. Never bind lore to the position of a row after a sort.
export function worldIndex(project: Project) {
  const world = project.world || emptyWorld
  const game = currentGame(project)
  const items = new Map<string, Item>()
  const edges: Edge[] = []
  const add = (item: Item) => items.set(item.id, { ...item, title: titleOf(item.title) })
  const link = (from: string, label: string, to: string) => {
    if (from !== to && items.has(from) && items.has(to)) edges.push({ from, label, to })
  }
  const objects = new Map<string, string[]>()
  const facts = new Map<string, string>()
  const rows = new Map<Row, string>()
  if (game) {
    for (const sprite of game.assets || [])
      add({
        id: key('sprite', game.id, sprite.key),
        kind: 'Sprite',
        title: sprite.title,
        summary: sprite.key,
        picture: sprite.image,
      })
    for (const asset of [...(game.models || []), ...(game.sounds || [])]) {
      const kind = 'geometry' in asset ? 'model' : 'sound'
      const id = key(kind, game.id, asset.key)
      facts.set(kind + '/' + game.id + '/' + asset.key, id)
      add({
        id,
        kind: kind === 'model' ? 'Model' : 'Sound',
        title: asset.title,
        summary: asset.key,
        color: 'color' in asset ? asset.color : undefined,
      })
    }
    for (const system of game.systems || []) {
      const id = key('system', game.id, system.key)
      const address = 'system/' + game.id + '/' + system.key
      const tool = 'system/' + system.key
      facts.set(address, id)
      add({
        id,
        kind: 'Game data',
        title: system.title,
        summary: [systemSummary(system), system.description].filter(Boolean).join(' · '),
        open: ['tools', tool],
      })
      if (system.kind === 'fields') {
        for (const field of system.fields) {
          const item = key('field', game.id, system.key, field.key)
          facts.set('field/' + game.id + '/' + system.key + '/' + field.key, item)
          add({
            id: item,
            title: field.label,
            kind: 'Rule',
            summary: tidy(system.value[field.key]),
            group: system.title,
            open: ['tools', tool, 'field/' + field.key],
          })
          link(id, 'Contains', item)
        }
        continue
      }
      if (system.kind === 'grid') {
        for (const t of system.tiles) {
          const item = key('tile', game.id, system.key, t.key)
          const count = system.value.reduce((n, row) => n + Array.from(row).filter((v) => v === t.key).length, 0)
          add({
            id: item,
            title: t.label,
            kind: 'Tile',
            summary: count + ' cells',
            group: system.title,
            color: t.color,
            open: ['tools', tool],
          })
          link(id, 'Contains', item)
        }
        continue
      }
      const scene = system.kind === 'scene' || system.kind === 'stage'
      const mission = system.key === missionKey
      const keys = system.value.map((r) => valueKey(r, mission))
      system.value.forEach((r, i) => {
        const k = keys[i]
        const ambiguous = !k || keys.indexOf(k) !== keys.lastIndexOf(k)
        const item = scene
          ? key('object', game.id, system.key, String(r.id))
          : key('row', game.id, system.key, ambiguous ? i : k)
        const title = String(r.label || r.name || r.title || r.objective || r.id || 'Row ' + (i + 1))
        const detail = system.fields
          .filter((f) => f.key !== 'beat' && tidy(r[f.key]) !== title && r[f.key] !== '')
          .map((f) => f.label + ' ' + tidy(r[f.key]))
          .join(' · ')
        add({
          id: item,
          title,
          group: system.title,
          summary: detail,
          ambiguous,
          kind:
            system.kind === 'behavior'
              ? 'Behavior state'
              : system.kind === 'stage'
                ? '2D object'
                : scene
                  ? 'Scene object'
                  : mission
                    ? 'Mission step'
                    : system.kind === 'path'
                      ? 'Waypoint'
                      : 'Table row',
          color: typeof r.color === 'string' && /^#[a-f\d]{6}$/i.test(r.color) ? r.color : undefined,
          open: ['tools', tool, scene || system.kind === 'behavior' ? String(r.id) : 'row/' + i],
        })
        rows.set(r, item)
        link(id, 'Contains', item)
        if (scene) {
          const name = system.kind === 'stage' ? system.key + '/' + r.id : String(r.id)
          objects.set(name, [...(objects.get(name) || []), item])
          if (system.kind === 'stage') link(item, 'Uses artwork', key('sprite', game.id, String(r.shape)))
          else link(item, 'Uses model', key('model', game.id, String(r.shape)))
        }
      })
      if (system.kind === 'behavior') {
        const state = (id: string) => key('row', game.id, system.key, key('id', id))
        for (const row of system.value)
          for (const edge of transitions(row)) {
            link(state(row.id), edge.event ? 'On ' + edge.event : 'After ' + edge.delay + ' s', state(edge.to))
          }
      }
    }
  }
  for (const card of project.cards) {
    add({
      id: key('card', card.id),
      kind: 'Canvas',
      title: card.title || card.kind,
      picture: card.image,
      summary: card.kind === 'drawing' ? 'Drawing' : card.text || card.colors?.join(' · ') || card.kind,
      open: ['canvas', undefined, card.id],
    })
  }
  for (const edge of project.links)
    link(
      key('card', edge.from),
      edge.skip ? 'Connects to' : edge.label?.trim() || 'Connects to',
      key('card', edge.to),
    )
  for (const ref of project.references || [])
    add({
      id: key('art', ref.id),
      kind: 'Artwork',
      title: ref.title,
      picture: ref.image,
      summary: ref.colors.join(' · '),
      open: ['art', undefined, ref.id],
    })
  for (const section of project.sections) {
    const id = key('section', section.id)
    add({
      id,
      kind: 'Decision',
      title: section.title,
      summary: section.body,
      group: section.locked ? 'Locked' : section.status,
      open: ['doc', undefined, section.id],
    })
    for (const ref of section.cardIds || []) link(id, 'References', key('card', ref))
  }
  const steps = project.beats.filter((b) => b.objective)
  for (const b of project.beats) {
    const id = key('beat', b.id)
    add({
      id,
      kind: 'Storyboard',
      title: b.title,
      summary: [b.objective?.goal, b.objective?.trigger, b.objective?.outcome, b.notes]
        .filter(Boolean)
        .join(' · '),
      picture: b.image,
      open: ['storyboard', undefined, b.id],
    })
    if (!game) continue
    link(id, 'Plans', key('row', game.id, missionKey, key('beat', b.id)))
    const shot = b.subject?.game === game.id ? b.subject : undefined
    if (shot?.screen?.entry) link(id, 'Captured', shot.screen.entry)
    if (shot?.layout) link(id, 'Captured', key('object', game.id, shot.layout, shot.object))
    const target = b.objective?.target
    if (!target || (b.subject && !shot)) continue
    if (shot?.screen && shot.object === target) {
      if (shot.screen.entry) link(id, 'Targets', shot.screen.entry)
      continue
    }
    const candidates = objects.get(target)
    if (shot?.layout && shot.object === target) link(id, 'Targets', key('object', game.id, shot.layout, target))
    else if (candidates?.length === 1) link(id, 'Targets', candidates[0])
  }
  for (const [i, beat] of steps.entries()) {
    for (const parent of dependsOn(steps, i))
      link(
        key('beat', parent),
        beat.objective?.unlock?.mode === 'any' ? 'Can unlock' : 'Required for',
        key('beat', beat.id),
      )
  }
  studioSubjects(project, { add, link, facts, rows })
  function ensure(ref: Subject) {
    if (!items.has(ref.id))
      add({
        ...subject(ref),
        kind: 'Unavailable',
        summary:
          'The original subject is no longer available. Reconnect its notes and links or restore an earlier version.',
        missing: true,
      })
    return items.get(ref.id)!
  }
  for (const note of world.notes) {
    if (own(note.id)) add({ ...subject(note), kind: note.kind, summary: '' })
    const item = ensure(note)
    item.note = note
  }
  const covers = new Map<string, string>()
  for (const note of world.notes)
    if (note.picture) {
      const pic = ensure(note.picture)
      if (pic.picture) covers.set(note.id, pic.picture)
      link(note.id, 'Illustrated by', pic.id)
    }
  for (const [index, rel] of world.links.entries()) {
    const from = ensure(rel.from),
      to = ensure(rel.to)
    edges.push({ from: from.id, to: to.id, label: rel.label, custom: index })
  }
  const missing = [...items.values()].filter((item) => item.missing)
  const authored = world.notes.map((note) => items.get(note.id)!)
  const all = [...new Set([...authored, ...items.values()])]
  return { items, edges, missing, all, covers }
}
export type WorldIndex = ReturnType<typeof worldIndex>
export const sameRelationship = (a: Relationship, b: Relationship) =>
  a.from.id === b.from.id && a.to.id === b.to.id && a.label.trim().toLowerCase() === b.label.trim().toLowerCase()

export function addRelationship(world: World, from: Subject, label: string, to: Subject): World {
  const edge = { from: subject(from), label: label.trim(), to: subject(to) }
  if (from.id === to.id || !edge.label || edge.label.length > 72)
    throw Error('Choose two different subjects and describe their relationship.')
  if (world.links.some((l) => sameRelationship(edge, l))) throw Error('That relationship already exists.')
  if (world.links.length >= worldLinks) throw Error('This guide already has ' + worldLinks + ' relationships.')
  return { ...world, links: [...world.links, edge] }
}
export function reconnect(world: World, old: string, next: Item): World {
  if (old === next.id || next.missing || next.ambiguous)
    throw Error('Choose an available subject with a unique name or ID.')
  if (world.notes.some((n) => n.id === old) && world.notes.some((n) => n.id === next.id))
    throw Error('That subject already has a note. Choose a different subject to avoid overwriting it.')
  const target = (ref: Subject) => (ref.id === old ? subject(next) : ref)
  const notes = world.notes.map((n) => {
    if (n.picture?.id === old && !next.picture)
      throw Error('Choose a subject with an image to replace the illustration.')
    const note = { ...n, ...target(n), picture: n.picture ? target(n.picture) : undefined }
    if (note.id === note.picture?.id) throw Error('An entry cannot illustrate itself.')
    return note
  })
  const links: Relationship[] = []
  for (const rel of world.links) {
    const current = { ...rel, from: target(rel.from), to: target(rel.to) }
    if (current.from.id === current.to.id || links.some((l) => sameRelationship(l, current)))
      throw Error('That would duplicate a relationship or link an entry to itself. Choose another subject.')
    links.push(current)
  }
  return { notes, links }
}
export function worldDescription(project: Project, index = worldIndex(project)) {
  const lines: string[] = []
  for (const item of index.missing) lines.push('Missing subject · ' + item.title)
  for (const link of project.world?.links || []) {
    const from = index.items.get(link.from.id)!
    const to = index.items.get(link.to.id)!
    lines.push(
      [from.title, link.label, to.title].join(' → ') + (from.missing || to.missing ? ' (needs review)' : ''),
    )
  }
  for (const note of project.world?.notes || []) {
    const item = index.items.get(note.id)!
    const picture = note.picture && index.items.get(note.picture.id)
    lines.push(
      item.title +
        ' · ' +
        (item.missing ? note.kind : item.kind) +
        (note.body ? ' — ' + note.body : '') +
        (picture ? ' · Illustrated by ' + picture.title : ''),
    )
  }
  return lines
}

// Keep a readable last known name when a later edit removes a live subject.
export function refreshSubjects(p: Project) {
  const world = p.world
  if (!world) return
  const guide = worldIndex(p)
  let changed = false
  const ref = (prior: Subject) => {
    const next = guide.items.get(prior.id)
    if (!next || next.missing || next.title === prior.title) return prior
    changed = true
    return subject(next)
  }
  const notes = world.notes.map((note) => ({
    ...note,
    title: ref(note).title,
    ...(note.picture ? { picture: ref(note.picture) } : {}),
  }))
  const links = world.links.map((edge) => ({ ...edge, from: ref(edge.from), to: ref(edge.to) }))
  return changed ? { notes, links } : world
}
