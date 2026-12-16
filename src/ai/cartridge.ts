import { readPlans, planProblem } from '../workshop/plans.ts'
import { cartridgeSource, type Cartridge } from '../engine/cartridge/guide.ts'
import { readMission, missionKey, acceptsMission } from '../director/mission.ts'
import { readSystems, readEditor, type GameSystem } from '../engine/cartridge/systems.ts'
import { readModels, readSounds, mediaTitle, mediaKey } from '../engine/cartridge/media.ts'
import { readSheet, type SpriteSheet } from '../engine/cartridge/sheets.ts'
import { readAssets } from '../engine/cartridge/assets.ts'
import { validGeneratedImage } from './validate.ts'

export type CartridgeRequest = {
  kind: 'game' | 'tool'
  message: string
  context: string
  image?: string
  models?: { key: string; title: string }[]
  sounds?: { key: string; title: string }[]
  sprites?: { key: string; title: string; sheet?: SpriteSheet }[]
  previous?: Cartridge
  gameSource?: Cartridge
  system?: GameSystem
  inputs?: GameSystem[]
  editableInputs?: string[]
  mission?: GameSystem
  plans?: GameSystem[]
}

export function generationInputs(input: CartridgeRequest, approach?: string) {
  const { image, ...fields } = input
  return { image, fields: approach ? { ...fields, approach } : fields }
}

export const contextLimit = 20000

// A sprite is a local resource. Send a list of names, never the imported image
// or file path. The optional image field is a separate, explicit chat attachment.
export function parseSpriteMetadata(input: unknown): CartridgeRequest['sprites'] {
  if (!Array.isArray(input) || input.length > 8) return
  const sprites: NonNullable<CartridgeRequest['sprites']> = []
  for (const item of input) {
    if (!row(item)) return
    const { key } = item
    const title = typeof item.title === 'string' ? item.title.trim() : ''
    if (
      typeof key !== 'string' ||
      !/^art[1-8]$/.test(key) ||
      !label(title, 100) ||
      sprites.some((s) => s.key === key)
    )
      return
    const sheet = item.sheet === undefined ? undefined : readSheet(item.sheet)
    if (item.sheet !== undefined && !sheet) return
    sprites.push({ key, title, ...(sheet ? { sheet } : {}) })
  }
  return sprites
}

// Module names are logical file names. They are never executable import paths.
export function readModules(input: unknown): Cartridge['modules'] {
  if (!Array.isArray(input) || input.length > 12) return
  const modules: NonNullable<Cartridge['modules']> = []
  const used = new Set<string>()
  for (const entry of input) {
    if (!row(entry)) return
    const { name, code } = entry
    if (
      typeof name !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9_-]{0,47}\.js$/.test(name) ||
      /^(?:main|con|prn|aux|nul|com\d|lpt\d)\.js$/i.test(name) ||
      used.has(name.toLowerCase()) ||
      !label(code, 32000)
    )
      return
    used.add(name.toLowerCase())
    modules.push({ name, code })
  }
  return modules
}

function row(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function label(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && value.trim() !== '' && !value.includes('\0')
}

function numeric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100000
}

/** Both directions of the model transport use only the source projection. */
export function readCartridgeSource(input: unknown): Cartridge | undefined {
  if (!row(input)) return
  const { id, title, description, code, controls } = input
  if (
    typeof id !== 'string' ||
    !/^[a-z0-9][a-z0-9_:-]{0,159}$/i.test(id) ||
    id === 'new-game' ||
    id === 'new-tool' ||
    Object.hasOwn(Object.prototype, id) ||
    !label(title, 100) ||
    !label(description, 1000) ||
    !label(code, 32000) ||
    !Array.isArray(controls) ||
    controls.length > 12
  )
    return
  const result: Cartridge = { id, title, description, code, controls: [] }
  if (input.systems !== undefined) {
    const systems = readSystems(input.systems)
    if (!systems) return
    if (systems.length) result.systems = systems
  }
  if (input.modules !== undefined) {
    const modules = readModules(input.modules)
    if (!modules) return
    result.modules = modules
    if (cartridgeSource(result).length > 128000) return
  }
  for (const item of controls) {
    if (!row(item)) return
    const { key, min, max, step, value } = item
    if (
      typeof key !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key) ||
      key === 'prototype' ||
      Object.hasOwn(Object.prototype, key) ||
      result.controls.some((c) => c.key === key) ||
      !label(item.label, 80) ||
      !numeric(min) ||
      !numeric(max) ||
      !numeric(step) ||
      !numeric(value) ||
      min >= max ||
      value < min ||
      value > max ||
      step <= 0 ||
      step > max - min + Number.EPSILON
    )
      return
    result.controls.push({ key, label: item.label, min, max, step, value })
  }
  return result
}

/** Local snapshots may additionally own validated artwork for the renderer. */
export function readCartridge(input: unknown): Cartridge | undefined {
  const cartridge = readCartridgeSource(input)
  if (!cartridge || !row(input)) return
  if (input.editor !== undefined) {
    const editor = readEditor(input.editor)
    if (!editor || cartridge.systems) return
    cartridge.editor = editor
  }
  if (input.models !== undefined) {
    const models = readModels(input.models)
    if (!models) return
    if (models.length) cartridge.models = models
  }
  if (input.sounds !== undefined) {
    const sounds = readSounds(input.sounds)
    if (!sounds) return
    if (sounds.length) cartridge.sounds = sounds
  }
  if (input.assets !== undefined) {
    const assets = readAssets(input.assets)
    if (!assets) return
    cartridge.assets = assets
  }
  for (const system of cartridge.systems || []) {
    if (
      system.kind === 'stage' &&
      system.value.some(
        (v) =>
          v.shape.startsWith('art') &&
          !cartridge.assets?.some(
            (a) => a.key === v.shape && (!v.clip || a.sheet?.clips.some((c) => c.name === v.clip)),
          ),
      )
    )
      return
    if (system.kind === 'scene') {
      if (
        system.value.some(
          (v) => String(v.shape).startsWith('model') && !cartridge.models?.some((m) => m.key === v.shape),
        )
      )
        return
    }
  }
  return cartridge
}

export function readCartridgeRequest(input: unknown): CartridgeRequest | undefined {
  if (!row(input)) return
  const { kind, message, context } = input
  if ((kind !== 'game' && kind !== 'tool') || !label(message, 6000) || typeof context !== 'string') return
  const request: CartridgeRequest = { kind, message: message.trim(), context: context.slice(0, contextLimit) }
  if (input.image !== undefined) {
    if (!validGeneratedImage(input.image) || input.image.length > 7000000) return
    request.image = input.image
  }
  if (input.previous !== undefined) {
    const previous = readCartridgeSource(input.previous)
    if (!previous) return
    request.previous = previous
  }
  if (input.mission !== undefined) {
    const mission = readMission(input.mission)
    if (!mission || kind !== 'game') return
    const previous = request.previous?.systems?.find((s) => s.key === missionKey)
    if (previous && !acceptsMission(previous, mission)) return
    request.mission = mission
  }
  if (input.plans !== undefined) {
    const plans = readPlans(input.plans)
    if (kind !== 'game' || !plans?.length || planProblem(request.previous, plans, request.mission)) return
    request.plans = plans
  }
  if (input.system !== undefined || input.inputs !== undefined || input.editableInputs !== undefined) {
    const link = readEditor({
      gameId: 'preview',
      system: input.system,
      inputs: input.inputs,
      editableInputs: input.editableInputs,
    })
    if (kind !== 'tool' || !link) return
    request.system = link.system
    if (link.inputs) request.inputs = link.inputs
    if (link.editableInputs) request.editableInputs = link.editableInputs
  }
  if (input.gameSource !== undefined) {
    if (!request.system || kind !== 'tool') return
    const game = readCartridgeSource(input.gameSource)
    if (!game) return
    // Only the selected systems are shared in full. Never carry local media,
    // an editor binding or a duplicate copy of the project's other values.
    const { systems: _, ...source } = game
    request.gameSource = source
  }
  if (input.sprites !== undefined) {
    const sprites = parseSpriteMetadata(input.sprites)
    if (!sprites) return
    request.sprites = sprites
  }
  for (const group of ['sounds', 'models'] as const) {
    const items = input[group]
    if (items === undefined) continue
    if (!Array.isArray(items) || items.length > (group === 'sounds' ? 6 : 4)) return
    const refs: { key: string; title: string }[] = []
    for (const item of items) {
      if (
        !row(item) ||
        !mediaKey(group, item.key) ||
        !mediaTitle(item.title) ||
        refs.some((r) => r.key === item.key)
      )
        return
      refs.push({ key: item.key, title: item.title.trim() })
    }
    request[group] = refs
  }
  return request
}
