import { scenes } from '../art/scenes.ts'
import { readLevel } from '../engine/levels.ts'
import { readPlans } from '../workshop/plans.ts'
import { readTasks } from '../book/tasks.ts'
import { actions as reviewActions, entryLimit, threadLimit } from '../review/model.ts'
import { posterPattern } from '../engine/presentation.ts'
import type { Project } from '../types.ts'
import { readPlan, toolKeys } from './validate.ts'
import { parseCheck, maxChecks } from '../checks/model.ts'
import { readModels, readSounds } from '../engine/cartridge/media.ts'
import { readCartridge } from './cartridge.ts'
import { worldLinks, worldNotes } from '../book/world.ts'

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
const shortcut = matches(
  /^(?:(?:built|visual|experiment)\/[\w:-]{1,160}|plan\/[A-Za-z]\w{0,31}|level\/(?:puzzle|platformer|flight2d|flight3d)|system\/[\w:-]{1,160}\/[A-Za-z]\w{0,31})$/,
  204,
)
const controlKey = check(
  (key) =>
    typeof key === 'string' &&
    /^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key) &&
    key !== 'prototype' &&
    !Object.hasOwn(Object.prototype, key),
)
const title = text(1000)
const subjectId = matches(/^(?:own\/[\w:-]{1,160}|\[.*\])$/, 3000)
const subjectName = matches(/\S/, 180)
const subject = object({ id: subjectId, title: subjectName })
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
  if ((kind === 'game' && data.editor) || (kind === 'tool' && data.systems)) return invalid(path)
  return { ...data, kind }
}
const playtest: Read = (value, path) => {
  const plan = parseCheck(value)
  if (!plan) return invalid(path)
  return { ...plan, ...(object({ id, gameId: id })(value, path) as { id: string; gameId: string }) }
}
const points: Read = (value, path) => {
  if (!Array.isArray(value) || value.length < 2 || value.length % 2) invalid(path)
  return list(num(0, 1), 100000)(value, path)
}
const focusPoint = object({ x: num(0, 100, true), y: num(0, 100, true) })
const fingerprint = matches(/^\d+\.[a-z0-9]+\.[a-z0-9]+$/, 64)
const feature = object({
  id,
  title: matches(/\S/, 120),
  intent: matches(/\S/, 1600),
  checks: matches(/\S/, 1600),
})
const build = object({
  key: matches(/^(?:concept|\d+\.[a-z0-9]+\.[a-z0-9]+)$/, 64),
  label: text(160),
  source: text(600),
  detail: text(600),
})
const at = num(0, 8640000000000000, true)
const feedback = list(
  object({
    id,
    at,
    feature,
    build,
    body: matches(/\S/, 3000),
    history: list(
      object({
        kind: one(...Object.keys(reviewActions)),
        at,
        build,
        body: text(3000),
        verify: optional(matches(/\S/, 1600)),
      }),
      entryLimit,
    ),
  }),
  threadLimit,
  true,
)
const read = object({
  reviewFeature: optional(feature),
  feedback: optional(feedback),
  id,
  name: title,
  description: text(),
  cover: image,
  players: optional(
    list(
      object({
        id: matches(/^(game:[\w:-]{1,160}|template:(flight3d|flight2d|platformer|puzzle))$/, 169),
        launch: flag,
        credit: text(80),
        instructions: text(480),
        poster: optional(matches(posterPattern, 10000000)),
        focus: optional(focusPoint),
        accent: color,
        score: flag,
        settings: flag,
        buttons: one('auto', 'on', 'off'),
        action: text(18),
      }),
      1004,
      true,
    ),
  ),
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
    level: optional((value, path) => readLevel(value) ?? invalid(path)),
    waypoints: optional(list(object({ ...location, yaw: optional(coord), label: title }))),
  }),
  accent: color,
  board: color,
  mode: one('Collaborator', 'Executor', 'Autonomous'),
  font: text(80),
  theme: optional(text(80)),
  backdrop: optional(one(...scenes)),
  coverFocus: optional(focusPoint),
  artNotes: optional(text()),
  gamePalette: optional(
    object({ background: color, surface: color, ink: color, accent: color, highlight: color }),
  ),
  references: optional(list(object({ id, image, title, colors: list(color, 64) }), 1000, true)),
  mediaLibrary: optional(
    object({
      models: optional((value, path) => readModels(value) ?? invalid(path)),
      sounds: optional((value, path) => readSounds(value) ?? invalid(path)),
    }),
  ),
  cartridges: optional(list(cartridge, 1000, true)),
  playtests: optional(list(playtest, maxChecks, true)),
  editorPlans: optional((value, path) => readPlans(value) ?? invalid(path)),
  tasks: optional((value, path) => readTasks(value) ?? invalid(path)),
  experiments: optional(
    list(
      object({
        id,
        gameId: id,
        title: matches(/\S/, 64),
        description: text(320),
        parameter: matches(/^(?:control\/[A-Za-z]\w{0,31}|data\/[A-Za-z]\w{0,31}\/[A-Za-z]\w{0,31})$/, 80),
        schema: fingerprint,
        subject: fingerprint,
        fixed: optional(flag),
        order: matches(/^(?:\d+\.[a-z0-9]+\.[a-z0-9]+)?$/, 64),
        at: num(0, 1535, true),
        start: num(-1e6, 1e6),
        end: num(-1e6, 1e6),
        samples: num(2, 8, true),
        picked: list(text(60), 9),
        checks: list(object({ id, version: fingerprint }), 3, true),
      }),
      48,
      true,
    ),
  ),
  checkResults: optional(
    list(
      object({
        id,
        gameId: id,
        game: matches(/^\d+\.[a-z0-9]+\.[a-z0-9]+$/, 64),
        check: matches(/^\d+\.[a-z0-9]+\.[a-z0-9]+$/, 64),
        time: num(0, 8640000000000000, true),
        passed: flag,
        detail: text(400),
      }),
      maxChecks,
      true,
    ),
  ),
  concept: optional(flag),
  toolLayout: optional(object({ pinned: list(shortcut, 8000), hidden: list(shortcut, 8000) })),
  toolBindings: optional(
    list(object({ toolId: id, control: controlKey, gameId: id, setting: controlKey }), 12000),
  ),
  activeGameId: optional(id),
  cards: list(
    object({
      id,
      kind: one('image', 'text', 'note', 'drawing', 'palette'),
      toolIdea: optional((value, path) => {
        const idea = object({ game: id, system: optional(controlKey), inputs: optional(list(controlKey, 5)) })(
          value,
          path,
        ) as { system?: string; inputs?: string[] }
        if (
          idea.inputs &&
          (!idea.system || new Set([idea.system, ...idea.inputs]).size !== idea.inputs.length + 1)
        )
          return invalid(path)
        return idea
      }),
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
  storyStart: optional(id),
  storyBuild: optional(
    object({
      gameId: id,
      source: text(64),
      version: text(64),
      illustrations: flag,
      checks: list(object({ id, version: text(64) }), maxChecks, true),
    }),
  ),
  links: list(
    object({
      id,
      from: id,
      to: id,
      label: optional(text(80)),
      requires: optional(id),
      skip: optional(flag),
      pin: optional(object({ x: num(0, 100, true), y: num(0, 100, true) })),
    }),
    8000,
    true,
  ),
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
  world: optional(
    object({
      notes: list(
        object({
          id: subjectId,
          title: subjectName,
          kind: matches(/\S/, 48),
          body: text(4000),
          picture: optional(subject),
        }),
        worldNotes,
        true,
      ),
      links: list(object({ from: subject, label: matches(/\S/, 72), to: subject }), worldLinks),
    }),
  ),
  readings: optional(
    list(
      object({
        id,
        values: list(object({ key: text(1010), label: text(200), value: text(200), signature: text(40) }), 4000),
      }),
      2000,
      true,
    ),
  ),
  sections: list(
    object({
      id,
      title,
      body: text(),
      status: one('Proposed', 'Approved', 'Implemented', 'Verified'),
      locked: optional(flag),
      interviewKey: optional(one('feel', 'pillars', 'style', 'rules')),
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
      subject: optional(
        object({
          object: text(80),
          layout: optional(text(32)),
          game: text(160),
          screen: optional(
            object({
              x: num(0, 960, true),
              y: num(0, 540, true),
              entry: optional(subjectId),
              cell: optional(object({ row: num(0, 31, true), column: num(0, 47, true) })),
            }),
          ),
        }),
      ),
      objective: optional(
        object({
          goal: text(180),
          trigger: text(180),
          outcome: text(180),
          target: text(180),
          unlock: optional(object({ mode: one('start', 'all', 'any'), after: list(id, 15) })),
        }),
      ),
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
  log: list(
    object({ at: num(0, 8640000000000000), reason: text(), details: optional(list(text(240), 11)) }),
    100000,
  ),
  messages: list(
    object({
      id,
      role: one('user', 'assistant'),
      text: text(),
      image: optional(image),
      source: optional(one('codex', 'local', 'guide')),
      actions: optional(actions),
      planGame: optional(id),
      kept: optional(list(num(1, 6, true), 6)),
      target: optional(
        object({ gameId: id, summary: optional(text(2200)), version: matches(/^\d+\.[a-z0-9]+\.[a-z0-9]+$/, 48) }),
      ),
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
  return validateProject(input)
}

// The archive reader checks byte limits before expanding shared strings.
export function validateProject(input: unknown): Project {
  const project = read(input, 'project') as Project
  if (
    project.activeGameId &&
    (project.concept || !project.cartridges?.some((c) => c.kind === 'game' && c.id === project.activeGameId))
  )
    invalid('project.activeGameId')
  for (const message of project.messages) {
    const action = message.actions?.[0]
    const { kept } = message
    if (
      kept &&
      (!message.applied ||
        action?.type !== 'planWork' ||
        !kept.length ||
        new Set(kept).size !== kept.length ||
        kept.some((i) => i > action.steps.length))
    )
      invalid('project.messages.kept')
  }
  if (project.world) {
    const edges = new Set<string>()
    for (const link of project.world.links) {
      const key = JSON.stringify([link.from.id, link.label.trim().toLowerCase(), link.to.id])
      if (link.from.id === link.to.id || edges.has(key)) invalid('project.world.links')
      edges.add(key)
    }
    if (project.world.notes.some((note) => note.id === note.picture?.id)) invalid('project.world.notes')
  }
  for (const e of project.experiments || []) {
    if (
      !e.checks.length ||
      new Set(e.picked).size !== e.picked.length ||
      !project.cartridges?.some((g) => g.kind === 'game' && g.id === e.gameId)
    )
      invalid('project.experiments')
  }
  for (const c of project.playtests || [])
    if (!project.cartridges?.some((g) => g.kind === 'game' && g.id === c.gameId)) invalid('project.playtests')
  // A revision can temporarily remove a linked setting. Keep its connection
  // so restoring an older game can reactivate it. Links within a tool are
  // one-to-one, matching the workshop's apply operation.
  if (project.toolLayout) {
    const keys = [...project.toolLayout.pinned, ...project.toolLayout.hidden]
    if (new Set(keys).size !== keys.length) invalid('project.toolLayout')
  }
  const bound = new Set<string>()
  const targets = new Set<string>()
  for (const link of project.toolBindings ?? []) {
    const key = link.toolId + '/' + link.control
    const target = link.toolId + '/' + link.gameId + '/' + link.setting
    if (bound.has(key) || targets.has(target)) invalid('project.toolBindings')
    bound.add(key)
    targets.add(target)
  }
  const ids = new Set(project.cards.map((c) => c.id))
  if (project.storyStart !== undefined && !ids.has(project.storyStart)) invalid('project.storyStart')
  if (project.links.some((l) => !ids.has(l.from) || !ids.has(l.to) || (l.requires && !ids.has(l.requires))))
    invalid('project.links')
  if (project.cards.some((c) => c.kind === 'palette' && !c.colors?.length)) invalid('project.cards')
  if (project.tools.some((t) => !t.keys.length || new Set(t.keys).size !== t.keys.length)) invalid('project.tools')
  return project
}
