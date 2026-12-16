import { parseCheck, passes, maxFrames, maxSteps, totalFrames, type Step, type Expectation } from './model.ts'
import { publicStatus } from './evidence.ts'
import type { CartridgeStatus } from '../engine/cartridge/guide.ts'

export const maxTurns = 5,
  perTurn = 6
export type PlayTask = { goal: string; expect: Expectation; limit: number }
export type Turn = PlayTask & { round: number; steps: Step[]; states: CartridgeStatus[] }
export type Move = { note: string; steps: Step[] }
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (s: unknown, max: number): s is string =>
  typeof s === 'string' && !!s.trim() && s.length <= max && !s.includes('\0')
const validStep = (s: Step) => !s.trace && !s.resume
const integer = (v: unknown, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= max

// Project the exact fields a playtest may share on both sides of the request.
// Checkpoints, source, names of files, geometry and arbitrary guest values
// are never part of a turn. An image is separately opt-in for this run.
export function readTurn(raw: unknown): Turn | undefined {
  if (
    !record(raw) ||
    !text(raw.goal, 600) ||
    !integer(raw.limit, maxTurns) ||
    !integer(raw.round, raw.limit) ||
    !Array.isArray(raw.steps) ||
    !Array.isArray(raw.states) ||
    raw.states.length !== raw.steps.length + 1 ||
    raw.steps.length > (raw.round - 1) * perTurn ||
    raw.steps.length < raw.round - 1 ||
    raw.steps.length >= maxSteps
  )
    return
  const plan = parseCheck({
    name: 'Play',
    expect: raw.expect,
    steps: raw.steps.length ? raw.steps : [{ frames: 1 }],
  })
  if (!plan || plan.expect.kind === 'render' || plan.expect.kind === 'playing' || !plan.steps.every(validStep))
    return
  const steps = raw.steps.length ? plan.steps : []
  if (totalFrames(steps) >= maxFrames) return
  const states: CartridgeStatus[] = []
  for (const value of raw.states) {
    const state = publicStatus(value)
    if (!state || state.won || passes(plan.expect, state)) return
    states.push(state)
  }
  return { goal: raw.goal.trim(), expect: plan.expect, limit: raw.limit, round: raw.round, steps, states }
}
export function readMove(raw: unknown, turn: Turn): Move | undefined {
  if (
    !record(raw) ||
    !text(raw.note, 240) ||
    !Array.isArray(raw.steps) ||
    raw.steps.length > perTurn ||
    Object.keys(raw).some((k) => k !== 'note' && k !== 'steps')
  )
    return
  if (!raw.steps.length) return { note: raw.note.trim(), steps: [] }
  const plan = parseCheck({ name: 'Play', expect: turn.expect, steps: [...turn.steps, ...raw.steps] })
  if (!plan || !plan.steps.every(validStep)) return
  return { note: raw.note.trim(), steps: plan.steps.slice(turn.steps.length) }
}
