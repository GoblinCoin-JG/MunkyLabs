import type { Project } from '../../src/types.ts'
import type { StoredCheck } from '../../src/checks/model.ts'
import { currentGame } from '../../src/model.ts'
import { variables } from '../../src/custom/experiment.ts'
import { storeExperiment } from '../../src/custom/savedExperiments.ts'
import { worldKey } from '../../src/book/world.ts'
import { visual, crops, route, weather } from './systems.ts'

export function addFestival(p: Project) {
  const game = currentGame(p)!
  const check: StoredCheck = {
    gameId: game.id,
    id: 'sell',
    name: 'Mint sale',
    steps: [{ frames: 1, keys: ['Space'] }],
    expect: { kind: 'score', minimum: 4 },
  }
  p.playtests = [check]
  p.cartridges!.push({
    ...visual,
    editor: { gameId: game.id, system: crops, inputs: [route, weather], editableInputs: [weather.key] },
  })
  p.sections.push({
    id: 'price',
    title: 'Season prices',
    body: 'Keep the market fair in every season.',
    status: 'Approved',
    locked: true,
    factKeys: ['system/farm/crops', 'check/farm/sell'],
  })
  p.tasks = [
    {
      id: 'first',
      title: 'Tune the harvest',
      details: 'Balance pay for each sale',
      goal: 'The fair supports small crops',
      links: [{ key: 'section/price', label: 'Season prices' }],
      phase: 'In review',
      after: [],
    },
    {
      id: 'later',
      title: 'Stage the festival',
      details: 'Choose a venue',
      goal: 'Unlock a celebration',
      links: [],
      phase: 'Planned',
      after: ['first'],
    },
  ]
  const variable = variables(game).find((v) => v.id === 'data/crops/price')!
  const { experiments } = storeExperiment(
    p,
    { selection: { variable, at: 0, range: { count: 4, start: '2', end: '5' }, picked: [] }, checks: [check] },
    'Mint price study',
  )
  p.experiments = experiments
  const keeper = { id: 'own/keeper', title: 'Rita' }
  p.world = {
    notes: [{ ...keeper, kind: 'Character', body: 'Owns a fruit stand' }],
    links: [
      { from: keeper, label: 'Manages', to: { id: worldKey('system', game.id, crops.key), title: crops.title } },
    ],
  }
}
