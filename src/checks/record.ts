import { maxFrames, maxSteps, type Step, type Check, type Position } from './model.ts'
import type { FrameInput } from './inputs.ts'
import type { CartridgeStatus } from '../engine/cartridge/guide.ts'
// Record changes in controls as actions. Pointer samples within a drag are
// bounded by the frame count and never consume an action per pixel.
export function createRecording() {
  const steps: Step[] = []
  let frames = 0
  let last: Position | undefined
  function append({ keys, down, tap, point }: FrameInput) {
    if (frames >= maxFrames || (down && !point) || (tap && !down)) return false
    let step = steps.at(-1)
    if (
      !step ||
      step.frames === 300 ||
      tap ||
      !!(step.tap || step.trace?.held) !== down ||
      (step.keys || []).join() !== keys.join()
    ) {
      if (steps.length === maxSteps) return false
      step = {
        frames: 0,
        ...(keys.length ? { keys: [...keys] } : {}),
        ...(tap && point ? { tap: point } : {}),
        trace: !tap && down ? { held: true } : {},
      }
      steps.push(step)
    }
    if (point && !tap && ((!step.frames && down) || point[0] !== last?.[0] || point[1] !== last?.[1])) {
      ;(step.trace!.moves ??= []).push([step.frames, ...point])
    }
    last = point
    step.frames++
    frames++
    return true
  }
  return {
    append,
    steps,
    get frames() {
      return frames
    },
  }
}
export type Recording = ReturnType<typeof createRecording>

export function asCheck(name: string, steps: Step[], status: CartridgeStatus): Check {
  return {
    name,
    steps,
    expect: status.won
      ? { kind: 'win' }
      : status.score > 0 && status.score <= 1e6
        ? { kind: 'score', minimum: status.score }
        : { kind: 'playing' },
  }
}

// Coalesce spans with no pointer change. A continued drag must not emit a
// second tap when a key changes or after five seconds of holding it.
export function* segments(step: Step) {
  const moves = step.trace?.moves || []
  let start = 0,
    point = step.tap
  const keys = step.keys || []
  const down = !!step.tap || !!step.trace?.held
  const part = (end: number) => ({
    frames: end - start,
    input: { keys, point, down, tap: start === 0 && !!step.tap },
  })
  for (const [frame, x, y] of moves) {
    if (frame > start) yield part(frame)
    point = [x, y]
    start = frame
  }
  yield part(step.frames)
  if (!step.trace && (step.tap || keys.length))
    yield { frames: 1, input: { keys: [], point: undefined, down: false, tap: false } }
}
