import type { GameSettings, ToolKey, ToolPlan } from './types.ts'
import { bound } from './validate.ts'

const aliases: Record<ToolKey, RegExp> = {
  speed: /\b(speed|pace|velocity)\b/,
  gravity: /\b(gravity|weight|jump|lift)\b/,
  boost: /\b(boost|turbo)\b/,
  turning: /\b(turning?|steering|handling|agility)\b/,
  density: /\b(density|scenery|forest|foliage|clutter|islands)\b/,
  goal: /\b(goal|target|count|grid|difficulty|balance)\b/,
  sky: /\b(sky|clouds)\b/,
  accent: /\b(accent|paint)\b/,
  timeOfDay: /\b(sun(set|rise)?|day(light)?|night|dusk|time)\b/,
  collectible: /\b(collectibles?|letters?|gems?|stars?|rewards?|items)\b/,
  seed: /\b(seed|randomi[sz]er|pattern)\b/,
}

export function canTune(game: GameSettings, key: ToolKey) {
  if (game.kind === 'puzzle') return ['seed', 'sky', 'timeOfDay', 'goal', 'accent'].includes(key)
  if (game.kind === 'platformer') return key !== 'boost' && key !== 'turning'
  return true
}

/** Make presets relative to the current settings, including tools with a mix of controls. */
function preset(game: GameSettings, key: ToolKey, variant: -1 | 0 | 1) {
  const current = game[key]
  if (variant === 0) return current ?? (key === 'collectible' ? 'letter' : key === 'timeOfDay' ? 'day' : 1)
  switch (key) {
    case 'timeOfDay':
      return variant < 0 ? 'sunset' : 'night'
    case 'sky':
      return variant < 0 ? '#f2aa80' : '#26395a'
    case 'accent':
      return variant < 0 ? '#e0502f' : '#79dbc5'
    case 'collectible':
      return variant < 0 ? 'star' : 'gem'
    case 'goal':
      return game.kind === 'puzzle' ? (variant < 0 ? 4 : 25) : bound(key, game.goal + variant * 3)
    case 'seed':
      return bound(key, game.seed + variant * 17)
    default:
      return bound(key, (game[key] ?? 1) * (1 + variant * 0.35))
  }
}

export function toolFor(message: string, game: GameSettings): ToolPlan | undefined {
  const text = message.toLowerCase()
  const chosen = (Object.keys(aliases) as ToolKey[]).filter((key) => aliases[key].test(text))
  let title = 'Tuning desk'
  let choices: ToolKey[] = []
  let labels = ['Gentle', 'Current', 'Intense']
  if (/\b(weather|lighting|light|mood|daylight|atmosphere|colou?rs?|palette|sunset)\b/.test(text)) {
    title = 'Atmosphere lab'
    choices = ['timeOfDay', 'sky', 'accent']
    labels = ['Apricot dusk', 'Current', 'Moonrise']
  } else if (
    /\b(ship|flight|fly(ing)?|glid(e|er|ing)|movement|jump(s|ing)?|physics|handling|controls?|motion)\b/.test(text)
  ) {
    title = game.kind === 'platformer' ? 'Jump tuning' : 'Flight tuning'
    choices = ['speed', 'gravity', 'turning', 'boost']
  } else if (/\b(economy|mission|route|delivery|balanc(e|ing)|reward|difficulty|challenge)\b/.test(text)) {
    title = 'Challenge designer'
    choices = ['goal', 'collectible', 'speed', 'seed']
    labels = ['Intro', 'Current', 'Expert']
  } else if (/\b(island|environment|world|map|landscape|level|procedural)\b/.test(text)) {
    title = 'World builder'
    choices = ['seed', 'density', 'timeOfDay']
    labels = ['Quiet coast', 'Current', 'Dense wilds']
  } else if (/\bpuzzle\b/.test(text) || (!chosen.length && game.kind === 'puzzle')) {
    title = 'Puzzle designer'
    choices = ['goal', 'seed']
  } else if (chosen.length) {
    title = chosen.map((k) => (k === 'timeOfDay' ? 'lighting' : k)).join(' + ')
    title = title[0].toUpperCase() + title.slice(1) + ' lab'
  } else if (
    /\b(?:custom |new |my )?(?:tool|tuning tool|lab)[.!?]?$/.test(text) &&
    /^(?:please )?(?:create|build|add|make) (?:me )?(?:a |my )?(?:custom |new )?(?:tool|tuning tool|lab)[.!?]?$/.test(
      text,
    )
  ) {
    choices = ['speed', 'gravity', 'goal', 'timeOfDay']
  }
  const keys = Array.from(new Set([...chosen, ...choices])).filter((k) => canTune(game, k))
  if (!keys.length) return
  const custom = message.match(/(?:named|called|titled)\s+["“]?([^"”\n,]{1,70})/i)?.[1]
  return {
    title: (custom || title).slice(0, 72),
    keys,
    presets: ([-1, 0, 1] as const).map((i) => ({
      label: labels[i + 1],
      settings: Object.fromEntries(keys.map((key) => [key, preset(game, key, i)])),
    })),
  }
}
