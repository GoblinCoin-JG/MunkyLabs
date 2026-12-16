import { stable, systemVersion } from '../signature.ts'
import type { Cartridge, CartridgeStatus } from './guide.ts'
import { behaviorRunner, type SavedBehavior } from './behavior.ts'
import { advanceMission, missionProgress, type Flow } from './missionFlow.ts'

export type Checkpoint = Record<string, unknown>
type Information = Pick<CartridgeStatus, 'score' | 'goal' | 'won'> & { time: number; seconds: number }
export type SavePoint = Information & {
  format: 'MunkyLabs progress'
  version: 1
  game: string
  rules: string
  controls: Record<string, number>
  checkpoint: Checkpoint
  done: number[]
  behaviors: SavedBehavior[]
}
export type ProgressFiles = {
  key: string
  name: string
  capture: () => string
  inspect: (raw: string) => Information
  restore: (raw: string) => Promise<void>
}
export const maxSave = 24 * 1024
const record = (obj: unknown): obj is Record<string, unknown> =>
  obj !== null && typeof obj === 'object' && !Array.isArray(obj)
export function validCheckpoint(data: unknown): data is Checkpoint {
  let nodes = 0
  function valid(value: unknown, depth: number): boolean {
    if (depth > 6 || ++nodes > 512) return false
    if (value === null || typeof value === 'boolean') return true
    if (typeof value === 'string') return value.length <= 512 && !value.includes('\0')
    if (typeof value === 'number') return Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER
    if (Array.isArray(value)) return value.length <= 256 && value.every((v) => valid(v, depth + 1))
    return (
      record(value) &&
      Object.entries(value).every(
        ([k, v]) =>
          /^[\w-]{1,64}$/.test(k) &&
          k !== 'prototype' &&
          !Object.hasOwn(Object.prototype, k) &&
          valid(v, depth + 1),
      )
    )
  }
  if (!record(data) || !valid(data, 0)) return false
  const json = JSON.stringify(data)
  return json.length <= 8192 && new TextEncoder().encode(json).length <= 8192
}

// Compatibility only. Every value in a save is untrusted. Keep the player's
// choice of title art or a replacement sound independent of game progress.
export function saveRules(game: Cartridge) {
  return systemVersion({
    code: game.code,
    modules: game.modules || [],
    systems: game.systems || [],
    controls: game.controls.map(({ key, min, max, step }) => ({ key, min, max, step })),
  })
}
export function info(point: SavePoint): Information {
  const { time, seconds, score, goal, won } = point
  return { time, seconds, score, goal, won }
}
export function writeSave(
  game: Cartridge,
  rules: string,
  settings: Record<string, number>,
  state: CartridgeStatus,
  seconds: number,
  checkpoint: Checkpoint,
  done: number[] = [],
  behaviors: SavedBehavior[] = [],
) {
  if (!validCheckpoint(checkpoint)) throw Error('This game has no valid checkpoint here.')
  const point: SavePoint = {
    format: 'MunkyLabs progress',
    version: 1,
    game: game.id,
    rules,
    controls: settings,
    time: Date.now(),
    seconds,
    score: state.score,
    goal: state.goal,
    won: state.won,
    checkpoint,
    done,
    behaviors,
  }
  const raw = JSON.stringify(point)
  if (new TextEncoder().encode(raw).length > maxSave) throw Error('This progress file would be too large.')
  return raw
}
export function readSave(
  raw: string,
  game: Cartridge,
  rules: string,
  settings: Record<string, number>,
  flow?: Flow,
) {
  if (typeof raw !== 'string' || raw.length > maxSave || new TextEncoder().encode(raw).length > maxSave)
    throw Error('Choose a progress file under 24 KB.')
  let p: SavePoint
  try {
    p = JSON.parse(raw)
  } catch {
    throw Error('Choose a MunkyLabs progress file.')
  }
  if (!p || p.format !== 'MunkyLabs progress' || p.version !== 1) throw Error('Choose a MunkyLabs progress file.')
  if (p.game !== game.id || p.rules !== rules)
    throw Error('This save belongs to a different game or revision. Open it with the original game.')
  if (
    !Number.isSafeInteger(p.time) ||
    p.time < 0 ||
    p.time > 8640000000000000 ||
    !Number.isFinite(p.seconds) ||
    p.seconds < 0 ||
    p.seconds > 1e9 ||
    !Number.isFinite(p.score) ||
    Math.abs(p.score) > 1e9 ||
    !Number.isFinite(p.goal) ||
    p.goal < 0 ||
    p.goal > 1e9 ||
    typeof p.won !== 'boolean' ||
    !validCheckpoint(p.checkpoint) ||
    !Array.isArray(p.done) ||
    p.done.length > 16 ||
    !Array.isArray(p.behaviors) ||
    !record(p.controls) ||
    Object.keys(p.controls).length !== Object.keys(settings).length
  )
    throw Error('This progress file has invalid values.')
  for (const key of Object.keys(settings)) {
    const control = game.controls.find((c) => c.key === key),
      value = p.controls[key]
    if (!control || !Number.isFinite(value) || value < control.min || value > control.max)
      throw Error('The saved controls are invalid.')
    if (value !== settings[key])
      throw Error('Set ' + control.label + ' to ' + value + ' before loading this save.')
  }
  let mission = flow && missionProgress(flow)
  for (const step of p.done) {
    if (!flow || !mission || !mission.ready.includes(step))
      throw Error('This progress file has invalid mission steps.')
    mission = advanceMission(flow, mission, step)
  }
  const behaviors = behaviorRunner(game.systems || [])
  if (!behaviors && p.behaviors.length) throw Error('This save needs different behavior states.')
  const states = behaviors?.restore(p.behaviors)
  return { point: p, mission, states, behaviors }
}
export function checkResumed(point: SavePoint, state: CartridgeStatus, checkpoint: unknown) {
  if (
    !validCheckpoint(checkpoint) ||
    stable(point.checkpoint) !== stable(checkpoint) ||
    state.score !== point.score ||
    state.goal !== point.goal ||
    state.won !== point.won
  )
    throw Error('The game did not restore this checkpoint. Your current run is unchanged.')
}
