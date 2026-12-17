import { spreadNotes } from './mergeNotes.ts'
import { gameDataChoices } from './gameMerge.ts'
import type { Project } from '../types.ts'
import { stable } from '../engine/signature.ts'
import { parseProject } from '../ai/backup.ts'
import { refreshSubjects } from '../book/world.ts'
import { preserveReadings } from '../book/watch.ts'
import { gameFields } from '../book/model.ts'

export type Side = 'tab' | 'disk'
export type Choices = Record<string, Side>
export type Difference = {
  key: string
  title: string
  tab: string
  disk: string
  suggested?: Side
  values: { tab: unknown; disk: unknown }
}
const isSide = (v: unknown): v is Side => v === 'disk' || v === 'tab'
const same = (a: unknown, b: unknown) => a === b || stable(a) === stable(b)
type Row = {
  id?: string
  key?: string
  title?: string
  name?: string
  text?: string
  body?: string
  details?: string
  label?: string
  kind?: string
  role?: string
  phase?: string
  notes?: string
  status?: string
  description?: string
  detail?: string
  locked?: boolean
  x?: number
  y?: number
  color?: string
  colors?: string[]
  applied?: boolean
  dismissed?: boolean
}
type Area = Partial<Project>
// Keep runtime sources, data, assets and their identifiers together. Never
// synthesize a blend of two independently edited programs.
const groups = [
  ['Project name', ['name']],
  ['Project brief', ['description']],
  ['Feature guide', ['reviewFeature']],
  ['Appearance', ['theme', 'backdrop', 'cover', 'coverFocus', 'font', 'accent', 'board']],
  ['Art direction', ['artNotes']],
  ['Game palette', ['gamePalette']],
  ['Model and sound library', ['mediaLibrary']],
  ['Game and tools', ['concept', 'activeGameId', 'game', 'cartridges', 'tools', 'toolBindings', 'storyBuild']],
  ['Project tools sidebar', ['toolLayout']],
  ['Player setup', ['players']],
  ['World notes and relationships', ['world']],
  ['Canvas starting point', ['storyStart']],
  ['Codex mode', ['mode']],
] as const satisfies readonly (readonly [string, readonly (keyof Project)[]])[]
const collections = {
  feedback: 'Feedback request',
  cards: 'Canvas card',
  links: 'Canvas link',
  sections: 'Design decision',
  readings: 'Tracked decision',
  references: 'Art reference',
  messages: 'Chat message',
  beats: 'Storyboard beat',
  playtests: 'Playtest',
  checkResults: 'Recorded result',
  tasks: 'Task',
  experiments: 'Experiment',
  editorPlans: 'Editor plan',
} as const satisfies Partial<Record<keyof Project, string>>
type Collection = keyof typeof collections
// Keep the compiler watching for new project fields that need merge rules.
type Accounted = (typeof groups)[number][1][number] | Collection | 'id' | 'log'
const exhaustive: Record<Exclude<keyof Project, Accounted>, never> = {}
const brief = (s: string) =>
  s.length > 180 ? s.slice(0, 179).replace(/\s+/g, ' ').trim() + '…' : s.replace(/\s+/g, ' ').trim()
function describe(p: Area) {
  if (p.game) {
    const active = p.cartridges?.find((c) => c.id === p.activeGameId)
    return [
      p.concept ? 'Concept' : active?.title || p.game.kind,
      active?.systems?.length ? active.systems.length + ' editors' : '',
      (p.cartridges?.filter((c) => c.kind === 'tool').length || 0) + ' custom tools',
    ]
      .filter(Boolean)
      .join(' · ')
  }
  if (p.cover !== undefined)
    return [p.font, p.accent, p.cover ? 'Custom cover' : p.backdrop || p.theme].filter(Boolean).join(' · ')
  if (p.world) return p.world.notes.length + ' notes · ' + p.world.links.length + ' relationships'
  if (p.reviewFeature) return brief(p.reviewFeature.title + ' · ' + p.reviewFeature.intent)
  if (p.mediaLibrary)
    return (p.mediaLibrary.models?.length || 0) + ' models · ' + (p.mediaLibrary.sounds?.length || 0) + ' sounds'
  if (p.toolLayout) return p.toolLayout.pinned.length + ' pinned · ' + p.toolLayout.hidden.length + ' hidden'
  if (p.gamePalette) return Object.values(p.gamePalette).join(' · ')
  const value = Object.values(p)[0]
  return typeof value === 'string'
    ? brief(value) || 'Empty'
    : Array.isArray(value)
      ? value.length + ' entries'
      : value
        ? 'Present'
        : 'Empty'
}

function portion(p: Project, fields: readonly (keyof Project)[]) {
  const value = Object.fromEntries(fields.map((k) => [k, p[k]])) as Area
  // The project title is repeated in the template settings. A rename belongs
  // to the name choice, so it cannot shadow an unrelated gameplay revision.
  if (value.game) value.game = { ...value.game, title: value.game.title === p.name ? '' : value.game.title }
  return value
}
const idOf = (row: Row) => row.id ?? row.key ?? ''
function summary(row: Row | undefined) {
  if (!row) return 'Absent'
  return (
    brief(
      [
        row.role || row.kind,
        row.title || row.name || row.label || row.key,
        row.phase || row.status,
        row.locked ? 'Locked' : '',
        row.applied ? 'Applied' : row.dismissed ? 'Dismissed' : '',
        row.x !== undefined && row.y !== undefined ? 'At ' + Math.round(row.x) + ', ' + Math.round(row.y) : '',
        row.color || row.colors?.join(' '),
        row.text || row.details || row.body || row.notes || row.detail || row.description,
      ]
        .filter(Boolean)
        .join(' · '),
    ) || 'Present'
  )
}
function unique(rows: Row[]) {
  const ids = rows.map(idOf)
  return !ids.includes('') && new Set(ids).size === ids.length
}
function ordered(first: string[], other: string[]) {
  // Keep one side's order and insert new items just before the next shared
  // anchor. Preserve order within every run of additions.
  const known = new Set(first),
    additions = new Map<string, string[]>()
  let run: string[] = []
  for (const id of other) {
    if (!known.has(id)) run.push(id)
    else if (run.length) {
      additions.set(id, run)
      run = []
    }
  }
  return [...first.flatMap((id) => [...(additions.get(id) || []), id]), ...run]
}

export function projectMerge(tab: Project, disk: Project, base?: Project) {
  if (tab.id !== disk.id || (base && base.id !== tab.id)) throw Error('Choose versions of the same project.')
  const differences: Difference[] = []
  const apply: ((p: Project, choices: Choices) => void)[] = []
  function choice<T>(key: string, title: string, a: T, b: T, parent: T | undefined, show: (v: T) => string) {
    if (same(a, b)) return (_: Choices) => b
    const suggested = base ? (same(a, parent) ? 'disk' : same(b, parent) ? 'tab' : undefined) : undefined
    differences.push({ key, title, tab: show(a), disk: show(b), suggested, values: { tab: a, disk: b } })
    return (choices: Choices) => (choices[key] === 'tab' ? a : b)
  }
  for (const [title, fields] of groups) {
    const left = portion(tab, fields),
      right = portion(disk, fields),
      parent = base && portion(base, fields)
    const data =
      fields[0] === 'concept' && !same(left, right) ? gameDataChoices(left, right, parent, choice) : undefined
    const take = data || choice('group/' + fields[0], title, left, right, parent, describe)
    apply.push((p, choices) => Object.assign(p, take(choices)))
  }
  for (const name of Object.keys(collections) as Collection[]) {
    const title = collections[name],
      a: Row[] = tab[name] || [],
      b: Row[] = disk[name] || [],
      prior: Row[] = base?.[name] || []
    if (same(a, b)) continue
    if (!unique(a) || !unique(b) || !unique(prior)) {
      const take = choice('list/' + name, title + ' list', a, b, prior, (items) => items.length + ' entries')
      apply.push((p, c) => Object.assign(p, { [name]: take(c) }))
      continue
    }
    const lookup = (rows: Row[]) => new Map(rows.map((row) => [idOf(row), row]))
    const left = lookup(a),
      right = lookup(b),
      old = lookup(prior)
    const shared = (id: string) => left.has(id) && right.has(id)
    const one = a.map(idOf),
      two = b.map(idOf)
    const leftOrder = one.filter(shared),
      rightOrder = two.filter(shared)
    const sequence = choice(
      'order/' + name,
      title + ' order',
      leftOrder,
      rightOrder,
      prior.map(idOf).filter(shared),
      (keys) => brief(keys.map((k) => summary(left.get(k))).join(' → ')),
    )
    const items = new Map<string, (c: Choices) => Row | undefined>()
    for (const id of new Set([...two, ...one])) {
      const l = left.get(id),
        r = right.get(id)
      const label = l?.title || r?.title || l?.name || r?.name || l?.label || r?.label || old.get(id)?.title
      items.set(
        id,
        choice(name + '/' + id, title + (label ? ' · ' + brief(label) : ''), l, r, old.get(id), summary),
      )
    }
    apply.push((p, c) => {
      const keys = sequence(c) === leftOrder ? ordered(one, two) : ordered(two, one)
      const rows = keys.map((k) => items.get(k)!(c)).filter(Boolean)
      Object.assign(p, { [name]: rows.length || (tab[name] && disk[name]) ? rows : undefined })
    })
  }
  const initial: Choices = Object.fromEntries(
    differences.flatMap((d) => (d.suggested ? [[d.key, d.suggested]] : [])),
  )
  function assemble(choices: Choices, time: number, separate?: string[]) {
    if (
      !choices ||
      typeof choices !== 'object' ||
      Array.isArray(choices) ||
      Object.keys(choices).length !== differences.length ||
      differences.some((d) => !Object.hasOwn(choices, d.key) || !isSide(choices[d.key]))
    )
      throw Error('Choose one version of every conflicting item.')
    const next: Project = { ...exhaustive, ...disk }
    for (const edit of apply) edit(next, choices)
    if (separate !== undefined) {
      if (
        !Array.isArray(separate) ||
        separate.length > next.cards.length ||
        separate.some((v) => typeof v !== 'string')
      )
        throw Error('Review the canvas placement again.')
      next.cards = spreadNotes(next.cards, tab.cards, disk.cards, new Set(separate)).cards
    }
    next.game = { ...next.game, title: next.game.title || next.name }
    const entries = new Map([...disk.log, ...tab.log].map((entry) => [stable(entry), entry]))
    next.log = [
      { at: time, reason: 'Combined workspace edits' },
      ...[...entries.values()].sort((a, b) => b.at - a.at).slice(0, 249),
    ]
    if (next.readings || next.sections.some((s) => s.factKeys?.length || s.cardIds?.length)) {
      // Carry each decision's last review forward so changes on the other side
      // remain visible in Design review.
      next.readings = preserveReadings(next, next, gameFields)
    }
    if (next.world) next.world = refreshSubjects(next)
    return parseProject(JSON.stringify(next))
  }
  return { differences, initial, assemble }
}
