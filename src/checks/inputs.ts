import { buttons, type Key, type Position } from './model.ts'
import type { CartridgeController } from '../engine/cartridge/guide.ts'

const aliases: Record<string, string> = {
  KeyW: 'ArrowUp',
  KeyS: 'ArrowDown',
  KeyA: 'ArrowLeft',
  KeyD: 'ArrowRight',
}

export type FrameInput = { keys: Key[]; point?: Position; down: boolean; tap: boolean }

// Shared by the comparison players and the recorder. A quick tap is kept
// until one simulation frame has seen it, even when a worker is busy.
export function bindInputs(controls: HTMLElement, canvases: HTMLCanvasElement[], signal: AbortSignal) {
  let point: [number, number] | undefined,
    down = false,
    tap = false
  const held = new Set<string>(),
    pressed = new Set<string>()
  function release() {
    held.clear()
    pressed.clear()
    down = tap = false
  }
  const key = (e: KeyboardEvent) => {
    const name = aliases[e.code] || e.code
    if (e.metaKey || e.ctrlKey || e.altKey || !buttons.includes(name as Key)) return
    e.preventDefault()
    if (e.type === 'keydown') {
      if (!e.repeat) pressed.add(name)
      held.add(name)
    } else held.delete(name)
  }
  controls.addEventListener('keydown', key, { signal })
  controls.addEventListener('keyup', key, { signal })
  controls.addEventListener('focusout', release, { signal })
  window.addEventListener('blur', release, { signal })
  for (const element of Array.from(controls.querySelectorAll<HTMLElement>('[data-key]'))) {
    const name = element.dataset.key!
    element.addEventListener(
      'pointerdown',
      (e) => {
        e.preventDefault()
        controls.focus({ preventScroll: true })
        element.setPointerCapture(e.pointerId)
        held.add(name)
        pressed.add(name)
      },
      { signal },
    )
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      element.addEventListener(type, () => held.delete(name), { signal })
    element.addEventListener(
      'click',
      (e) => {
        if (e.detail === 0) pressed.add(name)
      },
      { signal },
    )
  }
  for (const canvas of canvases) {
    const move = (e: PointerEvent) => {
      const rect = canvas.getBoundingClientRect()
      point = [
        Math.max(0, Math.min(960, ((e.clientX - rect.left) / rect.width) * 960)),
        Math.max(0, Math.min(540, ((e.clientY - rect.top) / rect.height) * 540)),
      ]
    }
    canvas.addEventListener(
      'pointerdown',
      (e) => {
        e.preventDefault()
        controls.focus({ preventScroll: true })
        canvas.setPointerCapture(e.pointerId)
        move(e)
        down = tap = true
      },
      { signal },
    )
    canvas.addEventListener('pointermove', move, { signal })
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'])
      canvas.addEventListener(
        type,
        () => {
          down = false
        },
        { signal },
      )
  }
  controls.focus({ preventScroll: true })

  return {
    release,
    sample(): FrameInput {
      const current = {
        keys: buttons.filter((name) => held.has(name) || pressed.has(name)),
        point,
        down: down || tap,
        tap,
      }
      pressed.clear()
      tap = false
      return current
    },
  }
}
export function sendInput(player: CartridgeController, sample: FrameInput) {
  for (const name of buttons) player.input(name, sample.keys.includes(name))
  player.checkPointer!(sample.point, sample.down, sample.tap)
}
