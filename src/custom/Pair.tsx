import { measurementText } from '../engine/cartridge/measurements'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ArrowUp, ArrowDown, Pause, Play, RotateCcw, Square } from 'lucide-react'
import { mountCartridge, type CartridgeController, type CartridgeStatus } from '../engine/cartridge'
import { runCheck } from '../checks/run'
import { actual, type StoredCheck } from '../checks/model'
import type { Build } from '../workshop/systems'

type Side = { status?: CartridgeStatus; result?: string }
import { buttons as keys } from '../checks/model'
import { bindInputs, sendInput } from '../checks/inputs'
const icons = [ArrowLeft, ArrowRight, ArrowUp, ArrowDown]

// Both workers get the same seed, input samples and number of fixed 60 Hz
// frames. A slow display slows both games equally. No wall-clock drift.
async function play(
  canvases: HTMLCanvasElement[],
  games: Build[],
  signal: AbortSignal,
  update: (i: number, s: Side) => void,
  ready: () => void,
  paused: { current: boolean },
  controls: HTMLDivElement,
) {
  const players: CartridgeController[] = []
  let frame = 0
  try {
    await Promise.all(
      games.map(async (game, i) => {
        players[i] = await mountCartridge(
          canvases[i],
          game,
          (s) => update(i, { status: s }),
          undefined,
          undefined,
          undefined,
          signal,
        )
      }),
    )
    signal.throwIfAborted()
    ready()
    const { release, sample } = bindInputs(controls, canvases, signal)
    await new Promise<void>((resolve, reject) => {
      let last = performance.now()
      signal.addEventListener(
        'abort',
        () => {
          cancelAnimationFrame(frame)
          resolve()
        },
        { once: true },
      )
      const tick = async (now: number) => {
        if (signal.aborted) return
        if (paused.current || document.hidden) {
          last = now
          release()
        }
        if (now - last >= 1000 / 60 - 0.1) {
          const count = Math.min(3, Math.max(1, Math.floor(((now - last) * 60) / 1000 + 0.006)))
          last = Math.max(last + (count * 1000) / 60, now - 1000 / 60)
          const input = sample()
          for (const player of players) sendInput(player, input)
          try {
            await Promise.all(players.map((p) => p.advanceTime((count * 1000) / 60)))
          } catch (e) {
            reject(e)
            return
          }
          if (players.every((p) => p.snapshot().won)) {
            resolve()
            return
          }
        }
        if (!signal.aborted) frame = requestAnimationFrame(tick)
      }
      frame = requestAnimationFrame(tick)
    })
  } finally {
    cancelAnimationFrame(frame)
    players.forEach((p) => p.destroy())
  }
}

type Test = { id: number; check?: StoredCheck }
export function Pair({
  left,
  right,
  checks,
  onTest,
}: {
  left: Build
  right: Build
  checks: StoredCheck[]
  onTest: (game: Build, ok: boolean) => void
}) {
  const holder = useRef<HTMLDivElement>(null)
  const [test, start] = useState<Test>()
  const [busy, setBusy] = useState(false)
  const [stopped, stop] = useState(false),
    paused = useRef(false)
  const [isPaused, setPaused] = useState(false)
  const [sides, set] = useState<Side[]>([{}, {}])
  const [issue, fail] = useState('')
  const [checkId, select] = useState('')
  const check = checks.find((c) => c.id === checkId)
  function reset(check?: StoredCheck) {
    stop(false)
    setPaused(false)
    paused.current = false
    start((t) => ({ id: (t?.id || 0) + 1, check }))
  }
  useEffect(() => {
    if (!test) return
    const ctrl = new AbortController(),
      signal = ctrl.signal
    const canvases = Array.from(holder.current!.querySelectorAll('canvas'))
    const games = [left, right]
    set([{}, {}])
    setBusy(true)
    fail('')
    const update = (i: number, value: Side) => {
      if (!signal.aborted) set((s) => s.map((old, j) => (i === j ? { ...old, ...value } : old)))
    }
    const ready = () => {
      if (!signal.aborted) {
        setBusy(false)
        onTest(right, true)
      }
    }
    async function run() {
      if (!test?.check) return play(canvases, games, signal, update, ready, paused, holder.current!)
      const c = test.check
      const result = await Promise.all(
        games.map(async (g, i) => {
          const r = await runCheck(canvases[i], g, c, signal, (f) => update(i, { status: f.state }), false)
          update(i, { result: r.error || (r.pass ? 'Passed' : 'Failed') })
          return r
        }),
      )
      if (!signal.aborted) {
        setBusy(false)
        onTest(right, !result[1].error)
      }
    }
    void run().then(
      () => {
        if (!signal.aborted) {
          stop(true)
          paused.current = true
          ctrl.abort()
        }
      },
      (e) => {
        if (signal.aborted) return
        fail((e as Error).message)
        onTest(right, false)
        setBusy(false)
        stop(true)
        ctrl.abort()
      },
    )
    return () => ctrl.abort()
  }, [test, left, right])
  return (
    <div className="lab-test">
      <div className="lab-testbar">
        <button className="ml-btn primary" onClick={() => reset()}>
          {test ? (
            <>
              <RotateCcw />
              Restart both
            </>
          ) : (
            <>
              <Play />
              Play together
            </>
          )}
        </button>
        {test && !stopped && !busy && !test.check && (
          <button
            className="ml-btn"
            onClick={() => {
              paused.current = !paused.current
              stop(false)
              setPaused(paused.current)
            }}
          >
            {isPaused ? <Play /> : <Pause />}
            {isPaused ? 'Resume both' : 'Pause both'}
          </button>
        )}
        {test && !stopped && (
          <button
            className="ml-btn"
            onClick={() => {
              start(undefined)
              setBusy(false)
              fail('')
            }}
          >
            <Square />
            Stop comparison
          </button>
        )}
        {!!checks.length && (
          <>
            <select aria-label="Saved check" value={checkId} onChange={(e) => select(e.target.value)}>
              <option value="">Choose a check…</option>
              {checks.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button className="ml-btn" disabled={!check} onClick={() => reset(check)}>
              Run on both
            </button>
          </>
        )}
      </div>
      {busy && (
        <small role="status">{test?.check ? 'Running ' + test.check.name + '…' : 'Starting both players…'}</small>
      )}
      {issue && <p role="alert">{issue}</p>}
      {test && (
        <div ref={holder} tabIndex={0} className="lab-controls" role="group" aria-label="Shared game controls">
          <div className="lab-grid">
            {sides.map(({ status, result }, i) => (
              <div key={i}>
                <canvas width={960} height={540} aria-label={i === 0 ? 'Left player' : 'Right player'} />
                <div className="lab-score">
                  {result && <strong>{result}</strong>} {status && actual(status)}
                  {status?.measurements && (
                    <small className="lab-readings">{measurementText(status.measurements)}</small>
                  )}
                </div>
              </div>
            ))}
          </div>
          {!test.check && !stopped && (
            <>
              <div className="lab-pad">
                {keys.map((k, i) => {
                  const Icon = icons[i]
                  return (
                    <button key={k} data-key={k} aria-label={'Send ' + k} className="ml-btn">
                      {Icon ? <Icon /> : 'Space'}
                    </button>
                  )
                })}
              </div>
              <small>
                Click either game to control both. Use arrow keys, WASD, Space or touch. Sound is off during
                comparisons.
              </small>
            </>
          )}
        </div>
      )}
    </div>
  )
}
