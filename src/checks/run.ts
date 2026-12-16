import type { CartridgeScene } from '../engine/cartridge/guide'
import type { ScreenTarget } from '../engine/cartridge/targets'
import { mountCartridge, type Cartridge, type CartridgeStatus } from '../engine/cartridge'
import { segments } from './record'
import { sendInput } from './inputs'
import { passes, parseCheck, type Check, type Position, type Step } from './model'

export type CheckFrame = {
  image: string
  state: CartridgeStatus
  scene?: CartridgeScene
  targets?: ScreenTarget[]
  points?: Position[]
}
export type Run = { frames: CheckFrame[]; pass: boolean; error?: string; complete: boolean }

type PlaySession = {
  initial: CheckFrame
  advance: (step: Step, index: number) => Promise<CheckFrame>
}

// Keep a single, fixed-clock player alive while the next inputs are chosen.
// Every exit path, including a stopped model request, releases the worker.
export async function withPlaytest<T>(
  canvas: HTMLCanvasElement,
  game: Cartridge,
  signal: AbortSignal,
  options: { capture: boolean; links?: boolean; resume?: boolean; frame?: (frame: CheckFrame) => void },
  work: (session: PlaySession) => Promise<T>,
) {
  signal.throwIfAborted()
  const player = await mountCartridge(
    canvas,
    game,
    undefined,
    undefined,
    undefined,
    undefined,
    signal,
    !!options.resume,
  )
  try {
    const buffer = options.capture ? document.createElement('canvas') : undefined
    if (buffer) {
      buffer.width = 480
      buffer.height = 270
    }
    const ctx = buffer?.getContext('2d')
    function capture(points?: Position[]) {
      signal.throwIfAborted()
      ctx?.drawImage(canvas, 0, 0, 480, 270)
      const frame: CheckFrame = { image: buffer?.toDataURL('image/webp', 0.83) || '', state: player.snapshot() }
      // Nothing about objects, geometry or targets enters a review request.
      if (options.capture && options.links) {
        frame.scene = player.scene?.()
        if (!frame.scene) frame.targets = player.targets?.() || []
        frame.points = points
      }
      options.frame?.(frame)
      return frame
    }

    async function advance(step: Step, index: number) {
      signal.throwIfAborted()
      const points: Position[] = []
      for (const { input, frames } of segments(step)) {
        sendInput(player, input)
        await player.advanceTime((1000 * frames) / 60)
        if (options.capture && input.point && input.down) points.push(input.point)
        if (player.snapshot().won) break
      }
      if (step.resume) {
        const files = player.progress
        try {
          if (!files || player.snapshot().progress !== 'ready')
            throw Error('The game did not provide a valid checkpoint here.')
          player.pause(true)
          await files.restore(files.capture())
          player.pause(false)
        } catch (e) {
          capture(points)
          throw Error('Save and resume after action ' + (index + 1) + ' failed. ' + (e as Error).message)
        }
      }

      return capture(points)
    }
    return await work({ initial: capture(), advance })
  } finally {
    player.destroy()
  }
}

export async function runCheck(
  canvas: HTMLCanvasElement,
  game: Cartridge,
  input: Check,
  signal: AbortSignal,
  progress?: (frame: CheckFrame, step: number) => void,
  captureFrames = !!progress,
) {
  const check = parseCheck(input)
  if (!check) throw Error('Check the actions and expected result.')
  const frames: CheckFrame[] = []

  try {
    return await withPlaytest(
      canvas,
      game,
      signal,
      {
        capture: captureFrames,
        links: true,
        resume: check.steps.some((s) => s.resume),
        frame: (f) => {
          frames.push(f)
          progress?.(f, frames.length - 1)
        },
      },
      async ({ initial, advance }) => {
        let state = initial.state
        for (const [index, step] of check.steps.entries()) {
          if (state.won) {
            if (check.steps.slice(index).some((s) => s.resume))
              throw Error('Play finished before the requested save and resume.')
            break
          }
          state = (await advance(step, index)).state
        }
        return { pass: passes(check.expect, state), complete: true, frames } as Run
      },
    )
  } catch (error) {
    signal.throwIfAborted()
    return { pass: false, complete: true, error: (error as Error).message, frames }
  }
}
