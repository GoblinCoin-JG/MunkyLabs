import type { GameConfig, GameStatus, Controller, World } from './types'
import { readLevel } from './levels'
import { clamp } from './types'
import { flight } from './flight'
import { flatGame } from './flat'

const aliases: Record<string, string> = {
  KeyA: 'ArrowLeft',
  KeyD: 'ArrowRight',
  KeyW: 'ArrowUp',
  KeyS: 'ArrowDown',
}
const valid = new Set(['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Space', 'KeyR'])
const live = new Set(['speed', 'gravity', 'turning', 'boost', 'objective', 'title'])

function sanitize(c: GameConfig) {
  for (const key of ['speed', 'gravity', 'turning', 'boost', 'density'] as const)
    c[key] = clamp(Number(c[key]) || 1, 0.3, 3)
  c.goal = clamp(Math.round(c.goal) || 5, 1, 30)
  c.seed = c.seed | 0
  if (c.level && !readLevel(c.level))
    throw Error('The saved level cannot be played. Review the design in Tool workshop.')
  if (!/^#[\da-f]{3}([\da-f]{3})?$/i.test(c.sky)) c.sky = '#77c9e6'
  if (!/^#[\da-f]{3}([\da-f]{3})?$/i.test(c.accent)) c.accent = '#fa5d35'
}
export function mountGame(
  canvas: HTMLCanvasElement,
  config: GameConfig,
  onStatus?: (s: GameStatus) => void,
): Controller {
  const c = { ...config }
  sanitize(c)
  const s: GameStatus = {
    x: 0,
    y: 0,
    z: 0,
    yaw: 0,
    score: 0,
    goal: 0,
    won: false,
    paused: false,
    hint: '',
    target: '',
  }
  const keys = new Set<string>()
  const emit = () => onStatus?.({ ...s })
  let world: World
  let active = false,
    last = 0,
    frame = 0,
    disposed = false,
    lastSent = -Infinity,
    debt = 0
  function resize(force = false) {
    const b = canvas.getBoundingClientRect()
    const ratio = Math.min(2, window.devicePixelRatio || 1, 1400 / Math.max(b.width, b.height, 1))
    const width = Math.max(1, Math.round(b.width * ratio)),
      height = Math.max(1, Math.round(b.height * ratio))
    if (!force && canvas.width === width && canvas.height === height) return
    world.resize(width, height)
    world.draw()
  }
  function resetState() {
    keys.clear()
    active = false
    last = debt = 0
    s.score = 0
    s.yaw = 0
    s.won = false
    s.goal = c.waypoints?.length || c.goal
    world.reset()
  }
  function reset() {
    resetState()
    world.draw()
    emit()
  }
  function init() {
    world = c.kind === 'flight3d' ? flight(canvas, c, s) : flatGame(canvas, c, s)
    resetState()
    resize(true)
    emit()
  }
  function input(key: string, down: boolean) {
    key = aliases[key] || key
    if (!valid.has(key)) return
    if (!down) {
      keys.delete(key)
      return
    }
    if (keys.has(key) || s.paused) return
    if (key === 'KeyR') {
      reset()
      return
    }
    keys.add(key)
    active = true
    if (world.key && !s.won) {
      world.key(key)
      world.draw()
      emit()
    }
  }
  const keyboard = (event: KeyboardEvent) => {
    if (event.metaKey || event.altKey || event.ctrlKey || !valid.has(aliases[event.code] || event.code)) return
    event.preventDefault()
    if (!event.repeat) input(event.code, event.type === 'keydown')
  }
  const click = (event: MouseEvent) => {
    canvas.focus({ preventScroll: true })
    if (world.pointer && !s.won && !s.paused) {
      const r = canvas.getBoundingClientRect()
      world.pointer(
        ((event.clientX - r.left) * canvas.width) / r.width,
        ((event.clientY - r.top) * canvas.height) / r.height,
      )
      world.draw()
      emit()
    }
  }
  const clear = () => keys.clear()
  canvas.tabIndex = 0
  init()
  canvas.addEventListener('keydown', keyboard)
  canvas.addEventListener('keyup', keyboard)
  canvas.addEventListener('pointerdown', click)
  canvas.addEventListener('blur', clear)
  window.addEventListener('blur', clear)
  const observer = new ResizeObserver(() => resize())
  observer.observe(canvas)

  function animate(now: number) {
    if (disposed) return
    frame = requestAnimationFrame(animate)
    if (!active || s.paused || s.won || c.kind === 'puzzle') {
      last = now
      return
    }
    // Keep physics stable when recording or running on software WebGL.
    debt += last ? clamp((now - last) * 0.001, 0, 0.18) : 0
    last = now
    const before = s.score
    while (debt >= 1 / 120 && !s.won) {
      world.step(1 / 120, keys)
      debt -= 1 / 120
    }
    world.draw()
    if (now - lastSent > 120 || s.score !== before || s.won) {
      emit()
      lastSent = now
    }
  }
  frame = requestAnimationFrame(animate)
  return {
    pause(value) {
      s.paused = value
      last = 0
      keys.clear()
      emit()
    },
    reset,
    input,
    snapshot: () => ({ ...s }),
    teleport(place) {
      keys.clear()
      active = false
      last = debt = 0
      world.teleport(place)
      world.draw()
      emit()
    },
    configure(patch) {
      const changed = Object.keys(patch).some(
        (k) => k !== 'kind' && !live.has(k) && c[k as keyof GameConfig] !== patch[k as keyof typeof patch],
      )
      Object.assign(c, patch, { kind: c.kind })
      sanitize(c)
      if (changed) {
        world.destroy?.()
        init()
      } else {
        world.draw()
        emit()
      }
    },
    destroy() {
      disposed = true
      cancelAnimationFrame(frame)
      observer.disconnect()
      canvas.removeEventListener('keydown', keyboard)
      canvas.removeEventListener('keyup', keyboard)
      canvas.removeEventListener('pointerdown', click)
      canvas.removeEventListener('blur', clear)
      window.removeEventListener('blur', clear)
      world.destroy?.()
    },
  }
}
