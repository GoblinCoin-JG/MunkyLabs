import { readBehaviorReport, sameBehavior } from '../engine/cartridge/behavior.ts'
import { readMeasurements, sameMeasurements } from '../engine/cartridge/measurements.ts'
import type { Mark } from '../director/types.ts'
import { parseCheck, passes, type Check } from './model.ts'
import type { CartridgeStatus } from '../engine/cartridge/guide.ts'

export type Trace = { title: string; states: CartridgeStatus[]; interrupted: boolean; passed: boolean }
export type Observation = { check: Check; runs: Trace[]; focus: { run: number; action: number } }
type Box = [number, number, number, number]
type Finding = { run: number; action: number; note: string; suggestion: string; box?: Box }
export type Assessment = { summary: string; findings: Finding[]; next: string }
const validText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && !!value.trim() && value.length <= max && !value.includes('\0')
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const position = (v: unknown, end: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < end
const score = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)

export function publicStatus(state: unknown): CartridgeStatus | undefined {
  if (
    !record(state) ||
    !score(state.goal) ||
    !score(state.score) ||
    typeof state.won !== 'boolean' ||
    typeof state.hint !== 'string' ||
    state.hint.length > 500
  )
    return
  const measurements = readMeasurements(state.measurements)
  const behaviors = readBehaviorReport(state.behaviors)
  return {
    goal: state.goal,
    score: state.score,
    won: state.won,
    hint: state.hint,
    ...(measurements ? { measurements } : {}),
    ...(behaviors ? { behaviors } : {}),
  }
}

export function observation(input: unknown): Observation | undefined {
  if (
    !record(input) ||
    !record(input.focus) ||
    !Array.isArray(input.runs) ||
    input.runs.length < 1 ||
    input.runs.length > 2
  )
    return
  const check = parseCheck(input.check)
  if (!check) return
  const runs: Trace[] = []
  for (const row of input.runs) {
    if (
      !record(row) ||
      !validText(row.title, 80) ||
      !Array.isArray(row.states) ||
      row.states.length > check.steps.length + 1 ||
      typeof row.interrupted !== 'boolean'
    )
      return
    const states: CartridgeStatus[] = []
    for (const state of row.states) {
      const clean = publicStatus(state)
      if (!clean || states.at(-1)?.won) return
      states.push(clean)
    }
    const end = states.at(-1)
    if (!row.interrupted && (!end || (!end.won && states.length !== check.steps.length + 1))) return
    runs.push({
      title: row.title,
      states,
      interrupted: row.interrupted,
      passed: !row.interrupted && !!end && passes(check.expect, end),
    })
  }
  const { run, action } = input.focus
  if (!position(run, runs.length) || !position(action, runs[run].states.length)) return
  return { check, runs, focus: { run, action } }
}

function region(box: unknown): box is Box {
  return (
    Array.isArray(box) &&
    box.length === 4 &&
    box.every((v) => score(v) && v >= 0 && v <= 1) &&
    box[2] - box[0] >= 0.01 &&
    box[3] - box[1] >= 0.01
  )
}

export function assessment(input: unknown, evidence: Observation, image = false): Assessment | undefined {
  if (
    !record(input) ||
    !validText(input.summary, 600) ||
    !validText(input.next, 400) ||
    !Array.isArray(input.findings) ||
    input.findings.length > 4
  )
    return
  const findings: Finding[] = []
  for (const f of input.findings) {
    if (
      !record(f) ||
      !position(f.run, evidence.runs.length) ||
      !position(f.action, evidence.runs[f.run].states.length) ||
      !validText(f.note, 350) ||
      !validText(f.suggestion, 400)
    )
      return
    // Keep useful text even if a region is malformed or refers to another frame.
    const box =
      image && f.run === evidence.focus.run && f.action === evidence.focus.action && region(f.box)
        ? f.box
        : undefined
    findings.push({
      run: f.run,
      action: f.action,
      note: f.note,
      suggestion: f.suggestion,
      ...(box ? { box } : {}),
    })
  }
  return { summary: input.summary, findings, next: input.next }
}

export function regions(review: Assessment | undefined, run: number, action: number) {
  return review?.findings.flatMap((f) => (f.box && f.run === run && f.action === action ? [f.box] : [])) || []
}

// Only pointer segments actually delivered to the player are included. A win
// partway through a recorded drag can leave later samples unplayed.
export function evidenceMarks(boxes: Box[], points: [number, number][]): Mark[] {
  const marks: Mark[] = boxes.map((points) => ({ kind: 'box', color: '#ff532b', points }))
  if (points.length) {
    const [x, y] = points[0]
    if (points.length > 1)
      marks.push({ kind: 'pen', color: '#ffdc35', points: points.flatMap(([x, y]) => [x / 960, y / 540]) })
    marks.push({
      kind: 'circle',
      color: '#ffdc35',
      points: [
        Math.max(0, x - 16) / 960,
        Math.max(0, y - 16) / 540,
        Math.min(960, x + 16) / 960,
        Math.min(540, y + 16) / 540,
      ],
    })
  }
  return marks
}
export function firstDifference(left: CartridgeStatus[], right: CartridgeStatus[]) {
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    const a = left[i],
      b = right[i]
    const fields = [
      a.won !== b.won ? 'win state' : '',
      a.score !== b.score ? 'score' : '',
      a.goal !== b.goal ? 'goal' : '',
      a.hint !== b.hint ? 'hint' : '',
      sameMeasurements(a.measurements, b.measurements) ? '' : 'measurements',
      sameBehavior(a.behaviors, b.behaviors) ? '' : 'behavior',
    ].filter(Boolean)
    if (fields.length) return { index: i, label: fields.join(', ') }
  }
  if (left.length !== right.length)
    return { index: Math.max(0, Math.min(left.length, right.length)), label: 'one run ended early' }
}
export const stepName = (n: number) => (n ? 'Action ' + n : 'Starting frame')
export function reviewNotes(review: Assessment, runs: { title: string }[]) {
  return [
    'Codex review · ' + review.summary,
    ...review.findings.map(
      (f) => runs[f.run].title + ' · ' + stepName(f.action) + ' · ' + f.note + ' ' + f.suggestion,
    ),
    'Next check · ' + review.next,
  ].join('\n')
}
