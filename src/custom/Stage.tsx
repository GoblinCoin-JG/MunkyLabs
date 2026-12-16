import { useEffect, useRef, useState } from 'react'
import {
  Camera,
  Save,
  Scan,
  Clapperboard,
  Film,
  ImageDown,
  ImagePlus,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trophy,
  Video,
} from 'lucide-react'
import { progressMenu } from '../engine/cartridge/progressMenu'
import { Signature } from '../art/Signature'
import { AudioButton } from './AudioButton'
import { sameBehavior } from '../engine/cartridge/behavior'
import { sameMeasurements } from '../engine/cartridge/measurements'
import { mountCartridge } from '../engine/cartridge'
import type { Cartridge, CartridgeController, CartridgeStatus, CartridgeScene } from '../engine/cartridge/guide'
import { capture, saveFile } from '../director/drawing'
import { ClipReview, useRecorder } from '../director/Clip'
import { Icon } from '../ui'

import type { GameSystem } from '../engine/cartridge/systems'

type StageProps = {
  onRecording: (recording: boolean) => void
  suspended: boolean
  onPlaying?: (running: boolean) => void
  identity: import('../types').Project
  onEdit?: (system: GameSystem, extras: GameSystem[]) => void
  source: Cartridge
  tuned: Cartridge
  game: boolean
  saveFrame: (
    image: string,
    destination: 'chat' | 'canvas' | 'storyboard' | 'direct',
    scene?: CartridgeScene,
    targets?: import('../engine/cartridge/targets').ScreenTarget[],
  ) => void
  checked: (status: 'idle' | 'passed' | 'failed') => void
  repair?: (message: string) => void
}

export default function Stage({
  source,
  tuned,
  game,
  saveFrame,
  repair,
  checked,
  onEdit,
  identity,
  onRecording,
  suspended,
  onPlaying,
}: StageProps) {
  const engine = useRef<CartridgeController | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [status, show] = useState<CartridgeStatus>()
  const [paused, pause] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'starting' | 'playing' | 'error'>('idle')
  const [error, warn] = useState('')
  const sequence = useRef(0)
  const closeMenu = useRef<undefined | (() => void)>(undefined)
  const active = phase === 'playing'
  useEffect(() => {
    if (!active) return
    // Reveal the player once on start. Later status changes must never
    // pull the user away from the brief or a control they are adjusting.
    const frame = requestAnimationFrame(() => {
      const player = canvas.current?.closest('.ct-stage')
      const scroll = player?.closest('.ct-root')
      if (!player || !scroll) return
      const rect = player.getBoundingClientRect(),
        bounds = scroll.getBoundingClientRect()
      const top = rect.top - bounds.top - 10
      const bottom = rect.bottom - bounds.bottom + 12
      if (top < 0 || bottom > 0) scroll.scrollBy({ top: Math.min(top, bottom > 0 ? bottom : 0) })
    })
    return () => cancelAnimationFrame(frame)
  }, [active])
  useEffect(() => {
    onPlaying?.(phase === 'playing' || phase === 'starting')
    return () => onPlaying?.(false)
  }, [phase, onPlaying])
  const rec = useRecorder(canvas, undefined, active && game ? source : undefined)
  const recording = rec.elapsed !== undefined
  useEffect(() => {
    onRecording(recording)
    return () => onRecording(false)
  }, [recording, onRecording])
  useEffect(() => {
    if (suspended && active && engine.current && !paused && !status?.won) {
      engine.current.pause(true)
      pause(true)
    }
  }, [suspended, active, paused, status?.won])

  useEffect(() => {
    if (!rec.review || !engine.current) return
    engine.current.pause(true)
    pause(true)
  }, [rec.review])

  function dispose() {
    sequence.current++
    closeMenu.current?.()
    closeMenu.current = undefined
    engine.current?.destroy()
    engine.current = null
  }
  function fail(reason: unknown) {
    dispose()
    warn(reason instanceof Error ? reason.message.slice(0, 320) : 'The preview stopped unexpectedly.')
    setPhase('error')
    checked('failed')
  }
  useEffect(() => {
    // A restored project or revision should never execute on mount.
    setPhase('idle')
    checked('idle')
    show(undefined)
    return dispose
  }, [source])

  async function start() {
    dispose()
    const generation = sequence.current
    setPhase('starting')
    pause(false)
    warn('')
    try {
      const instance = await mountCartridge(
        canvas.current!,
        tuned,
        (state) => {
          if (sequence.current === generation)
            show((prev) =>
              prev?.hint === state.hint &&
              prev.progress === state.progress &&
              prev.won === state.won &&
              prev.score === state.score &&
              prev.goal === state.goal &&
              sameBehavior(prev.behaviors, state.behaviors) &&
              sameMeasurements(prev.measurements, state.measurements)
                ? prev
                : { ...state },
            )
        },
        (problem) => {
          if (sequence.current === generation) fail(problem)
        },
        undefined,
        (next, extras) => {
          if (sequence.current === generation) onEdit?.(next, extras)
        },
      )
      if (sequence.current !== generation) {
        instance.destroy()
        return
      }
      engine.current = instance
      checked('passed')
      setPhase('playing')
      canvas.current?.focus({ preventScroll: true })
    } catch (reason) {
      if (sequence.current === generation) fail(reason)
    }
  }

  useEffect(() => {
    if (phase !== 'playing') return
    try {
      engine.current?.configure(Object.fromEntries(tuned.controls.map((c) => [c.key, c.value])))
    } catch (reason) {
      fail(reason)
    }
  }, [tuned, phase])

  function progress() {
    const instance = engine.current
    if (!instance || recording || !instance.progress) return
    pause(true)
    closeMenu.current = progressMenu(instance, (restored) => {
      closeMenu.current = undefined
      if (instance !== engine.current) return
      const stay = paused && !restored
      instance.pause(stay)
      pause(stay)
      canvas.current?.focus({ preventScroll: true })
    })
  }
  function toggle() {
    engine.current?.pause(!paused)
    pause(!paused)
    if (paused) canvas.current?.focus({ preventScroll: true })
  }

  function restart() {
    try {
      engine.current?.reset()
      engine.current?.pause(false)
      pause(false)
      canvas.current?.focus({ preventScroll: true })
    } catch (reason) {
      fail(reason)
    }
  }

  function grab(destination: Parameters<StageProps['saveFrame']>[1]) {
    const image = capture(canvas.current!)
    if ((destination === 'chat' || destination === 'direct') && !paused && !status?.won) toggle()
    const scene = destination === 'direct' ? engine.current?.scene?.() : undefined
    saveFrame(
      image,
      destination,
      scene,
      destination === 'direct' && !scene ? engine.current?.targets?.() : undefined,
    )
  }
  function downloadFrame() {
    const name = source.title.replace(/[^a-z0-9._-]+/gi, '-') || 'MunkyLabs'
    canvas.current?.toBlob((image) => {
      if (image) saveFile(image, name + '.png')
    }, 'image/png')
  }
  function record() {
    if (recording) {
      if (!paused && !status?.won) toggle()
      return rec.stop()
    }
    if (paused) toggle()
    canvas.current?.focus({ preventScroll: true })
    rec.start(engine.current?.recordingAudio())
  }
  return (
    <div className="ct-stage">
      <div className="ct-screen">
        <canvas width="960" height="540" ref={canvas} aria-label={tuned.title + ' preview'} />
        {!active && (
          <div className="ct-start">
            {identity.theme !== 'plain' && (
              <Signature
                name={identity.name}
                cover={game && identity.theme !== 'scene' ? identity.cover : undefined}
                identity={identity}
              />
            )}
            <div className="ct-start-content">
              <strong>{source.title}</strong>
              {phase === 'starting' ? (
                <span>Starting preview…</span>
              ) : (
                <button className="ml-btn" onClick={start}>
                  <Play fill="currentColor" />
                  {phase === 'error' ? 'Try again' : game ? 'Start game' : 'Start tool'}
                </button>
              )}
            </div>
          </div>
        )}
        {active && status?.won && (
          <button className="ml-btn ct-won" onClick={restart}>
            <Trophy />
            Complete · Play again
          </button>
        )}
        {active && paused && !status?.won && (
          <button className="ml-btn ct-won" onClick={toggle}>
            <Play />
            Resume
          </button>
        )}
      </div>
      {active && (
        <>
          <div className="ct-panelbar">
            <div className="row">
              <Icon
                title={paused ? 'Resume preview' : 'Pause preview'}
                disabled={recording || status?.won}
                onClick={toggle}
              >
                {paused ? <Play /> : <Pause />}
              </Icon>
              <Icon title="Restart" onClick={restart}>
                <RotateCcw />
              </Icon>
              {game && status?.progress && (
                <Icon title="Game progress" disabled={recording} onClick={progress}>
                  <Save />
                </Icon>
              )}
              <AudioButton engine={engine} canvas={canvas} disabled={recording} />
              {status && (game || status.goal > 0) && (
                <b>
                  {status.score}
                  {status.goal > 0 && ' / ' + status.goal}
                </b>
              )}
              {game && (
                <>
                  <Icon
                    title={recording ? 'Stop recording' : 'Record'}
                    onClick={record}
                    disabled={rec.finishing || (!recording && status?.won)}
                  >
                    {recording ? <Square fill="currentColor" /> : <Video />}
                  </Icon>
                  {recording && <b role="timer">{rec.finishing ? 'Finishing…' : rec.elapsed + 's'}</b>}
                  {!recording && rec.clip && (
                    <Icon title="Review clip" onClick={() => rec.setReview(true)}>
                      <Film />
                    </Icon>
                  )}
                </>
              )}
            </div>
            <div className="row">
              {game && (
                <Icon title="Direct this moment" disabled={recording} onClick={() => grab('direct')}>
                  <Scan />
                </Icon>
              )}
              <Icon title="Save frame as PNG" onClick={downloadFrame}>
                <ImageDown />
              </Icon>
              <Icon title="Ask Codex about this frame" disabled={recording} onClick={() => grab('chat')}>
                <Camera />
              </Icon>
              <Icon title="Add frame to idea canvas" onClick={() => grab('canvas')}>
                <ImagePlus />
              </Icon>
              <Icon title="Save frame to storyboard" onClick={() => grab('storyboard')}>
                <Clapperboard />
              </Icon>
            </div>
          </div>
          {status?.hint && <p className="ct-hint">{status.hint}</p>}
          {game && status?.behaviors && (
            <details className="ct-readings">
              <summary>Behavior states</summary>
              <dl>
                {tuned.systems?.map(
                  (s) =>
                    s.kind === 'behavior' && (
                      <div key={s.key}>
                        <dt>{s.title}</dt>
                        <dd>{s.value.find((row) => row.id === status.behaviors?.[s.key])?.label}</dd>
                      </div>
                    ),
                )}
              </dl>
            </details>
          )}
          {game && status?.measurements && (
            <details className="ct-readings">
              <summary>Game measurements</summary>
              <dl>
                {Object.entries(status.measurements).map(([name, value]) => (
                  <div key={name}>
                    <dt>{name}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          )}
          {game && rec.error && (
            <p className="ct-hint" role="alert">
              {rec.error}
            </p>
          )}
          {game && rec.review && rec.clip && (
            <ClipReview
              clip={rec.clip}
              title={source.title}
              close={() => rec.setReview(false)}
              editFrame={(image) => {
                rec.setReview(false)
                // A recorded frame has no synchronized 3D trace. Never use
                // the live camera for an earlier moment.
                saveFrame(image, 'direct')
              }}
            />
          )}
          {game && (
            <div className="ct-touch">
              {['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].map((code, i) => (
                <button
                  disabled={paused || status?.won}
                  key={code}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    e.currentTarget.setPointerCapture(e.pointerId)
                    engine.current?.input(code, true)
                  }}
                  onLostPointerCapture={() => engine.current?.input(code, false)}
                >
                  {['←', '→', '↑', '↓', 'Space'][i]}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {error && (
        <p className="ct-hint" role="alert">
          Preview stopped. {error}{' '}
          {repair && (
            <button
              className="ml-link"
              onClick={() => repair('Fix this preview error while keeping the intended design. ' + error)}
            >
              Prepare a fix with Codex
            </button>
          )}
        </p>
      )}
    </div>
  )
}
