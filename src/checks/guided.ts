import { nextMove } from '../ai'
import type { Cartridge } from '../engine/cartridge'
import { maxFrames, maxSteps, passes, totalFrames, type Step } from './model'
import { withPlaytest, type CheckFrame } from './run'
import type { PlayTask } from './turn'

export type Journey = {
  phase: 'starting' | 'thinking' | 'playing' | 'met' | 'finished' | 'limit' | 'blocked' | 'stopped' | 'failed'
  round: number
  frames: CheckFrame[]
  steps: Step[]
  notes: { round: number; note: string; start: number; end: number }[]
  error?: string
}
export function freshJourney(): Journey {
  return { phase: 'starting', round: 0, frames: [], steps: [], notes: [] }
}

export async function runGuided(
  canvas: HTMLCanvasElement,
  game: Cartridge,
  task: PlayTask,
  share: boolean,
  signal: AbortSignal,
  progress: (value: Journey) => void,
) {
  // Store only completed inputs. A cancellation during a hold leaves the last
  // reproducible state available, without inventing a duration for the hold.
  let log = freshJourney()
  const publish = (patch: Partial<Journey>) => {
    log = { ...log, ...patch }
    progress(log)
  }
  try {
    await withPlaytest(canvas, game, signal, { capture: true }, async ({ initial, advance }) => {
      let last = initial
      publish({ frames: [last] })
      function done() {
        signal.throwIfAborted()
        if (passes(task.expect, last.state)) publish({ phase: 'met' })
        else if (last.state.won) publish({ phase: 'finished' })
        else if (totalFrames(log.steps) >= maxFrames || log.steps.length >= maxSteps) publish({ phase: 'limit' })
        else return false
        return true
      }
      if (done()) return
      for (let round = 1; round <= task.limit; round++) {
        signal.throwIfAborted()
        publish({ phase: 'thinking', round })
        const move = await nextMove(
          { ...task, round, steps: log.steps, states: log.frames.map((f) => f.state) },
          share ? last.image : undefined,
          signal,
        )
        signal.throwIfAborted()
        const prior = log.notes
        const note = { round, note: move.note, start: log.steps.length, end: log.steps.length }
        publish({ phase: move.steps.length ? 'playing' : 'blocked', notes: [...prior, note] })
        if (!move.steps.length) return
        for (const step of move.steps) {
          last = await advance(step, log.steps.length)
          signal.throwIfAborted()
          publish({
            steps: [...log.steps, step],
            frames: [...log.frames, last],
            notes: [...prior, { ...note, end: log.steps.length + 1 }],
          })
          if (done()) return
        }
      }
      publish({ phase: 'limit' })
    })
  } catch (e) {
    publish(signal.aborted ? { phase: 'stopped' } : { phase: 'failed', error: (e as Error).message })
  }
}
