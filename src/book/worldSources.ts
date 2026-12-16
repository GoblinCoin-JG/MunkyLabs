import type { Project } from '../types.ts'
import type { Item } from './world.ts'
import type { Row } from '../engine/cartridge/systems.ts'
import { currentGame } from '../model.ts'
import { expected } from '../checks/model.ts'
import { checkLink, evidenceFor } from './results.ts'
import { toolConnections } from '../workshop/connections.ts'
import { interactionData } from '../workshop/interactions.ts'
import { storyTables } from '../canvas/storyData.ts'
import { brokenLink, resolveLinks } from '../custom/bindings.ts'
import { variableName } from '../custom/experiment.ts'
import { resolveExperiment } from '../custom/savedExperiments.ts'

export const worldKey = (...parts: (string | number)[]) => JSON.stringify(parts)
const key = worldKey

type Guide = {
  add: (item: Item) => void
  link: (from: string, label: string, to: string) => void
  facts: Map<string, string>
  rows: Map<Row, string>
}

// Only use connections the studio can verify. Game code, terms used in a
// title or hint, and row positions by themselves do not establish a link.
export function studioSubjects(p: Project, { add, link, facts, rows }: Guide) {
  const game = currentGame(p)
  const taskTargets = new Map<string, string>()
  for (const c of p.cards) taskTargets.set('card/' + c.id, key('card', c.id))
  for (const b of p.beats) taskTargets.set('beat/' + b.id, key('beat', b.id))
  for (const s of p.sections) taskTargets.set('section/' + s.id, key('section', s.id))
  if (game) {
    for (const s of game.systems || [])
      taskTargets.set('system/' + game.id + '/' + s.key, key('system', game.id, s.key))
    for (const asset of game.assets || [])
      facts.set('art/' + game.id + '/' + asset.key, key('sprite', game.id, asset.key))
    for (const c of game.controls) {
      const id = key('control', game.id, c.key)
      facts.set('control/' + game.id + '/' + c.key, id)
      add({
        id,
        kind: 'Game control',
        title: c.label,
        summary: c.value + ' · Range ' + c.min + ' to ' + c.max,
        open: ['play'],
      })
    }
    for (const test of p.playtests || []) {
      if (test.gameId !== game.id) continue
      const id = key('check', game.id, test.id)
      facts.set(checkLink(test), id)
      taskTargets.set(checkLink(test), id)
      const goal = test.expect
      const system = goal.kind === 'state' ? game.systems?.find((s) => s.key === goal.system) : undefined
      const state =
        goal.kind === 'state' && system?.kind === 'behavior'
          ? system.value.find((r) => r.id === goal.state)
          : undefined
      const group = goal.kind === 'state' && !state ? 'Missing state' : evidenceFor(p, test).status
      add({
        id,
        kind: 'Playtest check',
        title: test.name,
        group,
        summary:
          expected(goal, game) + ' · ' + test.steps.length + (test.steps.length === 1 ? ' action' : ' actions'),
        destination: { kind: 'check', id: test.id },
      })
      const target = state && rows.get(state)
      if (target) link(id, 'Expects', target)
    }
    for (const e of p.experiments || []) {
      if (e.gameId !== game.id) continue
      const id = key('experiment', game.id, e.id)
      const info: Item = {
        id,
        kind: 'Experiment',
        title: e.title,
        summary: e.description,
        destination: { kind: 'experiment', id: e.id },
      }
      let subject: string | undefined
      try {
        const {
          selection: { variable, at },
          notes,
        } = resolveExperiment(p, e)
        const { system, field } = variable
        subject = !system
          ? key('control', game.id, field.key)
          : system.kind === 'fields'
            ? key('field', game.id, system.key, field.key)
            : system.kind === 'grid' || e.fixed
              ? key('system', game.id, system.key)
              : rows.get(system.value[at])
        info.summary = [variableName(variable, at), ...notes].join(' · ')
      } catch (err) {
        info.group = 'Reconnect'
        info.summary = (err as Error).message
      }
      add(info)
      if (subject) link(id, 'Varies', subject)
      for (const c of e.checks) link(id, 'Replays', key('check', game.id, c.id))
    }
    const actions = interactionData(game)
    if (actions) {
      const roles = new Map(actions.rules.value.map((r) => [r.id, rows.get(r)]))
      for (const r of actions.rules.value) {
        const from = rows.get(r),
          to = roles.get(r.needs)
        if (from && to && r.action !== 'Scenery') link(from, 'Requires', to)
      }
      for (const o of actions.layout.value) {
        const from = roles.get(o.role),
          to = rows.get(o)
        if (from && to) link(from, 'Applies to', to)
      }
    }
    const story = storyTables(game)
    if (story) {
      const scenes = new Map(story.scenes.value.map((r) => [r.id, rows.get(r)]))
      for (const s of story.scenes.value) {
        const id = rows.get(s)
        if (id && s.art !== 'none') link(id, 'Uses artwork', key('sprite', game.id, String(s.art)))
      }
      for (const c of story.choices.value) {
        const id = rows.get(c),
          from = scenes.get(c.from),
          to = scenes.get(c.to),
          required = scenes.get(c.requires)
        if (!id) continue
        if (from) link(from, 'Offers', id)
        if (to) link(id, 'Leads to', to)
        if (required && c.requires !== 'None') link(id, 'Requires', required)
      }
    }
  }
  for (const tool of p.cartridges || []) {
    if (tool.kind !== 'tool') continue
    const id = key('tool', tool.id)
    taskTargets.set('tool/' + tool.id, id)
    const { edits, reads, access, state } = toolConnections(p, tool)
    add({
      id,
      kind: 'Custom tool',
      title: tool.title,
      group: state,
      summary: [tool.description, ...access].filter(Boolean).join(' · '),
      destination: { kind: 'tool', id: tool.id },
    })
    if (!game) continue
    for (const s of edits) link(id, 'Edits', key('system', game.id, s.key))
    for (const s of reads) link(id, 'Reads', key('system', game.id, s.key))
    for (const item of resolveLinks(p, tool)) {
      if (!brokenLink(item)) link(id, 'Adjusts', key('control', game.id, item.link.setting))
    }
  }
  for (const section of p.sections)
    for (const fact of section.factKeys || []) {
      const target = facts.get(fact)
      if (target) link(key('section', section.id), 'Tracks', target)
    }
  for (const t of p.tasks || []) {
    const id = key('task', t.id)
    const missing = t.links.filter((l) => !taskTargets.has(l.key)).map((l) => l.label)
    add({
      id,
      title: t.title,
      kind: 'Production task',
      group: t.phase,
      summary: [t.details, 'Done when · ' + t.goal, missing.length ? 'Missing links · ' + missing.join(', ') : '']
        .filter(Boolean)
        .join(' · '),
      open: ['doc', undefined, 'production/' + t.id],
    })
    for (const l of t.links) {
      const target = taskTargets.get(l.key)
      if (target) link(id, 'Linked to', target)
    }
  }
  for (const t of p.tasks || []) for (const a of t.after) link(key('task', t.id), 'Depends on', key('task', a))
}
