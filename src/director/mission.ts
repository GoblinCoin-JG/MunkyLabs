import { readSystems, sameSchema, type GameSystem, type Row } from '../engine/cartridge/systems.ts'
import type { Cartridge } from '../engine/cartridge/guide.ts'
import type { Beat } from './types.ts'

import {
  missionKey,
  missionLimit,
  buildFlow,
  hasPaths,
  type Flow,
  type Rule,
} from '../engine/cartridge/missionFlow.ts'
export { missionKey, missionLimit, hasPaths }
type Sequence =
  { flow: Flow; error?: undefined; id?: undefined } | { flow?: undefined; error: string; id?: string }

export function dependsOn(steps: Beat[], i: number) {
  return steps[i]?.objective?.unlock?.after ?? (i > 0 ? [steps[i - 1].id] : [])
}
export function requirement(steps: Beat[], i: number) {
  const parents = dependsOn(steps, i)
  if (!parents.length) return 'Available at the start'
  const names = parents.map((id) => steps.find((b) => b.id === id)?.title || 'Missing step')
  return 'After ' + names.join(steps[i].objective?.unlock?.mode === 'any' ? ' or ' : ' and ')
}
export function plannedFlow(steps: Beat[]): Sequence {
  if (!steps.length) return { error: 'Select steps to preview the mission.' }
  if (steps.length > missionLimit) return { error: 'Include at most ' + missionLimit + ' steps.' }
  const rules: Rule[] = []
  for (const [i, b] of steps.entries()) {
    const unlock = b.objective?.unlock
    const parents = dependsOn(steps, i)
    if (unlock && (unlock.mode === 'start') !== !parents.length)
      return {
        id: b.id,
        error: 'Review when “' + b.title + '” unlocks. Select a step or make it available at the start.',
      }
    const requires = parents.map((id) => steps.findIndex((t) => t.id === id) + 1).sort((a, b) => a - b)
    if (requires.includes(0))
      return {
        id: b.id,
        error: '“' + b.title + '” depends on a missing step. Include that beat or update its unlock rule.',
      }
    rules.push({ requires, match: unlock?.mode === 'any' ? 'Any' : 'All' })
  }
  const flow = buildFlow(rules)
  if (flow) return { flow }
  const loop = (root: number, at: number, seen: Set<number>): boolean => {
    if (seen.has(at)) return false
    seen.add(at)
    return rules[at - 1].requires.some((n) => n === root || loop(root, n, seen))
  }
  const blocked = steps.find((_, i) => loop(i + 1, i + 1, new Set()))
  return {
    id: blocked?.id,
    error: blocked
      ? 'Circular dependency at “' + blocked.title + '”. Remove one of the links.'
      : 'Select distinct steps for each unlock rule.',
  }
}
const labels = {
  beat: 'Beat ID',
  title: 'Scene',
  objective: 'Objective',
  trigger: 'Trigger',
  outcome: 'Outcome',
  target: 'Target object',
}
function fromRows(rows: Row[], branching = false) {
  return readSystems([
    {
      key: missionKey,
      title: 'Mission steps',
      kind: 'table',
      description: branching
        ? 'Complete available objectives. Finish every end step to win. Change the unlock rules in Storyboard.'
        : 'Work through the objectives in order. Changes here affect the game. Review any later sync from the storyboard.',
      fields: [
        ...Object.entries(labels).map(([key, label]) => ({ key, label, type: 'text' })),
        ...(branching
          ? [
              { key: 'requires', label: 'Required steps', type: 'text' },
              { key: 'match', label: 'Completion rule', type: 'choice', options: ['All', 'Any'] },
            ]
          : []),
      ],
      value: rows,
    },
  ])?.[0]
}
export function missionData(beats: Beat[], old?: GameSystem) {
  const steps = beats.filter((b) => b.objective)
  if (!steps.length || steps.length > missionLimit) return
  const branching = hasPaths(old) || steps.some((b) => b.objective?.unlock)
  const flow = branching ? plannedFlow(steps).flow : undefined
  if (branching && !flow) return
  const rows: Row[] = steps.map((b, i) => {
    const row: Row = {
      beat: b.id,
      title: b.title.slice(0, 180),
      objective: b.objective!.goal.trim(),
      trigger: b.objective!.trigger.trim(),
      outcome: b.objective!.outcome.trim(),
      target: b.objective!.target.trim(),
    }
    if (flow) {
      row.requires = flow.rules[i].requires.join(',')
      row.match = flow.rules[i].match
    }
    return row
  })
  return fromRows(rows, branching)
}
export function readMission(input: unknown) {
  const item = readSystems([input])?.[0]
  if (!item || item.kind !== 'table' || item.value.length > missionLimit) return
  const clean = fromRows(item.value, hasPaths(item))
  if (
    !clean ||
    !sameSchema(item, clean) ||
    !item.value.every((r) => String(r.beat).trim() && String(r.objective).trim() && String(r.trigger).trim()) ||
    new Set(item.value.map((r) => r.beat)).size !== item.value.length
  )
    return
  return clean
}
// Only a source revision can opt an existing linear game into the graph contract.
export function acceptsMission(previous: GameSystem, mission: GameSystem) {
  return sameSchema(previous, mission) || (!hasPaths(previous) && hasPaths(mission) && !!readMission(previous))
}
export function mergeMission(game: Cartridge, mission: GameSystem) {
  const old = game.systems || []
  const previous = old.find((s) => s.key === missionKey)
  if (previous && !acceptsMission(previous, mission))
    throw Error('The storyMission key belongs to another editor.')
  const systems = readSystems(previous ? old.map((s) => (s === previous ? mission : s)) : [...old, mission])
  if (!systems)
    throw Error('Make room for the Mission steps editor. Use up to six editors and shorten longer entries.')
  return { ...game, systems }
}
export function missionPrompt(game: string, count: number, branching = false) {
  if (branching)
    return (
      'Build the storyboard mission for ' +
      game +
      ' using the ' +
      count +
      ' attached steps. Use the engine mission progress and unlock rules. Show each available objective and its outcome. Complete steps only on their actual triggers. Let players choose between simultaneous objectives. Finish when all end steps are complete, even when an alternate route was skipped. Preserve the rest of the game and support restart.'
    )
  return (
    'Build the storyboard mission for ' +
    game +
    ' using the ' +
    count +
    ' attached steps. Follow the objectives in order, show what to do next, detect the actual triggers and show the outcomes. Let me play through to a clear ending and restart. Read the linked Mission steps in gameplay so I can change the sequence later.'
  )
}
export function objectiveFor(beat: Beat): NonNullable<Beat['objective']> {
  return {
    goal: (beat.title || 'Reach the next scene').slice(0, 180),
    trigger: beat.subject ? (beat.subject.screen ? 'Interact with ' : 'Reach ') + beat.subject.object : '',
    outcome: '',
    target: beat.subject?.object || '',
  }
}
