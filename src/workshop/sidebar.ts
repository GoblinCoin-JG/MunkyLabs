import { levelNames } from '../engine/levels.ts'
import { levelId } from './levelDesign.ts'
import { currentGame } from '../model.ts'
import type { Project } from '../types.ts'
import { systemNames } from './systems.ts'
import { toolConnections } from './connections.ts'

type Kind = 'plan' | 'built' | 'visual' | 'system' | 'experiment'
export type Shortcut = { kind: Kind; key: string; id: string; label: string; detail: string; icon: string }
export type Layout = { pinned: string[]; hidden: string[] }

export function shortcuts(project: Project, details = false) {
  const game = currentGame(project)
  const items: Shortcut[] = []
  if (!game && !project.concept) {
    const template = project.game.kind
    const id = levelId(template)
    items.push({
      kind: 'built',
      key: id,
      id,
      label: levelNames[template],
      detail: 'Template level',
      icon: template === 'puzzle' ? 'grid' : template === 'platformer' ? 'scenery' : 'path',
    })
    project.tools.forEach(({ id, title }, i) =>
      items.push({
        kind: 'built',
        key: 'built/' + id,
        id,
        label: title,
        detail: 'Template tool',
        icon: id === 'flight' || id === 'scenery' ? id : ['controls', 'orbit', 'tool'][i % 3],
      }),
    )
  }
  if (project.concept)
    for (const plan of project.editorPlans || []) {
      items.push({
        kind: 'plan',
        key: 'plan/' + plan.key,
        id: 'plan/' + plan.key,
        label: plan.title,
        detail: 'Editor plan · ' + systemNames[plan.kind],
        icon: plan.kind,
      })
    }
  for (const system of game?.systems || []) {
    items.push({
      kind: 'system',
      key: 'system/' + game!.id + '/' + system.key,
      id: 'system/' + system.key,
      label: system.title,
      detail: systemNames[system.kind],
      icon: system.kind,
    })
  }
  for (const tool of project.cartridges || []) {
    if (tool.kind !== 'tool') continue
    const info = details ? toolConnections(project, tool) : undefined
    items.push({
      kind: 'visual',
      key: 'visual/' + tool.id,
      id: tool.id,
      label: tool.title,
      detail: info ? ['Custom tool', info.state, ...info.access].join(' · ') : 'Custom tool',
      icon: 'tool',
    })
  }
  for (const e of project.experiments || [])
    if (game?.id === e.gameId)
      items.push({
        kind: 'experiment',
        key: 'experiment/' + e.id,
        id: 'experiment/' + e.id,
        label: e.title,
        detail: 'Balance experiment · ' + e.description,
        icon: 'experiment',
      })
  return items
}

export function organize(items: Shortcut[], prefs?: Layout) {
  const lookup = new Map(items.map((i) => [i.key, i]))
  const take = (keys: string[]) =>
    keys.flatMap((k) => {
      const item = lookup.get(k)
      if (!item) return []
      lookup.delete(k)
      return [item]
    })
  const pinned = take(prefs?.pinned || [])
  const hidden = take(prefs?.hidden || [])
  return { pinned, hidden, shown: [...lookup.values()] }
}
export function positionTool(
  layout: Layout,
  key: string,
  change: 'pin' | 'hide' | 'show' | 'up' | 'down',
): Layout {
  const index = layout.pinned.indexOf(key)
  const pinned = layout.pinned.filter((k) => k !== key)
  const hidden = layout.hidden.filter((k) => k !== key)
  if (change === 'pin') pinned.push(key)
  if (change === 'hide') hidden.push(key)
  if (change === 'up' || change === 'down') {
    if (index === -1) return layout
    pinned.splice(Math.max(0, index + (change === 'up' ? -1 : 1)), 0, key)
  }
  return { pinned, hidden }
}
