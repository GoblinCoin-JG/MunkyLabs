import { useEffect, useRef, useState } from 'react'
import { Camera, Clapperboard, ImageDown, ImagePlus, Pause, Play, RotateCcw, Trophy } from 'lucide-react'
import { mountCartridge } from '../engine/cartridge'
import type { Cartridge, CartridgeController, CartridgeStatus } from '../engine/cartridge/guide'
import { capture, saveFile } from '../director/drawing'
import { Icon } from '../ui'

type StageProps = {
  source: Cartridge
  tuned: Cartridge
  game: boolean
  saveFrame: (image: string, destination: 'chat' | 'canvas' | 'storyboard') => void
  repair: (message: string) => void
}

export default function Stage({ source, tuned, game, saveFrame, repair }: StageProps) {
  const engine = useRef<CartridgeController | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [status, show] = useState<CartridgeStatus>()
  const [paused, pause] = useState(false)
  const [phase, setPhase] = useState<'idle' | 'starting' | 'playing' | 'error'>('idle')
  const [error, warn] = useState('')
  const sequence = useRef(0)

  function dispose() {
    sequence.current++
    engine.current?.destroy()
    engine.current = null
  }
  function fail(reason: unknown) {
    dispose()
    warn(reason instanceof Error ? reason.message.slice(0, 320) : 'The preview stopped unexpectedly.')
    setPhase('error')
  }
  useEffect(() => {
    // A restored project or revision should never execute on mount.
    setPhase('idle')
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
              prev.won === state.won &&
              prev.score === state.score &&
              prev.goal === state.goal
                ? prev
                : { ...state },
            )
        },
        (problem) => {
          if (sequence.current === generation) fail(problem)
        },
      )
      if (sequence.current !== generation) {
        instance.destroy()
        return
      }
      engine.current = instance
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
    if (destination === 'chat' && !paused && !status?.won) toggle()
    saveFrame(image, destination)
  }
  function downloadFrame() {
    const name = source.title.replace(/[^a-z0-9._-]+/gi, '-') || 'MunkyLabs'
    canvas.current?.toBlob((image) => {
      if (image) saveFile(image, name + '.png')
    }, 'image/png')
  }
  const active = phase === 'playing'
  return (
    <div className="ct-stage">
      <div className="ct-screen">
        <canvas width="960" height="540" ref={canvas} aria-label={tuned.title + ' preview'} />
        {!active && (
          <div className="ct-start">
            {phase === 'starting' ? (
              <span>Starting preview…</span>
            ) : (
              <button className="ml-btn" onClick={start}>
                <Play fill="currentColor" />
                {phase === 'error' ? 'Try again' : game ? 'Start game' : 'Start tool'}
              </button>
            )}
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
              <Icon title={paused ? 'Resume preview' : 'Pause preview'} disabled={status?.won} onClick={toggle}>
                {paused ? <Play /> : <Pause />}
              </Icon>
              <Icon title="Restart" onClick={restart}>
                <RotateCcw />
              </Icon>
              {status && (game || status.goal > 0) && (
                <b>
                  {status.score}
                  {status.goal > 0 && ' / ' + status.goal}
                </b>
              )}
            </div>
            <div className="row">
              <Icon title="Save frame as PNG" onClick={downloadFrame}>
                <ImageDown />
              </Icon>
              <Icon title="Ask Codex about this frame" onClick={() => grab('chat')}>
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
          <button
            className="ml-link"
            onClick={() => repair('Fix this preview error while keeping the intended design. ' + error)}
          >
            Prepare a fix with Codex
          </button>
        </p>
      )}
    </div>
  )
}
