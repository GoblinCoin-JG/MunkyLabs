import type { Cartridge } from '../engine/cartridge/guide.ts'
import type { Layout } from '../engine/cartridge/motion.ts'
import { readSystems, type GameSystem, type Row } from '../engine/cartridge/systems.ts'
import { interactionSource } from './interactionSource.ts'

export const actions = ['Collect', 'Visit', 'Inspect', 'Reset', 'Scenery'] as const
export type ActionKind = (typeof actions)[number]
export type ActionTable = Extract<GameSystem, { kind: 'table' | 'path' }>
export type Settings = Extract<GameSystem, { kind: 'fields' }>
export type Interaction = { layout: Layout; rules: ActionTable; style: Settings }
export const counts = (a: unknown) => a === 'Collect' || a === 'Visit'
export const actionDetails: Record<ActionKind, string> = {
  Collect: 'Adds points once and removes the object.',
  Visit: 'Adds points once and leaves the object in place.',
  Inspect: 'Shows a message without scoring.',
  Reset: 'Clears the collected objects and the score.',
  Scenery: 'Displays the object without an action.',
}
const keyFor = (name: string, layout: Layout) => (name === layout.key ? name + '2' : name)
const labelFor = (name: string, layout: Layout) => (name === layout.title ? 'Play · ' + name : name)
export function openLabel(layout: Layout) {
  let label = 'No requirement'
  while (layout.roles.includes(label)) label += ' ·'
  return label
}
export function startInteraction(layout: Layout): Interaction {
  const used = layout.roles.filter((name) => layout.value.some((o) => o.role === name))
  const target =
    used.find((name) => /reward|prize|fruit|flower|gem|star|pickup|coin|treasure|collect/i.test(name)) ||
    used.at(-1)
  const open = openLabel(layout)
  const spatial = layout.kind === 'scene'
  const rules: ActionTable = {
    kind: 'table',
    title: labelFor('Object actions', layout),
    key: keyFor('objectActions', layout),
    description: 'Set an action for each role. To win, collect or visit every object that awards points.',
    fields: [
      { type: 'choice', key: 'id', label: 'Role', options: layout.roles },
      { type: 'choice', key: 'action', label: 'Action', options: [...actions] },
      { type: 'choice', key: 'needs', label: 'Requires', options: [open, ...layout.roles] },
      { type: 'number', key: 'points', label: 'Points', min: 1, max: 500, step: 1 },
      { type: 'text', key: 'message', label: 'Message' },
    ],
    value: layout.roles.map((id) => ({
      id,
      action: id === target ? 'Collect' : 'Scenery',
      needs: open,
      points: 1,
      message: '',
    })),
  }
  const style: Settings = {
    kind: 'fields',
    title: labelFor('Scene style', layout),
    key: keyFor('sceneStyle', layout),
    description: 'Choose the sky, completion message and guidance for your game.',
    fields: [
      { type: 'text', key: 'ending', label: 'Winning message' },
      { type: 'toggle', key: 'guide', label: 'Highlight selection' },
      { type: 'text', key: 'prompt', label: 'Hint without highlights' },
      { type: 'toggle', key: 'chimes', label: 'Chimes on interactions' },
      { type: 'color', key: 'sky', label: 'Sky' },
      { type: 'color', key: 'horizon', label: 'Horizon' },
    ],
    value: {
      ending: 'All done!',
      prompt: 'Explore the scene',
      guide: true,
      chimes: true,
      sky: '#233754',
      horizon: '#78b3ac',
    },
  }
  if (spatial) {
    style.fields.push(
      { type: 'number', key: 'zoom', label: 'Camera zoom (%)', min: 65, max: 190, step: 5 },
      { type: 'number', key: 'angle', label: 'Camera angle (°)', min: -180, max: 180, step: 1 },
      { type: 'number', key: 'tilt', label: 'Look down (°)', min: 0, max: 89, step: 1 },
    )
    style.value.zoom = 100
    style.value.angle = 27
    style.value.tilt = 33
  }
  return { layout, rules, style }
}
export function objectCount(layout: Layout, role: unknown) {
  return layout.value.filter((o) => o.role === role).length
}
export function roleSummary(layout: Layout, rows: Row[]) {
  const goals = rows.filter((r) => counts(r.action))
  return goals.reduce<{ count: number; points: number }>(
    (a, r) => {
      const n = objectCount(layout, r.id)
      return { count: a.count + n, points: a.points + n * Number(r.points) }
    },
    { count: 0, points: 0 },
  )
}
export function actionProblem(layout: Layout, rows: Row[]) {
  const open = openLabel(layout)
  if (
    rows.length !== layout.roles.length ||
    layout.roles.some((name) => rows.filter((r) => r.id === name).length !== 1)
  )
    return 'Give each layout role exactly one action.'
  if (!roleSummary(layout, rows).count) return 'Choose Collect or Visit for a role with at least one object.'
  for (const row of rows) {
    if (!actions.some((a) => a === row.action)) return 'Choose a supported object action.'
    if (row.action === 'Scenery') continue
    const seen = new Set([row.id])
    let current = row
    while (current.needs !== open) {
      const dep = rows.find((r) => r.id === current.needs)
      if (!dep || !counts(dep.action) || !objectCount(layout, dep.id))
        return (
          String(current.id) +
          ' requires ' +
          current.needs +
          '. Give that role an object to collect or visit, or remove the requirement.'
        )
      if (seen.has(dep.id))
        return 'The requirements for ' + dep.id + ' form a loop. Remove one requirement so play can start.'
      seen.add(dep.id)
      current = dep
    }
  }
}
export function interactionData(game: Cartridge): Interaction | undefined {
  const [layout, rules, style] = game.systems || []
  if (
    game.modules?.length ||
    !(layout?.kind === 'stage' || layout?.kind === 'scene') ||
    rules?.kind !== 'table' ||
    style?.kind !== 'fields' ||
    (game.code !== interactionSource(layout.key, rules.key, style.key, layout.kind === 'scene') &&
      game.code !== interactionSource(layout.key, rules.key, style.key, layout.kind === 'scene', true))
  )
    return
  return { layout, rules, style }
}
export function validateInteractions(game: Cartridge) {
  const setup = interactionData(game)
  if (!setup) return
  const issue = actionProblem(setup.layout, setup.rules.value)
  if (issue) throw Error(issue)
}
export function makeInteraction(
  title: string,
  id: string,
  { layout, rules, style }: Interaction,
): Cartridge & { kind: 'game' } {
  const systems = readSystems([layout, rules, style])
  if (!systems)
    throw Error(
      'These actions and this layout exceed the game data limit. Shorten messages or simplify the layout.',
    )
  const game = {
    title,
    id,
    kind: 'game' as const,
    systems,
    controls: [],
    code: interactionSource(layout.key, rules.key, style.key, layout.kind === 'scene'),
    description:
      'Explore ' +
      layout.title +
      '. Complete each Collect and Visit action to win. Tap an object or use the left and right arrows and Space.' +
      (layout.kind === 'scene' ? ' Use up and down to orbit the scene.' : ''),
  }
  validateInteractions(game)
  return game
}
