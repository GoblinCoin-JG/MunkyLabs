import type { Project } from '../types.ts'
import { readPlan, toolKeys } from './validate.ts'
import { readCartridge } from './cartridge.ts'

// Decode known properties into fresh objects. Do not merge a raw backup into live state.
type Read = (value: unknown, path: string) => unknown
const invalid = (path: string): never => {
  throw new Error('Invalid project backup at ' + path + '.')
}
function check(test: (value: unknown) => boolean): Read {
  return (value, path) => (test(value) ? value : invalid(path))
}
function object(fields: Record<string, Read>): Read {
  return (value, path) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid(path)
    const row: Record<string, unknown> = {}
    for (const [field, read] of Object.entries(fields)) {
      const result = read((value as Record<string, unknown>)[field], path + '.' + field)
      if (result !== undefined) row[field] = result
    }
    return row
  }
}
const optional =
  (read: Read): Read =>
  (value, path) =>
    value === undefined ? undefined : read(value, path)
function list(read: Read, max = 2000, uniqueIds = false): Read {
  return (value, path) => {
    if (!Array.isArray(value) || value.length > max) return invalid(path)
    const parsed = value.map((item, i) => read(item, path + '[' + i + ']'))
    if (uniqueIds && new Set(parsed.map((row) => (row as { id: string }).id)).size !== parsed.length) invalid(path)
    return parsed
  }
}

const text = (max = 200000) => check((v) => typeof v === 'string' && v.length <= max)
const matches = (pattern: RegExp, max = 200) =>
  check((v) => typeof v === 'string' && v.length <= max && pattern.test(v))
const one = (...choices: string[]) => check((v) => typeof v === 'string' && choices.includes(v))
const num = (low: number, high: number, int = false) =>
  check(
    (v) => typeof v === 'number' && Number.isFinite(v) && v >= low && v <= high && (!int || Number.isInteger(v)),
  )
const flag = check((v) => typeof v === 'boolean')
const id = matches(/^[\w:-]+$/, 160)
const title = text(1000)
const color = matches(/^#[a-f0-9]{6}$/i)
const image = matches(
  /^(?:\/art\/[\w-]+\.(?:webp|png|jpe?g)|data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2})?$/i,
  16000000,
)
const kind = one('flight3d', 'flight2d', 'platformer', 'puzzle')
const coord = num(-100000, 100000)
const location = { x: coord, y: coord, z: coord }
const goal = num(1, 30, true)
const factor = num(0.3, 3)
const seed = num(-2147483648, 2147483647, true)
const tuning = {
  speed: optional(factor),
  gravity: optional(factor),
  goal: optional(goal),
  seed: optional(seed),
  turning: optional(factor),
  boost: optional(factor),
  density: optional(factor),
  timeOfDay: optional(one('day', 'sunset', 'night')),
  collectible: optional(one('letter', 'star', 'gem')),
  sky: optional(color),
  accent: optional(color),
}
const actions: Read = (value, path) => readPlan({ reply: 'Backup', actions: value })?.actions ?? invalid(path)
const cartridge: Read = (value, path) => {
  const data = readCartridge(value)
  if (!data) return invalid(path)
  const kind = one('game', 'tool')((value as Record<string, unknown>).kind, path + '.kind')
  return { ...data, kind }
}
const points: Read = (value, path) => {
  if (!Array.isArray(value) || value.length < 2 || value.length % 2) invalid(path)
  return list(num(0, 1), 100000)(value, path)
}
const read = object({
  id,
  name: title,
  description: text(),
  cover: image,
  game: object({
    ...tuning,
    title,
    kind,
    speed: factor,
    gravity: factor,
    goal,
    seed,
    sky: color,
    accent: color,
    objective: optional(text()),
    waypoints: optional(list(object({ ...location, yaw: optional(coord), label: title }))),
  }),
  accent: color,
  board: color,
  mode: one('Collaborator', 'Executor', 'Autonomous'),
  font: text(80),
  theme: optional(text(80)),
  artNotes: optional(text()),
  references: optional(list(object({ id, image, title, colors: list(color, 64) }), 1000, true)),
  cartridges: optional(list(cartridge, 1000, true)),
  cards: list(
    object({
      id,
      kind: one('image', 'text', 'note', 'drawing', 'palette'),
      x: coord,
      y: coord,
      w: num(1, 10000),
      h: num(1, 10000),
      title,
      text: optional(text(1000000)),
      image: optional(image),
      colors: optional(list(color, 64)),
      color: optional(color),
      rotate: optional(coord),
      locked: optional(flag),
    }),
    4000,
    true,
  ),
  links: list(object({ id, from: id, to: id }), 8000, true),
  tools: list(
    object({
      id,
      title,
      keys: list(one(...toolKeys), toolKeys.length),
      presets: list(object({ label: title, settings: object(tuning) }), 1000),
    }),
    1000,
    true,
  ),
  sections: list(
    object({
      id,
      title,
      body: text(),
      status: one('Proposed', 'Approved', 'Implemented', 'Verified'),
      locked: optional(flag),
      cardIds: optional(list(id)),
      factKeys: optional(list(title)),
    }),
    2000,
    true,
  ),
  beats: list(
    object({
      id,
      title,
      notes: text(),
      image,
      raw: optional(image),
      kind: optional(kind),
      seed: optional(seed),
      marks: optional(list(object({ kind: one('pen', 'arrow', 'box', 'circle'), color, points }))),
      waypoint: optional(flag),
      state: optional(
        object({
          ...location,
          yaw: coord,
          score: num(0, 2000, true),
          goal: num(0, 2000, true),
          won: flag,
          paused: flag,
          hint: text(),
          target: text(),
        }),
      ),
    }),
    2000,
    true,
  ),
  log: list(object({ at: num(0, 8640000000000000), reason: text() }), 100000),
  messages: list(
    object({
      id,
      role: one('user', 'assistant'),
      text: text(),
      image: optional(image),
      source: optional(one('codex', 'local', 'guide')),
      actions: optional(actions),
      applied: optional(flag),
      dismissed: optional(flag),
      context: optional(text()),
    }),
    20000,
    true,
  ),
})

export function parseProject(json: string): Project {
  const max = 100 * 1024 * 1024
  if (json.length > max || new Blob([json]).size > max) throw new Error('Choose a project backup under 100 MB.')
  let input: unknown
  try {
    input = JSON.parse(json)
  } catch {
    throw new Error('Choose a valid MunkyLabs project JSON file.')
  }
  const project = read(input, 'project') as Project
  const ids = new Set(project.cards.map((c) => c.id))
  if (project.links.some((l) => !ids.has(l.from) || !ids.has(l.to))) invalid('project.links')
  if (project.cards.some((c) => c.kind === 'palette' && !c.colors?.length)) invalid('project.cards')
  if (project.tools.some((t) => !t.keys.length || new Set(t.keys).size !== t.keys.length)) invalid('project.tools')
  return project
}
