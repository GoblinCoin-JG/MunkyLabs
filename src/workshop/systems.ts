import { trackOf, motionLabel } from '../engine/cartridge/motion.ts'
import { validateInteractions } from './interactions.ts'
import { validateStory } from '../canvas/storyData.ts'
import { readMission, missionKey } from '../director/mission.ts'
import { systemVersion } from '../book/watch.ts'
import type { Project } from '../types'
import { currentGame } from '../model.ts'
import {
  readSystems,
  readEditor,
  editableExtras,
  reviseSystem,
  sameSchema,
  type EditorLink,
  type GameSystem,
  type Row,
  type Field,
} from '../engine/cartridge/systems.ts'

export type Build = NonNullable<Project['cartridges']>[number]

const versions = new WeakMap<Build, string>()
// This is a change indicator for a generated tool. It never grants access
// to a project or replaces the checked editable values.
export function logicVersion(game: Build) {
  let version = versions.get(game)
  if (!version) {
    version = systemVersion({ code: game.code, modules: game.modules || [], controls: game.controls })
    versions.set(game, version)
  }
  return version
}
export function logicChanged(game: Build | undefined, link?: EditorLink) {
  return !!game && !!link?.logicVersion && link.gameId === game.id && link.logicVersion !== logicVersion(game)
}

// Refresh the target and its supporting data together. If one connection
// breaks, keep the saved snapshot intact until the user reconnects the tool.
export function resolveBinding(project: Project, editor?: EditorLink): EditorLink | undefined {
  const game = currentGame(project)
  if (!editor || !game || game.id !== editor.gameId) return
  const find = (from: GameSystem) => game.systems?.find((s) => s.key === from.key && sameSchema(s, from))
  const system = find(editor.system)
  if (!system) return
  const inputs: GameSystem[] = []
  for (const saved of editor.inputs || []) {
    const live = find(saved)
    if (!live) return
    inputs.push(live)
  }
  if (system === editor.system && inputs.every((s, i) => s === editor.inputs?.[i])) return editor
  return { ...editor, system, ...(inputs.length ? { inputs } : {}) }
}
export function resolveEditor(project: Project, editor?: EditorLink) {
  return resolveBinding(project, editor)?.system
}
export function bindingCurrent(project: Project, editor: EditorLink) {
  const live = resolveBinding(project, editor)
  return !!live && (live === editor || JSON.stringify(readEditor(live)) === JSON.stringify(readEditor(editor)))
}

function checkedSystem(game: Build, original: GameSystem, proposed: GameSystem) {
  const live = game.systems?.find((s) => s.key === original.key)
  if (
    game.kind !== 'game' ||
    !live ||
    JSON.stringify(readSystems([live])) !== JSON.stringify(readSystems([original])) ||
    !sameSchema(live, proposed)
  )
    throw Error('The game changed. Reopen this editor to see the latest data.')
  const system = reviseSystem(live, proposed.value)
  if (system.key === missionKey && readMission(original) && !readMission(system))
    throw Error('Each mission step needs a distinct beat, an objective and a trigger.')
  if (system.kind === 'stage') {
    for (const item of system.value) {
      if (item.shape.startsWith('art') && !game.assets?.some((a) => a.key === item.shape))
        throw Error('The artwork ' + item.shape + ' is unavailable. Choose an image assigned to this game.')
      if (
        item.clip &&
        !game.assets?.find((a) => a.key === item.shape)?.sheet?.clips.some((c) => c.name === item.clip)
      )
        throw Error('The animation “' + item.clip + '” is unavailable. Choose a clip from ' + item.shape + '.')
    }
  }
  if (system.kind === 'scene') {
    let budget = 120000
    const counts = new Map(game.models?.map((a) => [a.key, a.geometry.match(/^f /gm)?.length || 0]))
    for (const row of system.value) {
      if (!String(row.shape).startsWith('model')) continue
      const count = counts.get(String(row.shape))
      if (!count) throw Error('The model ' + row.shape + ' is unavailable. Choose a shape from this game.')
      budget -= count
    }
    if (budget < 0) throw Error('Simplify the layout. It exceeds 120,000 imported triangles.')
  }
  return system
}

export function withSystem(game: Build, original: GameSystem, proposed: GameSystem) {
  return withProposal(game, { gameId: game.id, system: original }, proposed)
}

// Resolve the entire transaction against one saved game. Check the final
// budget only once so moving records between two tables works near the limit.
export function withProposal(game: Build, editor: EditorLink, primary: GameSystem, extras: GameSystem[] = []) {
  if (game.id !== editor.gameId) throw Error('This editor belongs to a different game.')
  const system = checkedSystem(game, editor.system, primary)
  const updates = new Map([[system.key, system]])
  const permitted = editableExtras(editor)
  for (const extra of extras) {
    const original = permitted.find((s) => s.key === extra.key)
    if (!original || updates.has(extra.key)) throw Error('This tool is not connected to that data for editing.')
    updates.set(extra.key, checkedSystem(game, original, extra))
  }
  const systems = readSystems(game.systems!.map((s) => updates.get(s.key) ?? s))
  if (!systems) throw Error('This game has too much data. Shorten some text or remove a row.')
  const result = { ...game, systems }
  validateStory(result)
  validateInteractions(result)
  return result
}
export function applySystem(project: Project, editor: EditorLink, proposed: GameSystem, extras?: GameSystem[]) {
  const live = currentGame(project)
  if (!live || live.id !== editor.gameId) throw Error('This editor belongs to a different game.')
  if (editor.inputs?.length && !bindingCurrent(project, editor))
    throw Error('The tool’s input data changed. Reopen this tool to see the latest values.')
  const updated = withProposal(live, editor, proposed, extras)
  return { cartridges: project.cartridges?.map((c) => (c.id === updated.id ? updated : c)) }
}

export const displayValue = (value: Row[string]) =>
  typeof value === 'object'
    ? motionLabel(value)
    : typeof value === 'boolean'
      ? value
        ? 'On'
        : 'Off'
      : String(value) || 'Empty'
export function systemDiff(before: GameSystem, after: GameSystem) {
  if (!sameSchema(before, after)) return ['Changed the structure of ' + before.title]
  const changes: string[] = []
  if (
    before.key === missionKey &&
    before.kind === 'table' &&
    after.kind === 'table' &&
    readMission(before) &&
    readMission(after)
  ) {
    const names = (rows: Row[]) => rows.map((row) => String(row.beat))
    const order = names(after.value)
    const old = names(before.value)
    if (JSON.stringify(old) !== JSON.stringify(order))
      changes.push('Mission order · ' + after.value.map((r) => r.title).join(' → '))
    for (const [i, row] of before.value.entries())
      if (!order.includes(old[i])) changes.push('Removed step · ' + row.title)
    for (const [i, row] of after.value.entries()) {
      const index = old.indexOf(order[i])
      if (index < 0) changes.push('Added step ' + (i + 1) + ' · ' + row.title + ' · ' + row.objective)
      else
        compare(
          before.value[index],
          row,
          after.fields.filter((f) => f.key !== 'beat'),
          'Step ' + (i + 1) + ' · ',
        )
    }
    return changes
  }
  function compare(a: Row, b: Row, fields: Field[], prefix = '') {
    if (before.kind === 'stage' || before.kind === 'scene') {
      const left = trackOf(a),
        right = trackOf(b)
      if (JSON.stringify(left) !== JSON.stringify(right)) {
        const label = motionLabel(left)
        changes.push(
          prefix +
            'Motion · ' +
            (label === motionLabel(right) ? 'Updated path · ' + label : label + ' → ' + motionLabel(right)),
        )
      }
    }
    for (const f of fields)
      if (a[f.key] !== b[f.key])
        changes.push(prefix + f.label + ' · ' + displayValue(a[f.key]) + ' → ' + displayValue(b[f.key]))
  }
  if (before.kind === 'fields' && after.kind === 'fields') compare(before.value, after.value, before.fields)
  if (before.kind === 'grid' && after.kind === 'grid') {
    const totals = new Map<string, number>()
    const name = (k: string) => before.tiles.find((t) => t.key === k)!.label
    before.value.forEach((row, y) =>
      [...row].forEach((c, x) => {
        const newKey = after.value[y][x]
        if (c === newKey) return
        const key = name(c) + ' → ' + name(newKey)
        totals.set(key, (totals.get(key) || 0) + 1)
      }),
    )
    totals.forEach((count, key) => changes.push(count + (count === 1 ? ' tile' : ' tiles') + ' · ' + key))
  }
  if (before.kind === 'behavior' && after.kind === 'behavior') {
    if (before.value[0].id !== after.value[0].id)
      changes.push('Starting state · ' + before.value[0].label + ' → ' + after.value[0].label)
    for (const prior of before.value)
      if (!after.value.some((r) => r.id === prior.id)) changes.push('Removed state · ' + prior.label)
    for (const r of after.value) {
      const prior = before.value.find((p) => p.id === r.id)
      if (!prior) changes.push('Added state · ' + r.label)
      else {
        const prefix = prior.label + ' · '
        const destination = (rows: typeof before.value, id: string) =>
          rows.find((s) => s.id === id)?.label || 'No link'
        const timer = (rows: typeof before.value, row: typeof r) =>
          row.after ? row.seconds + ' s to ' + destination(rows, row.after) : 'Off'
        if (prior.seconds !== r.seconds || prior.after !== r.after)
          changes.push(prefix + 'Timer · ' + timer(before.value, prior) + ' → ' + timer(after.value, r))
        const rules = (p: typeof r) =>
          new Map([
            [p.event, p.next],
            [p.alternate, p.other],
          ])
        const a = rules(prior),
          b = rules(r)
        for (const event of new Set([...a.keys(), ...b.keys()]))
          if (event && a.get(event) !== b.get(event))
            changes.push(
              prefix +
                'On ' +
                event +
                ' · ' +
                destination(before.value, a.get(event) || '') +
                ' → ' +
                destination(after.value, b.get(event) || ''),
            )
        compare(
          prior,
          r,
          before.fields.filter(
            (f) => !['event', 'next', 'alternate', 'other', 'seconds', 'after'].includes(f.key),
          ),
          prefix,
        )
      }
    }
  }
  if (before.kind === 'stage' && after.kind === 'stage') {
    const old = before.value.map((r) => r.id),
      next = after.value.map((r) => r.id)
    if (old.filter((id) => next.includes(id)).join('/') !== next.filter((id) => old.includes(id)).join('/'))
      changes.push('Layer order · ' + after.value.map((r) => r.label || r.id).join(' → '))
    for (const item of before.value)
      if (!next.includes(item.id)) changes.push('Removed object · ' + (item.label || item.id))
    for (const item of after.value) {
      const prior = before.value.find((r) => r.id === item.id)
      if (!prior)
        changes.push(
          'Added object · ' + (item.label || item.id) + ' · ' + item.role + ' at ' + item.x + ', ' + item.y,
        )
      else compare(prior, item, before.fields, (prior.label || prior.id) + ' · ')
    }
  }
  if (
    (before.kind === 'table' || before.kind === 'path' || before.kind === 'scene') &&
    (after.kind === 'table' || after.kind === 'path' || after.kind === 'scene')
  ) {
    const old = before.value,
      next = after.value
    const name = before.kind === 'scene' ? 'Object' : before.kind === 'table' ? 'Row' : 'Point'
    for (let i = 0; i < Math.max(old.length, next.length); i++) {
      if (!old[i] || !next[i]) {
        const row = old[i] || next[i]
        changes.push(
          (old[i] ? 'Removed ' : 'Added ') +
            name.toLowerCase() +
            ' ' +
            (i + 1) +
            ' · ' +
            before.fields.map((f) => displayValue(row[f.key])).join(' / '),
        )
      } else compare(old[i], next[i], before.fields, name + ' ' + (i + 1) + ' · ')
    }
  }
  if (before.title !== after.title) changes.unshift('Renamed ' + before.title + ' to ' + after.title)
  return changes
}

export const systemNames = {
  stage: '2D layout',
  behavior: 'Behavior graph',
  scene: '3D layout',
  fields: 'Properties',
  table: 'Table',
  path: 'Route',
  grid: 'Tile map',
}
export function editorBrief(game: Build, system: GameSystem) {
  const action =
    system.kind === 'behavior'
      ? 'Visualize the state graph and time spent in each state. Allow retiming active transitions. Keep state IDs and signals unchanged.'
      : system.kind === 'stage'
        ? 'Analyze the playable positions and sizes on a 960 by 540 layout. Show objects by role, highlight overlaps and let me adjust spacing. Use colored shapes for artwork. Keep the IDs and roles intact.'
        : system.kind === 'scene'
          ? 'Visualize a top-down map with labeled objects. Let me change placement and rotation in the real scene. Keep IDs and roles intact. Do not assume this tool has the game’s 3D models.'
          : system.kind === 'grid'
            ? 'Let me paint the map with a tile palette and see the resulting layout.'
            : system.kind === 'path'
              ? 'Let me move waypoints directly and see the changed route.'
              : system.kind === 'table'
                ? 'Show a meaningful interactive visualization of the entries. Let me select an entry and adjust it with the pointer.'
                : 'Visualize how each setting affects the scene. Let me adjust values by interacting with the preview.'
  return (
    'Make an interactive editor for ' +
    system.title +
    ' in ' +
    game.title +
    '. ' +
    action +
    ' Use the connected game data and propose changes for review.'
  )
}
export function behaviorSuggestion(game: Build) {
  const subject = [game.title, game.description].join(' ').toLowerCase()
  const [name, focus] = /racing|driver|race|vehicle|kart/.test(subject)
    ? ['Driver behavior', 'the driver choosing a pace or reacting to track conditions']
    : /market|shop|crop|farm|harvest|plant/.test(subject)
      ? ['Seasonal cycle', 'market hours, growing seasons or the phases of production']
      : /wildlife|animal|birds?|pigeon|flock|creature|sheep|dog|cat\b/.test(subject)
        ? ['Creature behavior', 'how the wildlife reacts and moves']
        : /dialogue|story|quest|village/.test(subject)
          ? ['Character reactions', 'how a character responds to the player']
          : ['Behavior designer', 'a character’s reactions or the phases of play']
  return {
    kind: 'behavior' as const,
    name,
    detail:
      'Make ' +
      focus +
      ' editable. Connect transitions to events in this game and use state values to change play.',
  }
}
export function suggestions(game: Build) {
  const words = [game.title, game.description, ...game.controls.map((c) => c.label)].join(' ').toLowerCase()
  const spatial =
    game.models?.length ||
    [game.code, ...(game.modules || []).map((m) => m.code)].some((code) => /['"]camera['"]/.test(code))
  const options = [
    {
      kind: 'scene',
      test: spatial ? /./ : /3d|world|island|buildings|village/,
      name: 'Scene layout',
      detail:
        'Give the main environment a 3D scene system with named objects and useful roles. Use it in a layout command and read the positions for real game logic. Keep existing camera controls, style and interactions.',
    },
    {
      kind: 'table',
      test: /crop|farm|plant|harvest|garden|seed|herb|orchard/,
      name: 'Crop catalog',
      detail:
        'Edit crop names, colors, growth times, preferred seasons and sale prices. Use them for growing and selling.',
    },
    {
      kind: 'table',
      test: /cook|bistro|diner|recipe|restaurant|kitchen|caf[eé]|chef|serve /,
      name: 'Menu designer',
      detail:
        'Edit recipes, ingredients, completion times and prices. Use the rows to generate orders and rewards.',
    },
    {
      kind: 'path',
      test: /race|racing|driver|lap |kart|track/,
      name: 'Track designer',
      detail:
        'Let me drag the ordered turns and checkpoints of the course. Use this route for the track and lap detection.',
    },
    {
      kind: 'grid',
      test: /puzzle|maze|block|tile|grid|match/,
      name: 'Board painter',
      detail:
        'Let me paint the playable starting board, including obstacles and playable cells. Handle invalid or blocked layouts gracefully.',
    },
    {
      kind: 'table',
      test: /animal|wildlife|flock|bird|forest|fish|creature/,
      name: 'Wildlife editor',
      detail: 'Edit species, colors, habitat and population. Use those entries for the creatures in play.',
    },
    {
      kind: 'path',
      test: /travel|flight|deliver|island|route|sail|explor|quest|move/,
      name: 'Route designer',
      detail: 'Use a draggable path for destinations with names and completion order.',
    },
    {
      kind: 'stage',
      test: spatial ? /2d|sprite|overlay/ : /./,
      name: '2D object layout',
      detail:
        'Move the main 2D scenery and interactive objects into a 2D stage with useful roles. Draw it using a stage command. Use its positions and sizes for actual interactions. Make taps, collection and other actions follow changes to the layout.',
    },
    {
      kind: 'fields',
      test: /./,
      name: 'Rules and style',
      detail:
        'Expose useful gameplay rules, a named mode with choices, switches, labels and colors appropriate to this game.',
    },
    {
      kind: 'table',
      test: /./,
      name: 'Content library',
      detail:
        'Use an editable table to drive the most important named items, objectives or characters in this game.',
    },
    {
      kind: 'grid',
      test: /./,
      name: 'Level painter',
      detail: 'Expose a paintable grid of the playable level. Choose tile types that fit the game.',
    },
    {
      kind: 'path',
      test: /./,
      name: 'Waypoint editor',
      detail: 'Use an editable route of named points for a journey or moving element in this game.',
    },
  ] as const
  const used = new Set(game.systems?.map((s) => s.kind))
  return options
    .filter((o) => {
      if (!o.test.test(words) || used.has(o.kind)) return false
      used.add(o.kind)
      return true
    })
    .slice(0, 3)
}

export function addEditorBrief(game: Build, item: { kind: GameSystem['kind']; name: string; detail: string }) {
  return (
    'Add a game-specific editor called “' +
    item.name +
    '” for ' +
    game.title +
    '. ' +
    item.detail +
    ' Declare a ' +
    item.kind +
    ' system and use its data in actual gameplay. Keep the current game, mechanics, controls, artwork and existing systems intact.'
  )
}
