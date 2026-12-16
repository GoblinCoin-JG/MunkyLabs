import type { GameKind, GameSettings, ToolKey } from '../ai/types'
import type { StudioTool } from '../types'

export type Tuning = Partial<Pick<GameSettings, ToolKey>>
type Field = {
  title: string
  options?: string[]
  min?: number
  max?: number
  step?: number
}
const range = { min: 0.3, max: 3, step: 0.05 }
export const fields: Record<ToolKey, Field> = {
  speed: { title: 'Speed', ...range },
  turning: { title: 'Turn response', ...range },
  gravity: { title: 'Gravity', ...range },
  boost: { title: 'Boost', ...range },
  goal: { title: 'Target count', min: 1, max: 30, step: 1 },
  timeOfDay: { title: 'Lighting', options: ['day', 'sunset', 'night'] },
  density: { title: 'Scenery density', ...range },
  collectible: { title: 'Collectible', options: ['letter', 'star', 'gem'] },
  seed: { title: 'World seed', min: -2147483648, max: 2147483647, step: 1 },
  sky: { title: 'Sky color' },
  accent: { title: 'Accent color' },
}

const allKeys = Object.keys(fields) as ToolKey[]
export function supported(kind: GameKind) {
  if (kind === 'puzzle') return allKeys.filter((k) => ['goal', 'timeOfDay', 'seed', 'sky', 'accent'].includes(k))
  if (kind === 'platformer') return allKeys.filter((k) => k !== 'turning' && k !== 'boost')
  return allKeys
}
export function name(key: ToolKey, kind: GameKind) {
  if (kind === 'puzzle' && key === 'goal') return 'Grid size'
  if (kind === 'puzzle' && key === 'seed') return 'Puzzle seed'
  return fields[key].title
}

export function valueOf(key: ToolKey, game: Tuning) {
  return game[key] ?? (key === 'timeOfDay' ? 'day' : key === 'collectible' ? 'letter' : 1)
}

export function gridSize(goal: number) {
  return Math.max(2, Math.floor(Math.sqrt(goal)))
}

export function describe(k: ToolKey, value: number | string, kind: GameKind) {
  if (k === 'goal' && kind === 'puzzle') {
    const size = gridSize(Number(value))
    return size + ' × ' + size
  }
  if (typeof value === 'string') return value[0].toUpperCase() + value.slice(1)
  return k === 'goal' || k === 'seed' ? String(value) : value.toFixed(2) + '×'
}

// Library entries and generated presets are data only. A preset cannot silently
// change the game title, game type, missions or controls outside this tool.
export function controlsOnly(keys: ToolKey[], source: unknown): Tuning {
  if (source == null || typeof source !== 'object') return {}
  const values = source as Record<string, unknown>
  const result: Tuning = {}
  for (const key of keys) {
    const value = values[key]
    const { min, max, step, options } = fields[key]
    if (min != null && max != null) {
      if (typeof value !== 'number' || !Number.isFinite(value)) continue
      Object.assign(result, { [key]: Math.min(max, Math.max(min, step === 1 ? Math.round(value) : value)) })
    } else if (typeof value === 'string' && (options ? options.includes(value) : /^#[\da-f]{6}$/i.test(value))) {
      Object.assign(result, { [key]: value })
    }
  }
  return result
}

export function adaptTool(input: unknown, kind: GameKind): StudioTool | undefined {
  if (!input || typeof input !== 'object') return
  const tool = input as StudioTool
  if (
    typeof tool.title !== 'string' ||
    !tool.title.trim() ||
    !Array.isArray(tool.keys) ||
    typeof tool.id !== 'string'
  )
    return
  const allowed = supported(kind)
  const keys = [...new Set(tool.keys.filter((k) => allowed.includes(k)))]
  if (!keys.length) return
  const presets: StudioTool['presets'] = []
  if (Array.isArray(tool.presets)) {
    for (const p of tool.presets) {
      if (typeof p?.label !== 'string' || !p.label.trim()) continue
      const settings = controlsOnly(keys, p.settings)
      if (Object.keys(settings).length) presets.push({ label: p.label, settings })
    }
  }
  return { id: tool.id, title: tool.title, keys, presets }
}

export function snapshot(keys: ToolKey[], game: GameSettings): Tuning {
  return Object.fromEntries(keys.map((k) => [k, valueOf(k, game)]))
}

export function initialTool(kind: GameKind): StudioTool {
  const id = 'starter-' + kind
  if (kind === 'puzzle')
    return {
      id,
      title: 'Puzzle lab',
      keys: ['goal', 'seed', 'timeOfDay', 'accent', 'sky'],
      presets: [
        { label: 'First steps', settings: { goal: 4, seed: 13, timeOfDay: 'day' } },
        { label: 'Brain teaser', settings: { goal: 16, seed: 29, timeOfDay: 'sunset' } },
        { label: 'Midnight challenge', settings: { goal: 25, seed: 87, timeOfDay: 'night' } },
      ],
    }
  if (kind === 'platformer')
    return {
      id,
      title: 'Movement lab',
      keys: ['speed', 'gravity', 'goal', 'collectible', 'timeOfDay'],
      presets: [
        { label: 'Moonwalk', settings: { speed: 0.8, gravity: 0.5 } },
        { label: 'Classic jumps', settings: { speed: 1, gravity: 1 } },
        { label: 'Speed run', settings: { speed: 1.65, gravity: 1.3 } },
      ],
    }
  return {
    id,
    title: 'Flight lab',
    keys: ['speed', 'turning', 'gravity', 'boost', 'timeOfDay', 'density'],
    presets: [
      { label: 'Gentle glide', settings: { speed: 0.65, turning: 0.85, gravity: 0.5, boost: 0.9 } },
      { label: 'Cruise', settings: { speed: 1, turning: 1, gravity: 1, boost: 1 } },
      { label: 'Quick turns', settings: { speed: 1.5, turning: 1.8, gravity: 0.95, boost: 1.45 } },
    ],
  }
}

const storageKey = 'munkylabs:workshop:library:v1'
export function readLibrary() {
  const parsed: unknown = JSON.parse(localStorage.getItem(storageKey) || '[]')
  if (!Array.isArray(parsed)) throw Error('Invalid tool library')
  // The flight editor supports the full superset of available controls.
  return parsed.map((item) => adaptTool(item, 'flight3d')).filter((t): t is StudioTool => !!t)
}
export function writeLibrary(tools: StudioTool[]) {
  localStorage.setItem(storageKey, JSON.stringify(tools))
}
