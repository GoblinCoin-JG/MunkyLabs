import type { Card, Project } from '../types.ts'
import { uid } from '../model.ts'
import { readCartridge } from '../ai/cartridge.ts'
import type { Field, Row } from '../engine/cartridge/systems.ts'
import { type Check, maxSteps, parseCheck } from '../checks/model.ts'
import { cardTitle, caption, sceneText, type StoryMap } from './paths.ts'
import { journey, picture, runStory } from './source.ts'

function cut(text: string, n: number) {
  const clean = text.trim().replace(/[\x00-\x1f]/g, ' ')
  if (clean.length <= n) return clean
  return clean.slice(0, n - 1).replace(/[\ud800-\udbff]$/, '') + '…'
}
export const colorOf = (card: Card, p: Project) =>
  card.colors?.[0] || card.color || p.gamePalette?.highlight || p.accent
export const shortTitle = (c: Card) => cut(cardTitle(c), 48)
const field = (key: string, label: string, type: 'text' | 'color' | 'toggle' = 'text'): Field => ({
  key,
  label,
  type,
})
const choice = (key: string, label: string, options: string[]): Field => ({ key, label, type: 'choice', options })
const percent = (key: string, label: string): Field => ({ key, label, type: 'number', min: 0, max: 100, step: 1 })

export function pathCheck(map: StoryMap, end: string, id = end) {
  const path = map.routes.get(end)
  if (!path?.length || path.length > maxSteps) return
  return parseCheck({
    name: cut('Reach ' + id, 90),
    steps: path.map((l) => ({ tap: [682, 244 + 48 * map.choices(l.from).indexOf(l)], frames: 2 })),
    expect: { kind: 'hint', text: 'Ending ' + id + ' ·' },
  })
}
export function buildStory(p: Project, map: StoryMap, illustrations: Map<string, string>) {
  if (map.issue) throw Error(map.issue)
  if (map.edges.some((l) => l.requires && !map.included.has(l.requires)))
    throw Error('A choice requires a visit to a card outside this path. Change the requirement first.')
  const assets: { key: string; title: string; image: string }[] = []
  const keys = map.scenes.map((c, i) => String(i + 1) + ' · ' + shortTitle(c))
  const id = (key: string) => keys[map.scenes.findIndex((c) => c.id === key)]
  const scenes: Row[] = map.scenes.map((c) => {
    const image = illustrations.get(c.id)
    let art = 'none'
    if (image) {
      let item = assets.find((a) => a.image === image)
      if (!item) {
        if (assets.length >= 8)
          throw Error('Choose a shorter path or use the text version for more than eight illustrations.')
        item = { key: 'art' + (assets.length + 1), title: shortTitle(c), image }
        assets.push(item)
      }
      art = item.key
    }
    return { id: id(c.id), title: shortTitle(c), text: cut(sceneText(c), 180), tint: colorOf(c, p), art }
  })
  const options = map.edges.map((l) => ({
    from: id(l.from),
    to: id(l.to),
    label: cut(caption(l, map.byId.get(l.to)), 80),
    requires: l.requires ? id(l.requires) : 'None',
    mark: !!l.pin,
    x: l.pin?.x ?? 50,
    y: l.pin?.y ?? 50,
  }))
  const sceneFields = [
    choice('id', 'Scene key', keys),
    field('title', 'Scene title'),
    field('text', 'Narration'),
    field('tint', 'Scene color', 'color'),
    choice('art', 'Illustration', ['none', ...assets.map((a) => a.key)]),
  ]
  const exitFields = [
    choice('from', 'From scene', keys),
    choice('to', 'Go to scene', keys),
    field('label', 'Choice label'),
    choice('requires', 'Visit first', ['None', ...keys]),
    field('mark', 'Show marker', 'toggle'),
    percent('x', 'Marker X (%)'),
    percent('y', 'Marker Y (%)'),
  ]
  const game = readCartridge({
    id: uid(),
    title: cut(p.name, 100) || 'Canvas story',
    description: 'Choose your route to an ending. Tap a choice or marker, or use the arrow keys and Space.',
    controls: [],
    assets: assets.length ? assets : undefined,
    code: runStory,
    modules: [
      { name: 'journey.js', code: journey },
      { name: 'picture.js', code: picture },
    ],
    systems: [
      {
        kind: 'table',
        title: 'Story scenes',
        key: 'storyScenes',
        fields: sceneFields,
        value: scenes,
        description:
          'The first row opens the story. Change narration, artwork and colors. Keep each scene key unique.',
      },
      {
        kind: 'table',
        title: 'Story choices',
        key: 'storyChoices',
        fields: exitFields,
        value: options,
        description:
          'Connect scenes, set labels and require earlier visits. A scene with no outgoing choices is an ending.',
      },
    ],
  })
  if (!game)
    throw Error('This game exceeds the data or image limits. Try fewer scenes, shorter text or the text version.')
  const checks: Check[] = []
  for (const end of map.routes.keys()) {
    const check = pathCheck(map, end, id(end))
    if (check) checks.push(check)
  }
  return { game: { ...game, kind: 'game' as const }, checks }
}
