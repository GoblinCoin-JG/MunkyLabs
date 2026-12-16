import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Circle, Pause, Play, RotateCcw, Square } from 'lucide-react'
import { Modal } from '../ui'
import {
  mountCartridge,
  type Cartridge,
  type CartridgeController,
  type CartridgeStatus,
} from '../engine/cartridge'
import { actual, buttons, maxFrames, maxSteps, parseCheck, expected, type Check } from './model'
import { asCheck, createRecording } from './record'
import { bindInputs, sendInput } from './inputs'
import './recorder.css'

const icons = [ArrowLeft, ArrowRight, ArrowUp, ArrowDown]
type Props = { game: Cartridge; title: string; name: string; accept: (check: Check) => void; close: () => void }
type Phase = 'loading' | 'ready' | 'playing' | 'paused' | 'finished' | 'error'
type View = { phase: Phase; frames: number; count: number; status?: CartridgeStatus; reason?: string }
const loading: View = { phase: 'loading', frames: 0, count: 0 }

export function Recorder({ game, title, name, accept, close }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const controls = useRef<HTMLDivElement>(null)
  const command = useRef<((c: 'start' | 'pause' | 'stop') => void) | undefined>(undefined)
  const [view, show] = useState<View>(loading)
  const [take, restart] = useState(0)
  const [result, finish] = useState<Check>()
  const { phase, frames, count, status, reason } = view
  const elapsed = (frames / 60).toFixed(1)
  const live = phase === 'playing' || phase === 'ready'

  useEffect(() => {
    const owner = new AbortController()
    const signal = owner.signal
    const recording = createRecording()
    let player: CartridgeController | undefined,
      frame = 0
    let mode: Phase = 'loading'
    let pending = false
    let stop = false
    function publish(reason?: string) {
      if (signal.aborted) return
      show({
        phase: mode,
        count: recording.steps.length,
        frames: recording.frames,
        status: player?.snapshot(),
        reason,
      })
    }
    function fail(e: unknown) {
      if (signal.aborted) return
      mode = 'error'
      publish(e instanceof Error ? e.message : 'The game stopped.')
      player?.destroy()
    }
    function end(reason?: string) {
      if (!player || signal.aborted || mode === 'finished' || mode === 'error') return
      mode = 'finished'
      const status = player.snapshot()
      const check = parseCheck(asCheck(name, recording.steps, status))
      if (check) finish(check)
      publish(reason || (status.won ? 'Game complete.' : 'Recording stopped.'))
      player.destroy()
    }
    async function run() {
      const screen = canvas.current!
      const panel = controls.current!
      player = await mountCartridge(screen, game, undefined, fail, undefined, undefined, signal)
      if (signal.aborted) {
        player.destroy()
        return
      }
      if (player.snapshot().won) {
        end('The game finished before any input.')
        return
      }
      const { release, sample } = bindInputs(panel, [screen], signal)
      mode = 'ready'
      publish()
      let last = performance.now()
      command.current = (c) => {
        if (c === 'stop') {
          stop = true
          if (!pending) end()
        } else if (c === 'pause') {
          mode = 'paused'
          release()
          publish()
        } else {
          release()
          last = performance.now()
          mode = 'playing'
          publish()
          panel.focus({ preventScroll: true })
        }
      }
      // Keep a hidden tab from accumulating wait frames or sticky movement.
      document.addEventListener(
        'visibilitychange',
        () => {
          if (document.hidden && mode === 'playing') command.current?.('pause')
        },
        { signal },
      )
      const tick = async (now: number) => {
        if (signal.aborted || mode === 'finished' || mode === 'error') return
        if (mode === 'paused' || document.hidden) {
          last = now
          release()
        } else if (now - last >= 1000 / 60 - 0.1) {
          const input = sample()
          if (mode === 'ready' && !input.tap && !input.keys.length) last = now
          else {
            if (mode === 'ready') mode = 'playing'
            last = Math.max(last + 1000 / 60, now - 1000 / 60)
            if (!recording.append(input)) {
              end('Reached the ' + maxSteps + ' action limit.')
              return
            }
            sendInput(player!, input)
            pending = true
            await player!.advanceTime(1000 / 60)
            pending = false
            if (signal.aborted) return
            if (stop || player!.snapshot().won) {
              end()
              return
            }
            if (recording.frames === maxFrames) {
              end('Reached the 30 second limit.')
              return
            }
            if (recording.frames === 1 || recording.frames % 5 === 0 || recording.steps.at(-1)?.frames === 1)
              publish()
          }
        }
        if (!signal.aborted) frame = requestAnimationFrame(loop)
      }
      function loop(now: number) {
        void tick(now).catch(fail)
      }
      frame = requestAnimationFrame(loop)
    }
    void run().catch(fail)
    return () => {
      command.current = undefined
      owner.abort()
      cancelAnimationFrame(frame)
      player?.destroy()
    }
  }, [take, game, name])

  function leave() {
    if (!frames || phase === 'error' || confirm('Discard these recorded inputs?')) close()
  }
  function again() {
    if (result && !confirm('Replace this recording with a new one?')) return
    show(loading)
    finish(undefined)
    restart((n) => n + 1)
  }
  return (
    <Modal title="Record inputs" wide close={leave}>
      <div className="pc-root pc-recorder">
        <div className="pc-line pc-timer">
          <b>
            {game.title} · {title}
          </b>
          <span className={phase === 'playing' ? 'pc-running' : ''}>
            <Circle />
            {phase === 'playing'
              ? 'Recording'
              : phase === 'finished'
                ? 'Finished'
                : phase === 'paused'
                  ? 'Paused'
                  : phase === 'loading'
                    ? 'Loading'
                    : phase === 'error'
                      ? 'Stopped'
                      : 'Ready'}
          </span>
          <span>{elapsed} / 30 s</span>
          <span>
            {count} / {maxSteps} actions
          </span>
        </div>
        <div
          key={take}
          className="pc-control"
          aria-label="Recording controls"
          role="group"
          ref={controls}
          tabIndex={live ? 0 : -1}
        >
          <canvas aria-label="Input recording player" ref={canvas} width={960} height={540} />
          <progress value={frames} max={maxFrames} aria-label="Recorded time" />
          <p className="pc-reading">{status ? actual(status) : 'Preparing the game…'}</p>
          <div className="pc-pad" hidden={phase === 'finished' || phase === 'error'}>
            {buttons.map((k, i) => {
              const Icon = icons[i]
              return (
                <button key={k} className="ml-btn" aria-label={'Send ' + k} disabled={!live} data-key={k}>
                  {Icon ? <Icon /> : 'Space'}
                </button>
              )
            })}
          </div>
        </div>
        {reason && (
          <p role={phase === 'error' ? 'alert' : 'status'}>
            {reason}
            {result ? ' Suggested result · ' + expected(result.expect) + '. You can edit it before saving.' : ''}
          </p>
        )}
        {live && (
          <small>
            {phase === 'ready'
              ? 'Press a game key or tap the game to begin. Choose Start timer to include an initial wait.'
              : 'Use the arrows, WASD, Space, taps and drags.'}{' '}
            This records game inputs locally with audio off.
          </small>
        )}
        <div className="pc-line pc-footer">
          <button className="ml-link" onClick={leave}>
            Back to checks
          </button>
          {phase === 'ready' && (
            <button className="ml-btn" onClick={() => command.current?.('start')}>
              <Play />
              Start timer
            </button>
          )}
          {phase === 'playing' && (
            <button className="ml-btn" onClick={() => command.current?.('pause')}>
              <Pause />
              Pause recording
            </button>
          )}
          {phase === 'paused' && (
            <button className="ml-btn" onClick={() => command.current?.('start')}>
              <Play />
              Resume recording
            </button>
          )}
          {(phase === 'paused' || phase === 'playing') && (
            <button className="ml-btn primary" disabled={!frames} onClick={() => command.current?.('stop')}>
              <Square />
              Stop recording
            </button>
          )}
          {(phase === 'finished' || phase === 'error') && (
            <button className="ml-btn" onClick={again}>
              <RotateCcw />
              Record again
            </button>
          )}
          {result && (
            <button className="ml-btn primary" onClick={() => accept(result)}>
              Use recording
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
