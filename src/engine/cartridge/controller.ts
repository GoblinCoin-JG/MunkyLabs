import { asset } from '../../assets'
import { render } from './render'
import type { Cartridge, CartridgeController, CartridgeStatus } from './guide'

const aliases: Record<string, string> = {
  KeyA: 'ArrowLeft',
  KeyD: 'ArrowRight',
  KeyW: 'ArrowUp',
  KeyS: 'ArrowDown',
}
const fresh = () => ({ ArrowLeft: false, ArrowRight: false, ArrowUp: false, ArrowDown: false, Space: false })
const equal = (a: CartridgeStatus, b: CartridgeStatus) =>
  a.score === b.score && a.goal === b.goal && a.won === b.won && a.hint === b.hint

export async function mountCartridge(
  canvas: HTMLCanvasElement,
  cartridge: Cartridge,
  onStatus?: (s: CartridgeStatus) => void,
  onError?: (error: Error) => void,
  workerURL = asset('/cartridge.js'),
): Promise<CartridgeController> {
  if (typeof cartridge.code !== 'string' || !cartridge.code || cartridge.code.length > 32000)
    throw Error('Enter a cartridge of up to 32,000 characters.')
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('The cartridge needs a 2D canvas.')
  const worker = new Worker(workerURL, { name: 'MunkyLabs cartridge' })
  canvas.width = 960
  canvas.height = 540
  canvas.tabIndex = 0
  canvas.style.touchAction = 'none'
  const settings: Record<string, number> = Object.create(null)
  function configure(values: Record<string, number>) {
    for (const c of cartridge.controls.slice(0, 12)) {
      if (!/^[a-z][a-z0-9_]{0,31}$/i.test(c.key)) continue
      const v = Number.isFinite(values[c.key]) ? values[c.key] : (settings[c.key] ?? c.value)
      settings[c.key] = Math.min(c.max, Math.max(c.min, v))
    }
  }
  configure({})
  let state: CartridgeStatus = { score: 0, goal: 0, won: false, hint: '' }
  let reported = state
  let keys: Record<string, boolean> = fresh()
  // Retain a short tap until it has reached at least one simulation frame.
  const presses = new Set<string>()
  const pointer = { x: -1, y: -1, down: false, tap: false }
  function clear() {
    keys = fresh()
    presses.clear()
    pointer.down = pointer.tap = false
  }
  function input(key: string, down: boolean) {
    const code = aliases[key] || key
    if (Object.hasOwn(keys, code)) {
      if (down && !keys[code] && !paused) presses.add(code)
      keys[code] = down
    }
  }
  function key(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey || !Object.hasOwn(keys, aliases[e.code] || e.code)) return
    e.preventDefault()
    input(e.code, e.type === 'keydown')
  }
  function point(e: PointerEvent) {
    if (e.type === 'pointerdown') {
      canvas.focus({ preventScroll: true })
      canvas.setPointerCapture(e.pointerId)
      pointer.tap = pointer.down = true
    } else if (e.type === 'pointerup' || e.type === 'pointercancel') pointer.down = false
    const b = canvas.getBoundingClientRect()
    pointer.x = Math.max(0, Math.min(960, (960 * (e.clientX - b.left)) / b.width))
    pointer.y = Math.max(0, Math.min(540, (540 * (e.clientY - b.top)) / b.height))
  }
  const pointers = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const
  const attached = new AbortController()
  const signal = attached.signal
  canvas.addEventListener('keydown', key, { signal })
  canvas.addEventListener('keyup', key, { signal })
  canvas.addEventListener('blur', clear, { signal })
  window.addEventListener('blur', clear, { signal })
  for (const event of pointers) canvas.addEventListener(event, point, { signal })

  let resolve!: () => void, reject!: (e: Error) => void
  const ready = new Promise<void>((ok, fail) => {
    resolve = ok
    reject = fail
  })
  let initialized = false,
    paused = false,
    disposed = false,
    busy = false,
    restart = false
  let t = 0,
    last = 0,
    raf = 0,
    timeout = 0,
    reportedAt = 0
  function report() {
    reported = state
    reportedAt = t
    onStatus?.({ ...state })
  }
  function destroy() {
    disposed = true
    window.clearTimeout(timeout)
    cancelAnimationFrame(raf)
    attached.abort()
    worker.terminate()
  }
  function issue(error: Error) {
    if (disposed) return
    destroy()
    if (initialized) onError?.(error)
    else reject(error)
  }
  function send(now: number, init = false) {
    if (disposed || busy) return
    if (!init && (state.won || paused)) return
    busy = true
    const dt = init || !last ? 0 : Math.min(0.08, (now - last) / 1000)
    t += dt
    last = now
    // Only one frame in flight. Bound even non-interruptible guest work by
    // terminating the entire worker if it stops responding.
    timeout = window.setTimeout(() => issue(Error('The cartridge stopped responding.')), init ? 12000 : 3000)
    const held = { ...keys }
    for (const code of presses) held[code] = true
    presses.clear()
    worker.postMessage({
      code: init ? cartridge.code : undefined,
      input: { t, dt, keys: held, pointer, settings },
    })
    pointer.tap = false
  }
  function again() {
    cancelAnimationFrame(raf)
    if (!disposed && !paused && !state.won) raf = requestAnimationFrame((now) => send(now))
  }
  function reset() {
    clear()
    cancelAnimationFrame(raf)
    pointer.x = pointer.y = -1
    last = t = reportedAt = 0
    if (busy) {
      restart = true
      return
    }
    restart = false
    send(performance.now(), true)
  }
  worker.onerror = (event) => issue(Error(event.message || 'Cannot load the cartridge runtime.'))
  worker.onmessage = (e) => {
    if (disposed) return
    window.clearTimeout(timeout)
    busy = false
    if (e.data.error) {
      issue(Error(e.data.error))
      return
    }
    if (restart) {
      reset()
      return
    }
    try {
      state = render(ctx, e.data.json)
      // A change during the throttle interval can persist for many identical frames.
      if (!initialized || state.won || !t || ((paused || t - reportedAt >= 0.08) && !equal(reported, state)))
        report()
      if (!initialized) {
        initialized = true
        resolve()
      }
      again()
    } catch (error) {
      issue(error instanceof Error ? error : Error('Invalid cartridge response.'))
    }
  }
  reset()
  await ready
  return {
    input,
    reset,
    destroy,
    configure,
    snapshot() {
      return { ...state }
    },
    pause(value) {
      paused = value
      clear()
      last = 0
      if (paused && !equal(reported, state)) report()
      again()
    },
  }
}
