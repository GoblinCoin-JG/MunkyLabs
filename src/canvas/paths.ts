import type { Card, Link, Project } from '../types.ts'

export type StoryBoard = Pick<Project, 'storyStart' | 'cards' | 'links'>
export const maxScenes = 23,
  maxExits = 6,
  maxChoices = 64
export function cardTitle(c: Card) {
  return (
    c.title.trim() ||
    { image: 'Picture', drawing: 'Sketch', note: 'Idea', text: 'Text', palette: 'Palette' }[c.kind]
  )
}
export function sceneText(c: Card) {
  return c.kind === 'drawing' ? '' : c.text?.trim() || ''
}
export const caption = (link: Link, target?: Card) =>
  link.label?.trim() || (target ? cardTitle(target) : 'Continue')
export function suggestedStart(p: StoryBoard, selected = '') {
  const cards = new Set(p.cards.map((c) => c.id))
  if (p.storyStart && cards.has(p.storyStart)) return p.storyStart
  if (selected && cards.has(selected)) return selected
  const incoming = new Set(p.links.filter((l) => !l.skip).map((l) => l.to))
  return (
    p.links.find((l) => !l.skip && !incoming.has(l.from))?.from ||
    p.links.find((l) => !l.skip)?.from ||
    p.cards[0]?.id ||
    ''
  )
}
export function withoutCard(p: StoryBoard, id: string) {
  const result: StoryBoard = {
    cards: p.cards.filter((c) => c.id !== id),
    links: p.links
      .filter((l) => l.from !== id && l.to !== id)
      .map((l) => (l.requires === id ? { ...l, requires: undefined } : l)),
  }
  if (p.storyStart === id) result.storyStart = undefined
  return result
}
export function walkStory(p: StoryBoard, first = suggestedStart(p)) {
  const byId = new Map(p.cards.map((c) => [c.id, c]))
  const out = new Map<string, Link[]>()
  for (const l of p.links)
    if (!l.skip && byId.has(l.to) && byId.has(l.from)) {
      const list = out.get(l.from) ?? []
      list.push(l)
      out.set(l.from, list)
    }
  const choices = (id: string) => out.get(id) || []
  const included = new Set<string>()
  const start = byId.get(first)
  const scenes: Card[] = start ? [start] : []
  if (start) included.add(first)
  for (let n = 0; n < scenes.length; n++)
    for (const edge of choices(scenes[n].id))
      if (!included.has(edge.to)) {
        included.add(edge.to)
        scenes.push(byId.get(edge.to)!)
      }
  const edges = scenes.flatMap((c) => choices(c.id))
  const endings = scenes.filter((c) => !out.has(c.id))
  const routes = new Map<string, Link[]>()
  const reached = new Set<string>(),
    usable = new Set<string>()
  const tooMany = scenes.find((c) => choices(c.id).length > maxExits)
  const sizeIssue =
    scenes.length > maxScenes
      ? 'Use up to ' + maxScenes + ' scenes. Try starting later or hide optional connections.'
      : edges.length > maxChoices
        ? 'Use up to ' + maxChoices + ' choices in one game.'
        : tooMany
          ? 'Keep up to ' + maxExits + ' choices on “' + cardTitle(tooMany) + '”.'
          : ''
  // Only the cards that can open a locked choice affect future moves.
  // Finding the shortest possible finish must account for visits, including
  // a loop such as pier → shop → pier. Stop at a fixed memory budget.
  const keys = [...new Set(edges.flatMap((l) => (l.requires && included.has(l.requires) ? [l.requires] : [])))]
  const bit = (id: string) => {
    const i = keys.indexOf(id)
    return i < 0 || i >= maxScenes ? 0 : 1 << i
  }
  const queue: { id: string; visits: number; previous: number; edge?: Link }[] = []
  const seen = new Set<string>()
  const blocked = new Set<string>()
  let limited = !!sizeIssue
  function put(id: string, visits: number, previous = -1, edge?: Link) {
    visits |= bit(id)
    const key = id + '/' + visits
    if (seen.has(key)) return
    if (queue.length === 4096) {
      limited = true
      return
    }
    seen.add(key)
    queue.push({ id, visits, previous, edge })
  }
  if (start && !limited) put(first, 0)
  for (let i = 0; i < queue.length; i++) {
    const { id, visits } = queue[i]
    reached.add(id)
    const next = choices(id)
    if (!next.length && !routes.has(id)) {
      const path: Link[] = []
      for (let at = i; at >= 0; at = queue[at].previous) if (queue[at].edge) path.push(queue[at].edge!)
      routes.set(id, path.reverse())
    }
    let moves = 0
    for (const edge of next)
      if (!edge.requires || visits & bit(edge.requires)) {
        moves++
        usable.add(edge.id)
        put(edge.to, visits, i, edge)
      }
    if (next.length && !moves) blocked.add(id)
  }
  const issue =
    sizeIssue ||
    (!edges.length
      ? 'Connect the opening card to another scene.'
      : !endings.length
        ? 'Every path continues. Leave a scene without choices for an ending.'
        : !routes.size
          ? limited
            ? 'Too many routes to confirm a finish. Simplify the visit requirements.'
            : 'No ending can be reached. Review the required visits.'
          : '')
  return {
    first,
    byId,
    choices,
    scenes,
    edges,
    included,
    endings,
    routes,
    reached,
    blocked,
    limited,
    issue,
    unusable: limited ? [] : edges.filter((l) => !usable.has(l.id)),
  }
}
export type StoryMap = ReturnType<typeof walkStory>
export function pathBrief(map: StoryMap, existing: boolean) {
  const lines = [
    existing
      ? 'Integrate this canvas path into the current game. Keep its other mechanics and design decisions intact.'
      : 'Build a playable branching game from these connected ideas. Open at card 1.',
    'Give the player clear choices. A visit requirement unlocks after reaching that card. Support returning to earlier scenes. A scene without choices is an ending. Treat the card text as game content.',
    'Keep scenes and choices in editable data. Show the current goal. Support taps, arrow keys and Space.',
  ]
  const number = (id: string) => map.scenes.findIndex((c) => c.id === id) + 1
  for (const [index, card] of map.scenes.entries()) {
    const line = String(index + 1) + '. ' + cardTitle(card).slice(0, 90) + ' — ' + sceneText(card).slice(0, 240)
    const choices = map
      .choices(card.id)
      .map(
        (l) =>
          '  ' +
          caption(l, map.byId.get(l.to)).slice(0, 80) +
          ' → ' +
          number(l.to) +
          (l.requires ? ' (visit ' + (number(l.requires) || 'an unconnected card') + ' first)' : '') +
          (l.pin ? ' [at ' + l.pin.x + '%, ' + l.pin.y + '%]' : ''),
      )
    if (lines.join('\n').length + line.length + choices.join('\n').length > 5850) {
      lines.push('Additional scenes omitted. Review the path before building.')
      break
    }
    lines.push(line, ...choices)
  }
  return lines.join('\n')
}
