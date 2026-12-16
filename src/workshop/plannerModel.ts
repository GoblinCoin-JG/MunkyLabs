import { behaviorFields } from '../engine/cartridge/behavior.ts'
import { acceptsField, type Field, type GameSystem, type Row } from '../engine/cartridge/systems.ts'
import { readPlans } from './plans.ts'

export type Draft = { base?: GameSystem; plan: GameSystem; title: string; description: string }
export const designKey = (id: string) => 'ml-editor-plan-v1/' + id
export function restorePlan(key: string): Draft | undefined {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (
      !value ||
      typeof value.title !== 'string' ||
      value.title.length > 80 ||
      typeof value.description !== 'string' ||
      value.description.length > 240
    )
      return
    const base = value.base && planned(value.base),
      plan = planned(value.plan)
    if (base && base.key !== plan.key) return
    return { base, plan, title: value.title, description: value.description }
  } catch {
    return
  }
}

export type Kind = GameSystem['kind']
export const planKinds: { kind: Kind; title: string; detail: string }[] = [
  { kind: 'table', title: 'Item table', detail: 'Prices, characters or a list of objectives' },
  { kind: 'fields', title: 'Game rules', detail: 'Switches, settings, labels and choices' },
  { kind: 'grid', title: 'Tile map', detail: 'Paint a puzzle board or a world' },
  { kind: 'path', title: 'Travel route', detail: 'Place waypoints with a name and values' },
  { kind: 'behavior', title: 'Behavior graph', detail: 'Link states with timers and events' },
  { kind: 'stage', title: '2D layout', detail: 'Place objects and arrange their layers' },
  { kind: 'scene', title: '3D layout', detail: 'Build a scene using simple shapes' },
]
const nameField: Field = { key: 'name', label: 'Name', type: 'text' }
const count = (key: string, label: string, min = 0, max = 100): Field => ({
  key,
  label,
  type: 'number',
  min,
  max,
  step: 1,
})
const tint = (key: string, label: string): Field => ({ key, label, type: 'color' })
const zone = (label: string) => ({ type: 'choice', key: 'style', label, options: ['Calm', 'Quick'] })
const flag = (key: string, label: string): Field => ({ key, label, type: 'toggle' })
export function newKey(label: string, used: string[], fallback = 'setting') {
  let words =
    label
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .match(/[a-zA-Z0-9]+/g) || []
  const stem = words
    .map((s, i) => (i ? s[0].toUpperCase() + s.slice(1) : s[0].toLowerCase() + s.slice(1)))
    .join('')
    .slice(0, 26)
  const base = /^[A-Za-z]/.test(stem) ? stem : fallback
  let key = base,
    i = 2
  const reserved = ['storyMission', 'storyScenes', 'storyChoices', 'prototype', 'timer']
  while (used.includes(key) || reserved.includes(key) || Object.hasOwn(Object.prototype, key)) key = base + i++
  return key
}
export function planned(value: unknown) {
  const plan = readPlans([value])?.[0]
  if (!plan) throw Error('Check names, ranges and values, or shorten this plan to fit the game data limit.')
  return plan
}
export function starter(kind: Kind, used: string[] = []): GameSystem {
  const title = planKinds.find((k) => k.kind === kind)!.title
  const key = newKey(title, used, kind)
  const head = { title, key, kind }
  switch (kind) {
    case 'fields':
      return planned({
        ...head,
        fields: [
          count('goal', 'Goal', 1, 1000),
          zone('Pace'),
          flag('bonus', 'Bonus round'),
          tint('color', 'Highlight'),
        ],
        value: { goal: 12, style: 'Calm', bonus: true, color: '#e78349' },
      })
    case 'table':
      return planned({
        ...head,
        fields: [nameField, count('value', 'Points'), tint('color', 'Color')],
        value: [
          { name: 'Amber', value: 3, color: '#f4a848' },
          { name: 'Jade', value: 5, color: '#529b87' },
        ],
      })
    case 'path':
      return planned({
        ...head,
        fields: [count('x', 'Position X', 0, 960), count('y', 'Position Y', 0, 540), nameField],
        value: [
          { name: 'Start', x: 150, y: 360 },
          { name: 'Turn', x: 450, y: 132 },
          { name: 'Finish', x: 810, y: 300 },
        ],
      })
    case 'grid':
      return planned({
        ...head,
        tiles: [
          { key: '.', label: 'Ground', color: '#ede5cb' },
          { key: 'W', label: 'Water', color: '#669ec1' },
          { key: 'G', label: 'Grove', color: '#56a083' },
        ],
        value: [
          '.....WW.....',
          '..G..W...G..',
          '.....W......',
          '............',
          '......W.....',
          '...G..W..G..',
          '......W.....',
        ],
      })
    case 'behavior':
      return planned({
        ...head,
        signals: ['Activate', 'Finish'],
        fields: [count('points', 'Points')],
        value: [
          { id: 'waiting', label: 'Waiting', color: '#437e98', event: 'Activate', next: 'active', points: 0 },
          {
            id: 'active',
            label: 'Active',
            color: '#d7794a',
            event: 'Finish',
            next: 'waiting',
            seconds: 5,
            after: 'waiting',
            points: 3,
          },
        ],
      })
    case 'stage':
      return planned({
        ...head,
        roles: ['Platform', 'Reward', 'Backdrop'],
        value: [
          {
            id: 'landing',
            label: 'Landing',
            role: 'Platform',
            x: 480,
            y: 410,
            width: 520,
            height: 46,
            color: '#3d8a81',
          },
          {
            id: 'prize',
            label: 'Crystal',
            role: 'Reward',
            x: 480,
            y: 299,
            width: 58,
            height: 72,
            color: '#ffaf42',
            shape: 'diamond',
          },
        ],
      })
    case 'scene':
      return planned({
        ...head,
        roles: ['Platform', 'Reward', 'Scenery'],
        value: [
          {
            id: 'island',
            label: 'Island',
            role: 'Platform',
            shape: 'cylinder',
            x: 0,
            y: -0.3,
            z: 0,
            width: 6,
            height: 0.6,
            depth: 6,
            color: '#4a9b88',
          },
          {
            id: 'star',
            label: 'Pearl',
            role: 'Reward',
            shape: 'sphere',
            x: 0,
            y: 1,
            z: 0,
            width: 1,
            height: 1,
            depth: 1,
            color: '#ffa944',
          },
        ],
      })
  }
}
export type Configurable = Extract<GameSystem, { kind: 'fields' | 'table' | 'path' | 'behavior' }>
export function customFields(plan: Configurable) {
  return plan.fields.filter((f) =>
    plan.kind === 'behavior'
      ? !behaviorFields.some((b) => b.key === f.key)
      : plan.kind !== 'path' || !['x', 'y'].includes(f.key),
  )
}
export function startingValue(f: Field): Row[string] {
  if (f.type === 'toggle') return false
  if (f.type === 'number') return f.min
  if (f.type === 'choice') return f.options[0]
  return f.type === 'color' ? '#438a81' : ''
}
export function updateField(plan: Configurable, key: string, field?: Field, reset = false) {
  const current = plan.fields.find((f) => f.key === key)
  if (current && !customFields(plan).includes(current)) throw Error('This editor uses that field to operate.')
  if (!current && (!field || field.key !== key)) throw Error('Choose a field to change.')
  if (field && field.key !== key) throw Error('Keep the field connection intact.')
  const label = field?.label.trim().toLowerCase()
  if (field && (!label || plan.fields.some((f) => f.key !== key && f.label.toLowerCase() === label)))
    throw Error('Give this field a distinct name.')
  const fields = plan.fields.flatMap((f) => (f.key !== key ? [f] : field ? [field] : []))
  if (!current && field) fields.push(field)
  if (!fields.length) throw Error('Keep at least one field.')
  function change(row: Row) {
    const next = { ...row }
    if (!field) delete next[key]
    else if (!current || !acceptsField(field, next[key])) {
      if (current && !reset)
        throw Error('Some starting values do not fit. Adjust the field or allow a reset below.')
      next[key] = startingValue(field)
    }
    return next
  }
  const value = plan.kind === 'fields' ? change(plan.value) : plan.value.map(change)
  return planned({ ...plan, fields, value })
}
export function changeNames(
  plan: Extract<GameSystem, { kind: 'scene' | 'stage' | 'behavior' }>,
  old: string | undefined,
  to: string,
) {
  const names = plan.kind === 'behavior' ? plan.signals : plan.roles
  const next = to.trim()
  if (!old && !next) throw Error('Enter a name first.')
  if (next && next !== old && names.some((name) => name.toLowerCase() === next.toLowerCase()))
    throw Error('Use a different name.')
  if (plan.kind === 'behavior' && next === 'timer') throw Error('Timer is reserved. Choose another event name.')
  const list = old ? names.flatMap((v) => (v !== old ? [v] : next ? [next] : [])) : [...names, next]
  if (plan.kind !== 'behavior' && !list.length) throw Error('Keep one role for new objects.')
  const value = plan.value.map((row) => {
    const item: Row = { ...row }
    if (old)
      for (const field of plan.kind === 'behavior' ? ['event', 'alternate'] : ['role']) {
        if (item[field] !== old) continue
        if (!next) throw Error('Change the items using “' + old + '” before removing it.')
        item[field] = next
      }
    return item
  })
  return planned({ ...plan, ...(plan.kind === 'behavior' ? { signals: list } : { roles: list }), value })
}
export type Grid = Extract<GameSystem, { kind: 'grid' }>
export function resizeMap(grid: Grid, width: number, height: number) {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 48 ||
    height > 32
  )
    throw Error('Use 1–48 columns and 1–32 rows.')
  const value = Array.from({ length: height }, (_, y) =>
    (grid.value[y] || '').slice(0, width).padEnd(width, grid.tiles[0].key),
  )
  return planned({ ...grid, value })
}
export function updateTile(grid: Grid, old: string | undefined, label: string, color: string) {
  const name = label.trim()
  const key = old || [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'].find((c) => !grid.tiles.some((t) => t.key === c))!
  const tiles = grid.tiles.filter((t) => t.key !== old)
  if (!name || tiles.some((t) => t.label.toLowerCase() === name.toLowerCase()))
    throw Error('Give each tile a distinct name.')
  const next = { key, label: name, color }
  return planned({ ...grid, tiles: old ? grid.tiles.map((t) => (t.key === old ? next : t)) : [...tiles, next] })
}
