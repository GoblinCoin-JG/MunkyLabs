import type { Card, Link } from '../types.ts'
import type { Cartridge } from '../engine/cartridge/guide.ts'
import type { GameSystem, Row } from '../engine/cartridge/systems.ts'
import { isCanvasGame } from './connection.ts'
import { caption, cardTitle, walkStory, maxExits, maxScenes } from './paths.ts'

const sceneSchema = { id: 'choice', title: 'text', text: 'text', tint: 'color', art: 'choice' }
const choiceSchema = {
  from: 'choice',
  to: 'choice',
  label: 'text',
  requires: 'choice',
  mark: 'toggle',
  x: 'number',
  y: 'number',
}
function table(game: Cartridge, key: string, schema: Record<string, string>) {
  const table = game.systems?.find((s) => s.key === key)
  if (
    table?.kind !== 'table' ||
    !Object.entries(schema).every(([k, type]) => table.fields.some((f) => f.key === k && f.type === type))
  )
    return
  return table
}

// The fixed story player hides the seventh option and uses scene keys to
// resolve choices and locks. Validate the final pair, even in a two-table edit.
// Never infer these semantics from the name of an unrelated custom table.
export function storyTables(game: Cartridge, draft?: GameSystem) {
  if (!isCanvasGame(game)) return
  const source = draft ? { ...game, systems: game.systems?.map((s) => (s.key === draft.key ? draft : s)) } : game
  const scenes = table(source, 'storyScenes', sceneSchema),
    choices = table(source, 'storyChoices', choiceSchema)
  if (!scenes || !choices) return
  return { scenes, choices }
}
type Tables = NonNullable<ReturnType<typeof storyTables>>
export function storyProblem(game: Cartridge, { scenes, choices }: Tables) {
  const ids = new Set<string>()
  if (scenes.value.length > maxScenes) return 'Use at most ' + maxScenes + ' scenes.'
  for (const [index, s] of scenes.value.entries()) {
    const id = String(s.id)
    if (ids.has(id)) return 'Scene ' + (index + 1) + ' reuses the key “' + id + '”. Each scene needs its own key.'
    ids.add(id)
    if (s.art !== 'none' && !game.assets?.some((a) => a.key === s.art))
      return 'The illustration for “' + id + '” is missing. Choose a different image or select none.'
  }
  const count = new Map<string, number>()
  for (const [i, c] of choices.value.entries()) {
    for (const [k, label] of [
      ['from', 'starting scene'],
      ['to', 'destination'],
      ['requires', 'required visit'],
    ]) {
      if (k === 'requires' && c[k] === 'None') continue
      if (!ids.has(String(c[k])))
        return (
          'Choice ' +
          (i + 1) +
          ' has a missing ' +
          label +
          ' (“' +
          c[k] +
          '”). Restore that scene or change the choice.'
        )
    }
    const key = String(c.from),
      size = (count.get(key) || 0) + 1
    if (size > maxExits)
      return '“' + key + '” has more than ' + maxExits + ' choices. Move a choice to another scene or remove it.'
    count.set(key, size)
  }
  return ''
}
export function storyGraph(game: Cartridge, { scenes, choices }: Tables) {
  const cards: Card[] = scenes.value.map((s) => ({
    id: String(s.id),
    title: String(s.title).trim() || String(s.id),
    text: String(s.text),
    color: String(s.tint),
    image: game.assets?.find((a) => a.key === s.art)?.image,
    kind: 'note',
    x: 0,
    y: 0,
    w: 1,
    h: 1,
  }))
  const links: Link[] = choices.value.map((c, i) => ({
    id: 'edge-' + i,
    from: String(c.from),
    to: String(c.to),
    label: String(c.label),
    requires: c.requires === 'None' ? undefined : String(c.requires),
    pin: c.mark ? { x: Number(c.x), y: Number(c.y) } : undefined,
  }))
  const map = walkStory({ cards, links, storyStart: cards[0]?.id })
  const notes: string[] = []
  if (map.limited) notes.push('The route search stopped early. Play the story to check the remaining routes.')
  else {
    for (const c of cards) {
      if (!map.reached.has(c.id)) notes.push('No route to “' + cardTitle(c) + '” from the opening scene.')
      else if (map.blocked.has(c.id))
        notes.push('Players can get stuck with every choice locked at “' + cardTitle(c) + '”.')
    }
    for (const edge of map.unusable)
      if (map.reached.has(edge.from))
        notes.push(
          '“' +
            caption(edge, map.byId.get(edge.to)) +
            '” cannot be unlocked at “' +
            cardTitle(map.byId.get(edge.from)!) +
            '”.',
        )
  }
  for (const [index, edge] of links.entries()) {
    const pin = edge.pin
    if (!pin) continue
    const other = links.findIndex(
      (e, j) =>
        j < index &&
        e.from === edge.from &&
        e.pin &&
        Math.hypot((pin.x - e.pin.x) * 4.16, (pin.y - e.pin.y) * 4.88) < 38,
    )
    if (other >= 0)
      notes.push(
        'Markers for choices ' + (other + 1) + ' and ' + (index + 1) + ' overlap. Move one on the picture.',
      )
  }
  return { cards, links, map, notes }
}
export function validateStory(game: Cartridge) {
  if (!isCanvasGame(game)) return
  const tables = storyTables(game)
  if (!tables) throw Error('The canvas game needs its original Story scenes and Story choices columns.')
  const problem = storyProblem(game, tables)
  if (problem) throw Error(problem)
  const { map } = storyGraph(game, tables)
  if (map.issue && !map.limited) throw Error(map.issue.replace('opening card', 'opening scene'))
}
export function shiftChoice(rows: Row[], index: number, target: number) {
  const copy = rows.slice()
  if (rows[index] && rows[target] && rows[index].from === rows[target].from) {
    copy[index] = rows[target]
    copy[target] = rows[index]
  }
  return copy
}
