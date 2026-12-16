import type { Cartridge } from '../engine/cartridge/guide.ts'
import { systemLimit, type GameSystem } from '../engine/cartridge/systems.ts'
import { sectionName } from '../model.ts'
import { editorBrief, suggestions, systemNames, type Build } from './systems.ts'

type Idea = { title: string; purpose: string; brief: string }
export type ToolIdea = Idea &
  ({ type: 'tool'; system: string; inputs?: string[] } | { type: 'editor'; kind: GameSystem['kind'] })
const label = (value: unknown, n: number): value is string =>
  typeof value === 'string' && !!value.trim() && !value.includes('\0') && value.length <= n
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
export function readIdeas(value: unknown, game: Cartridge): ToolIdea[] | undefined {
  if (!Array.isArray(value) || !value.length || value.length > 4) return
  const keys = new Set(game.systems?.map((s) => s.key))
  const titles = new Set<string>()
  const result: ToolIdea[] = []
  for (const v of value) {
    if (
      !object(v) ||
      !label(v.title, 90) ||
      !sectionName(v.title) ||
      titles.has(sectionName(v.title)) ||
      !label(v.purpose, 340) ||
      !label(v.brief, 1600)
    )
      return
    titles.add(sectionName(v.title))
    const base = { title: v.title.trim(), purpose: v.purpose.trim(), brief: v.brief.trim() }
    if (v.type === 'tool') {
      if (Object.keys(v).some((k) => !['type', 'title', 'purpose', 'brief', 'system', 'inputs'].includes(k)))
        return
      if (typeof v.system !== 'string' || !keys.has(v.system)) return
      const inputs = v.inputs === undefined ? [] : v.inputs
      if (
        !Array.isArray(inputs) ||
        inputs.length >= systemLimit ||
        !inputs.every((k) => keys.has(k)) ||
        new Set([v.system, ...inputs]).size !== inputs.length + 1
      )
        return
      result.push({ ...base, type: 'tool', system: v.system, ...(inputs.length ? { inputs: [...inputs] } : {}) })
    } else if (v.type === 'editor' && keys.size < systemLimit) {
      if (Object.keys(v).some((k) => !['type', 'title', 'purpose', 'brief', 'kind'].includes(k))) return
      if (typeof v.kind !== 'string' || !Object.hasOwn(systemNames, v.kind)) return
      result.push({ ...base, type: 'editor', kind: v.kind as GameSystem['kind'] })
    } else return
  }
  return result
}

export function localIdeas(game: Build): ToolIdea[] {
  const items: ToolIdea[] = []
  for (const s of game.systems || []) {
    const table = s.kind === 'table'
    const amounts = table ? s.fields.filter((f) => f.type === 'number').map((f) => f.label) : []
    const use = amounts.slice(0, 3).join(', ')
    const details = {
      grid: [
        'Map overview',
        'Compare connected areas, isolate pockets of matching tiles and mark gaps. Let me repaint a cell from the overview.',
      ],
      table: use
        ? [
            'Balance chart',
            'Plot ' +
              use +
              ' for the actual entries. Let me select a bar and adjust its value, compare the change and reset it.',
          ]
        : [
            'Card gallery',
            'Browse the existing entries as cards. Group them by their properties and edit an entry in place.',
          ],
      fields: [
        'Rule preview',
        'Illustrate how the current rules interact. Let me try a different combination and show the differences.',
      ],
      path: [
        'Route analysis',
        'Compare distances between stops, mark the longest stretch and recalculate when I drag a point.',
      ],
      behavior: [
        'Timing study',
        'Compare the time it takes to reach each state, including loops. Let me adjust existing timers and preview the new pace.',
      ],
      stage: [
        'Check spacing',
        'Highlight overlaps or small tap targets. Let me nudge selected objects without changing their layer order.',
      ],
      scene: [
        'Floor plan',
        'Show the layout from above. Find objects that overlap on the ground plane and let me adjust the spacing.',
      ],
    }[s.kind]
    items.push({
      type: 'tool',
      system: s.key,
      title: (s.title + ' · ' + details[0]).slice(0, 90),
      purpose: details[1],
      brief: editorBrief(game, s) + ' ' + details[1],
    })
  }
  if ((game.systems?.length || 0) < systemLimit) {
    for (const suggestion of suggestions(game))
      items.push({
        type: 'editor',
        kind: suggestion.kind,
        title: suggestion.name,
        purpose: suggestion.detail,
        brief: suggestion.detail,
      })
  }
  return items
}

export function ideaBrief(idea: ToolIdea) {
  return (
    (idea.type === 'tool' ? 'Build a visual tool called “' : 'Add a game editor called “') +
    idea.title +
    '”. ' +
    idea.brief +
    ' ' +
    (idea.type === 'tool'
      ? 'Use the selected game data and actual game rules. Label assumptions and let me review any edits.'
      : 'Use a ' +
        idea.kind +
        ' system in actual gameplay. Preserve existing game data, controls, art and other mechanics.')
  )
}
