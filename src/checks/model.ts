import { validBehaviorKey, validStateId } from '../engine/cartridge/behavior.ts'
import { measurementName } from '../engine/cartridge/measurements.ts'
import type { CartridgeStatus } from '../engine/cartridge/guide.ts'

export const buttons = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'] as const
export type Key = (typeof buttons)[number]
export type Position = [number, number]
export type Motion = [frame: number, x: number, y: number]
// Manual actions include an automatic release frame. For recorded actions
// the release, key chords and pointer motion already use exact game frames.
export type Trace = { held?: true; moves?: Motion[] }
export type Step = { frames: number; resume?: true; keys?: Key[]; tap?: Position; trace?: Trace }
export type Expectation =
  | { kind: 'state'; system: string; state: string }
  | { kind: 'measurement'; name: string; compare: 'atLeast' | 'atMost'; value: number }
  | { kind: 'win' | 'playing' | 'render' }
  | { kind: 'score'; minimum: number }
  | { kind: 'hint'; text: string }
export type Check = { name: string; steps: Step[]; expect: Expectation }
export type StoredCheck = Check & { id: string; gameId: string }
export const maxChecks = 24,
  maxSteps = 40,
  maxFrames = 1800

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, max: number): v is string =>
  typeof v === 'string' && !!v.trim() && v.length <= max && !v.includes('\0')
const numeric = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max
export function stepFrames(step: Step) {
  return step.frames + (!step.trace && (step.tap || step.keys?.length) ? 1 : 0)
}
export function totalFrames(steps: Step[]) {
  return steps.reduce((total, s) => total + stepFrames(s), 0)
}
export function parseCheck(value: unknown): Check | undefined {
  if (
    !object(value) ||
    !text(value.name, 90) ||
    !Array.isArray(value.steps) ||
    !value.steps.length ||
    value.steps.length > maxSteps ||
    !object(value.expect)
  )
    return
  const steps: Step[] = []
  for (const raw of value.steps) {
    if (
      !object(raw) ||
      !numeric(raw.frames, 1, 300) ||
      !Number.isInteger(raw.frames) ||
      Object.keys(raw).some((key) => !['frames', 'keys', 'tap', 'trace', 'resume'].includes(key))
    )
      return
    const step: Step = { frames: raw.frames }
    if (raw.resume !== undefined) {
      if (raw.resume !== true) return
      step.resume = true
    }
    if (raw.keys !== undefined) {
      if (
        !Array.isArray(raw.keys) ||
        raw.keys.length > buttons.length ||
        new Set(raw.keys).size !== raw.keys.length ||
        !raw.keys.every((k) => buttons.includes(k))
      )
        return
      if (raw.keys.length) step.keys = [...raw.keys]
    }
    if (raw.tap !== undefined) {
      if (
        !Array.isArray(raw.tap) ||
        raw.tap.length !== 2 ||
        !numeric(raw.tap[0], 0, 960) ||
        !numeric(raw.tap[1], 0, 540)
      )
        return
      step.tap = [raw.tap[0], raw.tap[1]]
    }
    if (raw.trace !== undefined) {
      const trace = raw.trace
      if (!object(trace) || Object.keys(trace).some((k) => k !== 'held' && k !== 'moves')) return
      step.trace = {}
      if (trace.held !== undefined) {
        if (trace.held !== true || step.tap) return
        step.trace.held = true
      }
      if (trace.moves !== undefined) {
        if (!Array.isArray(trace.moves) || !trace.moves.length || trace.moves.length > step.frames) return
        const moves: Motion[] = []
        let previous = step.tap ? 0 : -1
        for (const move of trace.moves) {
          if (
            !Array.isArray(move) ||
            move.length !== 3 ||
            !Number.isInteger(move[0]) ||
            !numeric(move[0], previous + 1, step.frames - 1) ||
            !numeric(move[1], 0, 960) ||
            !numeric(move[2], 0, 540)
          )
            return
          moves.push([move[0], move[1], move[2]])
          previous = move[0]
        }
        step.trace.moves = moves
      }
      if (trace.held && step.trace.moves?.[0]?.[0] !== 0) return
    }
    steps.push(step)
  }
  if (totalFrames(steps) > maxFrames) return
  const { kind, minimum, text: hint } = value.expect
  let expect: Expectation
  if (kind === 'state') {
    const { system, state } = value.expect
    if (!validBehaviorKey(system) || !validStateId(state)) return
    expect = { kind, system, state }
  } else if (kind === 'measurement') {
    const { name, compare, value: threshold } = value.expect
    if (
      !measurementName(name) ||
      (compare !== 'atLeast' && compare !== 'atMost') ||
      !numeric(threshold, -1e9, 1e9)
    )
      return
    expect = { kind, name, compare, value: threshold }
  } else if (kind === 'win' || kind === 'playing' || kind === 'render') expect = { kind }
  else if (kind === 'score' && numeric(minimum, -1e6, 1e6)) expect = { kind, minimum }
  else if (kind === 'hint' && text(hint, 120)) expect = { kind, text: hint.trim() }
  else return
  return { name: value.name.trim(), steps, expect }
}
function describeState(
  system: string,
  id: string | undefined,
  game?: import('../engine/cartridge/guide').Cartridge,
) {
  const source = game?.systems?.find((s) => s.kind === 'behavior' && s.key === system)
  const state = source?.kind === 'behavior' ? source.value.find((s) => s.id === id) : undefined
  return { name: source?.title || system, label: state?.label || id || 'unavailable' }
}
export function expected(e: Expectation, game?: import('../engine/cartridge/guide').Cartridge) {
  switch (e.kind) {
    case 'state': {
      const { name, label } = describeState(e.system, e.state, game)
      return name + ' ends in ' + label
    }
    case 'measurement':
      return e.name + (e.compare === 'atLeast' ? ' at least ' : ' at most ') + e.value
    case 'win':
      return 'Game completed'
    case 'playing':
      return 'Still playing'
    case 'render':
      return 'Runs without an error'
    case 'score':
      return 'Score at least ' + e.minimum
    case 'hint':
      return 'Hint contains “' + e.text + '”'
  }
}
export function passes(e: Expectation, s: CartridgeStatus) {
  switch (e.kind) {
    case 'state':
      return s.behaviors?.[e.system] === e.state
    case 'measurement': {
      const v = s.measurements?.[e.name]
      return typeof v === 'number' && (e.compare === 'atLeast' ? v >= e.value : v <= e.value)
    }
    case 'win':
      return s.won
    case 'playing':
      return !s.won
    case 'render':
      return true
    case 'score':
      return s.score >= e.minimum
    case 'hint':
      return s.hint.toLowerCase().includes(e.text.toLowerCase())
  }
}
export function actionName(step: Step) {
  const short = step.keys?.map((k) => k.replace('Arrow', '')) || []
  if (step.tap)
    short.push((step.trace?.moves?.length ? 'Drag from ' : 'Tap ') + step.tap.map(Math.round).join(', '))
  else if (step.trace?.held) short.push('Hold pointer')
  else if (step.trace?.moves) short.push('Move pointer')
  return (short.join(' + ') || 'Wait') + ' · ' + step.frames + 'f' + (step.resume ? ' · Save and resume' : '')
}
export function actual(
  state: CartridgeStatus,
  expect?: Expectation,
  game?: import('../engine/cartridge/guide').Cartridge,
) {
  const active =
    expect?.kind === 'state' ? describeState(expect.system, state.behaviors?.[expect.system], game) : undefined
  return (
    (state.won ? 'Complete' : 'In play') +
    ' · ' +
    state.score +
    (state.goal ? ' / ' + state.goal : '') +
    (state.hint ? ' · ' + state.hint : '') +
    (active
      ? ' · ' + active.name + ' · ' + active.label
      : expect?.kind === 'measurement'
        ? ' · ' + expect.name + ' ' + (state.measurements?.[expect.name] ?? 'not reported')
        : '')
  )
}
export function testSummary(check: Check) {
  return check.name + ' — ' + expected(check.expect) + ' after ' + check.steps.map(actionName).join(', ')
}
