import type { Cartridge } from '../engine/cartridge/guide.ts'
import { readSystems, systemLimit, type GameSystem } from '../engine/cartridge/systems.ts'

// These plans are author-defined data. The workshop uses primitives until
// the game owns its own slots for imported imagery and models.
const reserved = ['storyScenes', 'storyChoices', 'storyMission']
export function readPlans(input: unknown) {
  const plans = readSystems(input)
  if (
    !plans ||
    plans.some(
      (p) =>
        reserved.includes(p.key) ||
        (p.kind === 'stage' && p.value.some((v) => v.shape.startsWith('art'))) ||
        (p.kind === 'scene' && p.value.some((v) => String(v.shape).startsWith('model'))),
    )
  )
    return
  return plans
}
export const samePlan = (a: GameSystem, b: GameSystem) =>
  a === b || JSON.stringify(readSystems([a])) === JSON.stringify(readSystems([b]))

// The sketch saved in the workshop stays authoritative. A model can use it
// and add source, but cannot rename it or replace its draft values.
export function installPlans(game: Cartridge, plans: GameSystem[], prior?: Cartridge) {
  const byKey = new Map(game.systems?.map((s) => [s.key, s]))
  for (const s of prior?.systems || []) if (!byKey.has(s.key)) byKey.set(s.key, s)
  for (const s of plans) byKey.set(s.key, s)
  const systems = readSystems([...byKey.values()])
  if (!systems)
    throw Error(
      'Make room for the selected plans. A game supports up to ' +
        systemLimit +
        ' editors and 32,000 characters of editor data.',
    )
  return { ...game, systems }
}

export function planProblem(previous: Cartridge | undefined, plans: GameSystem[], mission?: GameSystem) {
  if (!plans.length) return
  const byKey = new Map(previous?.systems?.map((s) => [s.key, s]))
  if (mission) byKey.set(mission.key, mission)
  for (const p of plans) {
    const present = byKey.get(p.key)
    if (present && !samePlan(present, p))
      return (
        'This game already has a different editor using “' +
        present.title +
        '”. Choose another plan or refresh your draft.'
      )
    byKey.set(p.key, p)
  }
  if (byKey.size > systemLimit) return 'The game can hold six editors. Uncheck a plan or remove an editor first.'
  if (!readSystems([...byKey.values()])) return 'Reduce the selected data to fit the 32,000 character game limit.'
}

export function plansAfterApply(
  plans: GameSystem[] | undefined,
  selected: GameSystem[] | undefined,
  game: Cartridge,
) {
  if (!plans?.length || !selected?.length) return {}
  // A plan may have changed or been removed in another view. Never consume
  // a newer plan just because its key matches an earlier generation.
  const remaining = plans.filter(
    (plan) =>
      !selected.some((s) => s.key === plan.key && samePlan(s, plan)) ||
      !game.systems?.some((s) => s.key === plan.key && samePlan(s, plan)),
  )
  return remaining.length === plans.length ? {} : { editorPlans: remaining }
}

export function planBrief(plan: GameSystem, name: string, existing: boolean, concept?: string) {
  return [
    existing
      ? 'Extend ' + name + ' while preserving the rest of the game.'
      : concept?.trim().slice(0, 4000) || 'Make a playable first version of ' + name + '.',
    'Use my “' + plan.title + '” editor plan in actual gameplay. ' + (plan.description || ''),
    'Make the effect of changing these values easy to test. Keep the supplied data and editor intact.',
  ].join('\n')
}
