import { useEffect, useRef, useState } from 'react'
import { Camera, CirclePause, CirclePlay, RotateCcw, Trophy } from 'lucide-react'
import { mountGame } from '../engine'
import type { GameConfig, Controller, GameStatus } from '../engine'
import type { PanelProps } from '../types'
import { capture } from '../director/drawing'

type PreviewProps = Partial<Pick<PanelProps, 'ask'>> & {
  game: GameConfig
  prompt: string
  busy: boolean
  onReady?: (value: boolean) => void
}

export function Preview({ game, prompt, ask, busy, onReady }: PreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<Controller | null>(null)
  const [paused, setPaused] = useState(false)
  const [status, setStatus] = useState<GameStatus>()
  const [error, setError] = useState('')
  const [retry, setRetry] = useState(0)
  const puzzle = game.kind === 'puzzle'
  const jump = game.kind === 'platformer'
  const configured = useRef(game)
  const keys = jump
    ? ['ArrowLeft', 'ArrowRight', 'Space']
    : ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space']
  useEffect(() => {
    const node = canvas.current!
    try {
      engine.current = mountGame(node, configured.current, (s) => {
        setStatus((prev) =>
          prev?.score === s.score && prev.goal === s.goal && prev.won === s.won && prev.hint === s.hint ? prev : s,
        )
      })
      setError('')
      onReady?.(true)
    } catch {
      onReady?.(false)
      setError('The preview could not start. Check graphics support or try again.')
    }
    return () => {
      engine.current?.destroy()
      engine.current = null
    }
  }, [retry, onReady])
  useEffect(() => {
    if (JSON.stringify(game) === JSON.stringify(configured.current)) return
    function apply() {
      try {
        engine.current?.configure({
          turning: 1,
          boost: 1,
          density: 1,
          timeOfDay: 'day',
          collectible: 'letter',
          waypoints: undefined,
          level: undefined,
          objective: undefined,
          ...game,
        })
        configured.current = game
      } catch {
        configured.current = game
        onReady?.(false)
        setError('The preview could not update. Restart it or try another template.')
      }
    }
    if (onReady) {
      apply()
      return
    }
    const id = setTimeout(apply, 90)
    return () => clearTimeout(id)
  }, [game, retry, onReady])
  useEffect(() => {
    engine.current?.pause(paused || busy)
  }, [paused, busy, retry])

  function restart() {
    setPaused(false)
    engine.current?.reset()
    canvas.current?.focus({ preventScroll: true })
  }

  return (
    <section className="ws-preview">
      <div className="ws-stage">
        <canvas key={retry} ref={canvas} aria-label="Playable preview" />
        {error ? (
          <div className="ws-error">
            {error}
            <button className="ws-btn" onClick={() => setRetry(retry + 1)}>
              Retry
            </button>
          </div>
        ) : (
          <>
            <div className="ws-counter">
              <i className={paused ? 'paused' : ''} />
              {paused ? 'Paused' : 'Preview'}
              {status && !puzzle && (
                <span>
                  {status.score} / {status.goal}
                </span>
              )}
            </div>
            <div className="ws-capture">
              {ask && (
                <button
                  title="Ask Codex about this frame"
                  aria-label="Ask Codex about this frame"
                  onClick={() => {
                    const frame = capture(canvas.current!)
                    if (!puzzle) setPaused(true)
                    ask(prompt, frame)
                  }}
                >
                  <Camera />
                </button>
              )}
              {!puzzle && (
                <button
                  title={paused ? 'Resume' : 'Pause'}
                  aria-label={paused ? 'Resume' : 'Pause'}
                  onClick={() => {
                    setPaused(!paused)
                    if (paused) canvas.current?.focus({ preventScroll: true })
                  }}
                >
                  {paused ? <CirclePlay /> : <CirclePause />}
                </button>
              )}
              <button title="Restart preview" aria-label="Restart preview" onClick={restart}>
                <RotateCcw />
              </button>
            </div>
            {status?.won && (
              <button onClick={restart} className="ws-won">
                <Trophy /> Completed · Play again
              </button>
            )}
          </>
        )}
      </div>
      {!error && (
        <>
          <div className="ws-help">
            {puzzle ? (
              status?.hint || 'Select a tile to play'
            ) : (
              <>
                Click scene · <strong>WASD</strong> {jump ? 'move' : 'steer'} · <strong>Space</strong>{' '}
                {jump ? 'jump' : 'boost'}
              </>
            )}
          </div>
          {!puzzle && (
            <div className="ws-touch">
              {keys.map((code, i) => (
                <button
                  key={code}
                  onPointerDown={(e) => {
                    e.preventDefault()
                    setPaused(false)
                    e.currentTarget.setPointerCapture(e.pointerId)
                    engine.current?.input(code, true)
                  }}
                  onLostPointerCapture={() => engine.current?.input(code, false)}
                  disabled={paused}
                >
                  {code === 'Space' ? (jump ? 'Jump' : 'Boost') : ['←', '→', '↑', '↓'][i]}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </section>
  )
}
