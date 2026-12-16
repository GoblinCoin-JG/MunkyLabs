import {
  validCheckpoint,
  checkResumed,
  info,
  readSave,
  writeSave,
  saveRules,
  type Checkpoint,
  type ProgressFiles,
} from './playerSave'
import { hitAt, type Hit } from './hit'
import { layoutBounds, motionFrame, type Layout } from './motion'
import { resumeWorker } from './resume'
import { behaviorRunner, sameBehavior } from './behavior'
import { sameMeasurements } from './measurements'
import { hasPaths, flowFromRows, missionProgress, advanceMission } from './missionFlow'
import { asset } from '../../assets'
import { systemData, readEditor, readSystems, reviseEditor, editableExtras, type GameSystem } from './systems'
import { render } from './render'
import {
  cartridgeSource,
  type Cartridge,
  type CartridgeController,
  type CartridgeScene,
  type CartridgeStatus,
} from './guide'
import { startScene } from './sceneGL'
import { gameAudio } from './audio'
import { modelBank } from './media'
import { loadSprites, closeSprites } from './assets'

const aliases: Record<string, string> = {
  KeyA: 'ArrowLeft',
  KeyD: 'ArrowRight',
  KeyW: 'ArrowUp',
  KeyS: 'ArrowDown',
}
const fresh = () => ({ ArrowLeft: false, ArrowRight: false, ArrowUp: false, ArrowDown: false, Space: false })
const equal = (a: CartridgeStatus, b: CartridgeStatus) =>
  a.progress === b.progress &&
  a.score === b.score &&
  a.goal === b.goal &&
  a.won === b.won &&
  a.hint === b.hint &&
  sameBehavior(a.behaviors, b.behaviors) &&
  sameMeasurements(a.measurements, b.measurements)

export async function mountCartridge(
  canvas: HTMLCanvasElement,
  cartridge: Cartridge,
  onStatus?: (s: CartridgeStatus) => void,
  onError?: (error: Error) => void,
  workerURL = asset('/cartridge.js'),
  onEdit?: (system: GameSystem, extras: GameSystem[]) => void,
  checkSignal?: AbortSignal,
  testProgress = false,
): Promise<CartridgeController> {
  const files = [...(cartridge.modules || []), cartridge]
  if (
    files.length > 13 ||
    files.some((file) => typeof file.code !== 'string' || !file.code || file.code.length > 32000)
  )
    throw Error('Use up to 12 modules and 32,000 characters per source file.')
  const source = cartridgeSource(cartridge)
  if (source.length > 128000) throw Error('The cartridge exceeds 128,000 characters.')
  let editor = readEditor(cartridge.editor)
  const systems = readSystems(cartridge.systems ?? [])
  if (!systems || (cartridge.editor !== undefined && (!editor || systems.length)))
    throw Error('Check the game data for this version.')
  const data = editor ? [editor.system, ...(editor.inputs || [])] : systems
  const values = systemData(data)
  let behaviors = behaviorRunner(systems)
  const story = systems.find(hasPaths)
  const flow = story?.kind === 'table' ? flowFromRows(story.value) : undefined
  let mission = flow && missionProgress(flow)
  function completeStep(step: unknown) {
    if (flow && mission) mission = advanceMission(flow, mission, step)
  }
  const layouts: import('./scene').Layouts = new Map()
  const stages: import('./stage').Stages = new Map()
  for (const s of data) {
    if (s.kind === 'scene') layouts.set(s.key, s.value)
    if (s.kind === 'stage') stages.set(s.key, s.value)
  }
  const bounds = editor
    ? undefined
    : Object.fromEntries(
        systems.flatMap((s) => (s.kind === 'stage' || s.kind === 'scene' ? [[s.key, layoutBounds(s)]] : [])),
      )
  const frameBounds = bounds && Object.keys(bounds).length ? bounds : undefined
  // Sample once per frame. The game receives the same poses the renderer
  // and Director use. Tool gestures always edit the authored resting pose.
  const moving = editor
    ? []
    : systems.filter(
        (s): s is Layout => (s.kind === 'scene' || s.kind === 'stage') && s.value.some((r) => !!r.motion),
      )
  const resting = { layouts, stages, values }
  function poseAt(time: number) {
    if (!moving.length || !values) return resting
    const frame = { layouts: new Map(layouts), stages: new Map(stages), values: { ...values } }
    for (const item of moving) {
      if (item.kind === 'stage') {
        const rows = item.value.map((r) => motionFrame(r, time))
        frame.stages.set(item.key, rows)
        frame.values[item.key] = rows
      } else {
        const rows = item.value.map((r) => motionFrame(r, time))
        frame.layouts.set(item.key, rows)
        frame.values[item.key] = rows
      }
    }
    return frame
  }
  let positions = resting
  let interactive = false
  function propose(edit: unknown) {
    if (!editor || !values || !interactive) return
    const next = reviseEditor(editor, edit)
    const extras = editableExtras(next)
    const updated = [next.system, ...extras].filter(
      (s) => JSON.stringify(values[s.key]) !== JSON.stringify(s.value),
    )
    if (!updated.length) return
    editor = next
    for (const s of updated) {
      values[s.key] = s.value
      if (s.kind === 'scene') layouts.set(s.key, s.value)
      if (s.kind === 'stage') stages.set(s.key, s.value)
    }
    onEdit?.(next.system, extras)
  }
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) throw Error('The cartridge needs a 2D canvas.')
  const ctx = context
  const models = modelBank(cartridge.models)
  const sprites = await loadSprites(cartridge.assets)
  let worker: Worker
  try {
    worker = new Worker(workerURL, { name: 'MunkyLabs cartridge' })
  } catch (error) {
    closeSprites(sprites)
    throw error
  }
  canvas.width = 960
  canvas.height = 540
  canvas.tabIndex = checkSignal ? -1 : 0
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
  let renderer: ReturnType<typeof startScene> | undefined
  const audio = gameAudio(cartridge.sounds)
  let scene: CartridgeScene | undefined
  let recordedModels: CartridgeScene['models']
  let targets: import('./targets').ScreenTarget[] = []
  let visibleStages = resting.stages
  let hit: Hit | undefined
  let reported = state
  let keys: Record<string, boolean> = fresh()
  // Retain a short tap until it has reached at least one simulation frame.
  const presses = new Set<string>()
  const pointer = { x: -1, y: -1, down: false, tap: false }
  function clear() {
    keys = fresh()
    presses.clear()
    pointer.down = pointer.tap = false
    hit = undefined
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
    if (e.type === 'pointerdown') hit = hitAt(pointer.x, pointer.y, scene, targets, visibleStages)
  }
  const pointers = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'] as const
  const attached = new AbortController()
  const signal = attached.signal
  if (!checkSignal) {
    canvas.addEventListener('keydown', key, { signal })
    canvas.addEventListener('keyup', key, { signal })
    canvas.addEventListener('blur', clear, { signal })
    window.addEventListener('blur', clear, { signal })
    for (const event of pointers) canvas.addEventListener(event, point, { signal })
  }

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
  let manual = !!checkSignal
  let tick: { remaining: number; resolve: () => void; reject: (error: Error) => void } | undefined
  function report() {
    reported = state
    reportedAt = t
    onStatus?.({ ...state })
  }
  function destroy() {
    if (disposed) return
    tick?.reject(Error('The cartridge has closed.'))
    tick = undefined
    disposed = true
    window.clearTimeout(timeout)
    cancelAnimationFrame(raf)
    checkSignal?.removeEventListener('abort', cancel)
    attached.abort()
    worker.terminate()
    closeSprites(sprites)
    audio.close()
    renderer?.destroy()
    renderer = undefined
    scene = undefined
    targets = []
  }
  function cancel() {
    issue(Error('Stopped playtest.'))
  }
  function issue(error: Error) {
    if (disposed) return
    tick?.reject(error)
    tick = undefined
    destroy()
    if (initialized) onError?.(error)
    else reject(error)
  }
  const canSave =
    (!checkSignal || testProgress) && !editor && (cartridge as Cartridge & { kind?: string }).kind !== 'tool'
  let available = false,
    loading = false
  let lastSave: Checkpoint | undefined
  let frameSettings: Record<string, number> = {}
  let signature: string | undefined
  const rules = () => (signature ??= saveRules(cartridge))
  // Each capture belongs to the controls used to compute that exact frame.
  // Never put a player's raw data into the public status or a playtest report.
  function remember(value: unknown) {
    if (value != null) available = true
    lastSave = validCheckpoint(value) ? value : undefined
    if (available) stateForFrame = lastSave ? 'ready' : value == null ? 'waiting' : 'invalid'
  }
  let stateForFrame: CartridgeStatus['progress']
  function requirePaused() {
    if (!paused || disposed || busy || tick || restart)
      throw Error('Pause the game and wait for the current frame to finish.')
  }
  const progress: ProgressFiles = {
    get key() {
      return 'ml-progress-v1/' + cartridge.id + '/' + rules()
    },
    name: (cartridge.title.replace(/[^a-z0-9_-]+/gi, '-').slice(0, 64) || 'game') + '.munky-save.json',
    capture() {
      requirePaused()
      if (!canSave || !lastSave || loading) throw Error('This game does not have a checkpoint here.')
      return writeSave(cartridge, rules(), frameSettings, state, t, lastSave, mission?.done, behaviors?.save())
    },
    inspect(raw) {
      return info(readSave(raw, cartridge, rules(), settings, flow).point)
    },
    async restore(raw) {
      requirePaused()
      if (!canSave || !available || loading) throw Error('This game is not ready to load progress.')
      const target = readSave(raw, cartridge, rules(), settings, flow)
      const { point } = target
      loading = true
      let candidate: Worker | undefined
      try {
        const incoming = poseAt(point.seconds)
        const trial = await resumeWorker(
          workerURL,
          source,
          {
            t: point.seconds,
            dt: 0,
            keys: fresh(),
            pressed: fresh(),
            pointer: { x: -1, y: -1, down: false, tap: false },
            settings,
            ...(incoming.values && { data: incoming.values }),
            ...(frameBounds && { bounds: frameBounds }),
            ...(target.mission && { mission: target.mission }),
            ...(target.states && { behaviors: target.states }),
            resume: point.checkpoint,
          },
          signal,
          !!checkSignal,
        )
        candidate = trial.worker
        requirePaused()
        // Recheck after the asynchronous worker start in case settings changed.
        readSave(raw, cartridge, rules(), settings, flow)
        const scratch = document.createElement('canvas')
        scratch.width = 960
        scratch.height = 540
        const drawing = scratch.getContext('2d', { alpha: false })
        if (!drawing) throw Error('Cannot preview the saved frame.')
        let copy: unknown
        const restored = render(
          drawing,
          trial.json,
          sprites,
          () => {},
          undefined,
          models,
          undefined,
          incoming.layouts,
          undefined,
          undefined,
          incoming.stages,
          point.seconds,
          undefined,
          (v) => {
            copy = v
          },
        )
        checkResumed(point, restored, copy)
        candidate.onmessage = worker.onmessage
        candidate.onerror = worker.onerror
        worker.terminate()
        worker = candidate
        candidate = undefined
        audio.reset()
        clear()
        pointer.x = pointer.y = -1
        last = 0
        positions = incoming
        t = point.seconds
        frameSettings = { ...settings }
        mission = target.mission
        behaviors = target.behaviors
        consume(trial.json, true)
      } finally {
        candidate?.terminate()
        loading = false
      }
    },
  }
  function send(now: number, init = false, fixedStep?: number) {
    if (disposed || busy) return
    if (!init && (state.won || paused)) return
    busy = true
    const dt = fixedStep ?? (init || !last ? 0 : Math.max(0, Math.min(0.08, (now - last) / 1000)))
    t += dt
    positions = poseAt(t)
    last = now
    // Only one frame in flight. Bound even non-interruptible guest work by
    // terminating the entire worker if it stops responding.
    timeout = window.setTimeout(() => issue(Error('The cartridge stopped responding.')), init ? 12000 : 3000)
    const held = { ...keys }
    const pressed: Record<string, boolean> = fresh()
    for (const code of presses) pressed[code] = held[code] = true
    presses.clear()
    interactive = pointer.down || pointer.tap || Object.values(held).some(Boolean)
    if (canSave) frameSettings = { ...settings }
    worker.postMessage({
      code: init ? source : undefined,
      testing: init && !!checkSignal,
      input: {
        t,
        dt,
        keys: held,
        pressed,
        pointer,
        ...(pointer.tap && hit ? { hit } : {}),
        settings,
        ...(positions.values && { data: positions.values }),
        ...(frameBounds && { bounds: frameBounds }),
        ...(mission && { mission }),
        ...(behaviors && { behaviors: behaviors.input(dt, init) }),
      },
    })
    pointer.tap = false
    hit = undefined
  }
  function again() {
    cancelAnimationFrame(raf)
    if (busy || disposed) return
    if (tick) {
      if (tick.remaining > 1e-9 && !paused && !state.won) {
        const step = Math.min(tick.remaining, 1 / 60)
        tick.remaining -= step
        send(performance.now(), false, step)
        return
      }
      if (!equal(reported, state)) report()
      tick.resolve()
      tick = undefined
    }
    if (!manual && !paused && !state.won) raf = requestAnimationFrame((now) => send(now))
  }
  // For deterministic playtests, take over the clock until playback is
  // resumed. Wait for each worker response before advancing another frame.
  function advanceTime(ms: number) {
    if (disposed || tick) return Promise.reject(Error('The cartridge is unavailable or advancing.'))
    if (!Number.isFinite(ms) || ms < 0 || ms > 60000) return Promise.reject(Error('Advance by 0 to 60000 ms.'))
    manual = true
    return new Promise<void>((resolve, reject) => {
      tick = { remaining: ms / 1000, resolve, reject }
      again()
    })
  }
  function reset() {
    audio.reset()
    clear()
    cancelAnimationFrame(raf)
    pointer.x = pointer.y = -1
    last = t = reportedAt = 0
    if (busy) {
      restart = true
      return
    }
    restart = false
    lastSave = undefined
    if (flow) mission = missionProgress(flow)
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
      consume(e.data.json, false)
    } catch (error) {
      issue(error instanceof Error ? error : Error('Invalid cartridge response.'))
    }
  }
  function consume(json: string, restored: boolean) {
    scene = undefined
    targets = []
    state = render(
      ctx,
      json,
      sprites,
      (world) => {
        renderer ??= startScene(models)
        renderer.draw(world, ctx)
        scene = { camera: world.camera, objects: world.objects, ...(world.models ? { models } : {}) }
      },
      propose,
      models,
      restored ? undefined : audio.frame,
      positions.layouts,
      (areas) => {
        targets = areas
      },
      restored ? undefined : completeStep,
      positions.stages,
      t,
      restored ? undefined : behaviors?.listen,
      canSave ? remember : undefined,
    )
    visibleStages = positions.stages
    if (stateForFrame) state.progress = stateForFrame
    if (behaviors) state.behaviors = behaviors.report()
    // A change during the throttle interval can persist for many identical frames.
    if (
      restored ||
      !initialized ||
      state.won ||
      !t ||
      ((paused || t - reportedAt >= 0.08) && !equal(reported, state))
    )
      report()
    if (!initialized) {
      initialized = true
      resolve()
    }
    again()
  }
  if (checkSignal?.aborted) cancel()
  else {
    checkSignal?.addEventListener('abort', cancel, { once: true })
    reset()
  }
  await ready
  return {
    progress: canSave ? progress : undefined,
    input,
    checkPointer: checkSignal
      ? (point, down = !!point, tap = down) => {
          if (point) {
            pointer.x = point[0]
            pointer.y = point[1]
          }
          pointer.down = down
          pointer.tap = tap
          hit = tap ? hitAt(pointer.x, pointer.y, scene, targets, visibleStages) : undefined
        }
      : undefined,
    enableAudio: audio.enable,
    recordingAudio: audio.recording,
    reset,
    destroy,
    configure,
    advanceTime,
    targets() {
      return structuredClone(targets)
    },
    scene() {
      // Gameplay can continue while the Director inspects an earlier frame.
      if (!checkSignal || !scene?.models) return scene && structuredClone(scene)
      // Recorded frames of one check share an immutable copy of the geometry.
      // Keep a fresh camera and object list for each point in the timeline.
      recordedModels ??= structuredClone(scene.models)
      return { ...structuredClone({ camera: scene.camera, objects: scene.objects }), models: recordedModels }
    },
    snapshot() {
      return { ...state }
    },
    pause(value) {
      paused = value
      audio.pause(value)
      if (!paused) manual = !!checkSignal
      clear()
      last = 0
      if (paused && !equal(reported, state)) report()
      again()
    },
  }
}
