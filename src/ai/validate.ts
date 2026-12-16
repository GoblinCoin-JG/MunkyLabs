import type { Action, GameSettings, StudioRequest, StudioResult, ToolKey, ToolPlan } from './types.ts'

import { scenes } from '../art/scenes.ts'
import { planAction } from '../book/tasks.ts'
import { dataAction } from './data.ts'

const kinds = ['flight3d', 'flight2d', 'platformer', 'puzzle'] as const
const modes = ['Collaborator', 'Executor', 'Autonomous'] as const
const times = ['day', 'sunset', 'night'] as const
const items = ['letter', 'star', 'gem'] as const
const spaces = ['canvas', 'doc', 'play', 'tools', 'storyboard', 'art'] as const
const tuning = ['speed', 'gravity', 'boost', 'turning', 'density'] as const
export const toolKeys = [...tuning, 'goal', 'seed', 'accent', 'sky', 'timeOfDay', 'collectible'] as const

function dict(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function allowed<T extends string>(choices: readonly T[], value: unknown): value is T {
  return typeof value === 'string' && (choices as readonly string[]).includes(value)
}

function clean(value: unknown, max: number) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

function color(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

export function bound(key: (typeof tuning)[number] | 'goal' | 'seed', value: number) {
  if (key === 'goal') return Math.max(1, Math.min(30, Math.round(value)))
  if (key === 'seed') return Math.max(-2147483648, Math.min(2147483647, Math.round(value)))
  return Math.max(0.3, Math.min(3, Math.round(value * 100) / 100))
}

/** Project only explicitly supported data fields; never spread model output into app state. */
function settings(input: unknown, preset = false): Partial<GameSettings> {
  const out: Partial<GameSettings> = {}
  if (!dict(input)) return out
  if (!preset) {
    if (clean(input.title, 100)) out.title = clean(input.title, 100)
    if (clean(input.objective, 250)) out.objective = clean(input.objective, 250)
    if (allowed(kinds, input.kind)) out.kind = input.kind
  }
  for (const key of [...tuning, 'goal', 'seed'] as const) {
    const val = input[key]
    if (typeof val === 'number' && Number.isFinite(val)) out[key] = bound(key, val)
  }
  if (color(input.accent)) out.accent = input.accent
  if (color(input.sky)) out.sky = input.sky
  if (allowed(times, input.timeOfDay)) out.timeOfDay = input.timeOfDay
  if (allowed(items, input.collectible)) out.collectible = input.collectible
  return out
}

function plan(input: unknown): ToolPlan | undefined {
  if (!dict(input) || !Array.isArray(input.keys)) return
  const title = clean(input.title, 72)
  const keys = [...new Set(input.keys.filter((key): key is ToolKey => allowed(toolKeys, key)))]
  if (!title || !keys.length) return
  const presets: ToolPlan['presets'] = []
  if (Array.isArray(input.presets)) {
    for (const item of input.presets.slice(0, 6)) {
      if (!dict(item)) continue
      const label = clean(item.label, 32)
      const values = settings(item.settings, true)
      if (label && Object.keys(values).length) presets.push({ label, settings: values })
    }
  }
  return { title, keys, presets }
}

function action(data: unknown): Action | undefined {
  if (!dict(data)) return
  switch (data.type) {
    case 'planWork':
      return planAction(data)
    case 'editData':
    case 'designTool':
      return dataAction(data)
    case 'editGame':
      if (Object.keys(data).length === 1) return { type: 'editGame' }
      break
    case 'game': {
      const patch = settings(data.settings)
      if (Object.keys(patch).length) return { type: 'game', settings: patch }
      break
    }
    case 'theme': {
      const style: Action = { type: 'theme' }
      if (color(data.board)) style.board = data.board
      if (color(data.accent)) style.accent = data.accent
      if (allowed(scenes, data.backdrop)) style.backdrop = data.backdrop
      if (style.board || style.accent || style.backdrop) return style
      break
    }
    case 'note':
    case 'doc':
    case 'beat': {
      const { type } = data
      const text = clean(data.text, type === 'doc' ? 5000 : type === 'beat' ? 1000 : 300)
      const title = clean(data.title, 95)
      if (!text || !title) return
      if (type === 'note' && color(data.color)) return { type, title, text, color: data.color }
      return { type, title, text }
    }
    case 'tool': {
      const tool = plan(data.tool)
      if (tool) return { type: 'tool', tool }
      break
    }
    case 'navigate':
      if (allowed(spaces, data.space)) return { type: 'navigate', space: data.space }
  }
}

export function readPlan(data: unknown): StudioResult | undefined {
  if (!dict(data)) return
  const reply = clean(data.reply, 5000)
  if (!reply || !Array.isArray(data.actions) || data.actions.length > 12) return
  const actions: Action[] = []
  for (const item of data.actions) {
    const change = action(item)
    if (!change) return // Reject a broken plan as a whole.
    if (['editGame', 'designTool', 'editData', 'planWork'].includes(change.type) && data.actions.length !== 1)
      return
    actions.push(change)
  }
  return { reply, actions, source: 'codex' }
}

/** Validate client input separately. Exclude keys, full project dumps, external URLs and system roles. */
export function readRequest(data: unknown): StudioRequest | undefined {
  if (!dict(data) || !allowed(modes, data.mode)) return
  const message = clean(data.message, 6001)
  const project = clean(data.project, 100)
  const game = settings(data.game)
  if (
    !message ||
    message.length > 6000 ||
    !project ||
    !game.kind ||
    !game.speed ||
    !game.gravity ||
    !game.goal ||
    typeof game.seed !== 'number' ||
    !game.sky ||
    !game.accent
  )
    return
  const out: StudioRequest = {
    mode: data.mode,
    message,
    project,
    game: { title: project, ...game } as GameSettings,
    focus: clean(data.focus, 1200),
    context: clean(data.context, 20000),
    history: [],
  }
  if (allowed(spaces, data.space)) out.space = data.space
  if (data.concept === true) out.concept = true
  if (clean(data.currentGame, 3000)) out.currentGame = clean(data.currentGame, 3000)
  if (Array.isArray(data.history)) {
    for (const item of data.history.slice(-10)) {
      if (!dict(item)) continue
      const text = clean(item.text, 2000)
      if (text && (item.role === 'user' || item.role === 'assistant')) out.history?.push({ role: item.role, text })
    }
  }
  if (data.image) {
    if (
      typeof data.image !== 'string' ||
      data.image.length > 7000000 ||
      !/^data:image\/(?:webp|jpeg|png);base64,[a-zA-Z0-9+/]+={0,2}$/.test(data.image)
    )
      return
    out.image = data.image
  }
  return out
}

// Only a template game needs the template settings in its model prompt.
export function chatInputs(request: StudioRequest) {
  const { image, game, ...text } = request
  return { image, fields: request.concept || request.currentGame ? text : { ...text, game } }
}

export function validGeneratedImage(image: unknown): image is string {
  // Accept only inline, base64-encoded raster images with a matching file signature.
  return (
    typeof image === 'string' &&
    image.length <= 16000000 &&
    /^data:image\/(?:webp;base64,UklGR|png;base64,iVBORw0KGgo|jpeg;base64,\/9j\/)[a-zA-Z0-9+/]*={0,2}$/.test(
      image,
    ) &&
    (image.length - image.indexOf(',') - 1) % 4 === 0
  )
}
