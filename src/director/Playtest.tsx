import { uid } from '../model'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Camera,
  Check,
  ChevronRight,
  Circle,
  Download,
  Film,
  Flag,
  Goal,
  MapPin,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  Square,
  Trophy,
  Video,
  X,
  Zap,
} from 'lucide-react'
import { playerLook } from '../engine/presentation'
import { gameHTML, mountGame, type Controller, type GameStatus } from '../engine'
import { capture, saveFile } from './drawing'
import { FrameEditor } from './FrameEditor'
import { ClipReview, useRecorder } from './Clip'
import { sameWorld, type Beat, type DirectorProps, describeBeat, mission } from './types'

// This handoff exists only between clicking "Revisit" and opening the playtest.
let returnTo: { project: string; id: string } | undefined
export function revisit(props: DirectorProps, beat: Beat) {
  returnTo = { project: props.project.id, id: beat.id }
  props.navigate('play')
}

export function Playtest(props: DirectorProps) {
  const { project } = props
  return <Player key={project.id + project.game.kind + project.game.seed} {...props} />
}

function Player({ project, update, ask, navigate }: DirectorProps) {
  const { game, beats } = project
  const canvas = useRef<HTMLCanvasElement>(null)
  const controller = useRef<Controller | null>(null)
  const [startAt] = useState(() =>
    beats.find((b) => returnTo?.project === project.id && b.id === returnTo.id && sameWorld(b, game)),
  )
  const [state, setState] = useState<GameStatus>()
  const [error, setError] = useState('')
  const [paused, setPaused] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [still, setStill] = useState<Beat>()
  const [saved, setSaved] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [locations, setLocations] = useState(false)
  const rec = useRecorder(canvas, () => controller.current!.snapshot())
  const places = beats.filter((b) => sameWorld(b, game))
  const editing = !!still || rec.review
  const recording = rec.elapsed !== undefined
  const previousConfig = useRef(game)
  useEffect(() => {
    returnTo = undefined
    const el = canvas.current!
    try {
      const api = mountGame(el, previousConfig.current, setState)
      controller.current = api
      if (startAt?.state) api.teleport(startAt.state)
      el.focus({ preventScroll: true })
      return () => {
        api.destroy()
        controller.current = null
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to start the game.')
    }
  }, [startAt])
  useEffect(() => {
    if (controller.current && JSON.stringify(game) !== JSON.stringify(previousConfig.current)) {
      const worldChanged = JSON.stringify(game.waypoints) !== JSON.stringify(previousConfig.current.waypoints)
      const current = controller.current.snapshot()
      const { kind: _, ...config } = game
      controller.current.configure({ ...config, waypoints: game.waypoints, level: game.level })
      if (worldChanged && !current.won) controller.current.teleport(current)
      previousConfig.current = game
    }
  }, [game])
  useEffect(() => {
    controller.current?.pause(paused || editing || locations)
    if (!editing && !locations && !paused) focusGame()
  }, [paused, editing, locations])
  useEffect(() => {
    if (!saved) return
    const timer = setTimeout(() => setSaved(false), 5000)
    return () => clearTimeout(timer)
  }, [saved])
  useEffect(() => {
    if (!expanded || editing) return
    const leave = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open], .work[inert]'))
        setExpanded(false)
    }
    window.addEventListener('keydown', leave)
    return () => window.removeEventListener('keydown', leave)
  }, [expanded, editing])

  function focusGame() {
    canvas.current?.focus({ preventScroll: true })
  }
  function reset() {
    controller.current?.reset()
    setPaused(false)
    setLocations(false)
    focusGame()
  }
  function edit(image: string, state: GameStatus) {
    setSaved(false)
    rec.setReview(false)
    setStill({
      id: uid(),
      image,
      state,
      kind: game.kind,
      seed: game.seed,
      notes: '',
      title: 'Moment ' + (beats.length + 1),
    })
  }
  function snap() {
    if (!controller.current || !canvas.current || recording) return
    try {
      edit(capture(canvas.current), controller.current.snapshot())
    } catch {
      setError('Unable to capture this frame. Please try again.')
    }
  }
  function save(beat: Beat, send: boolean) {
    const next = [...beats, beat]
    update(
      { beats: next, ...(beat.waypoint ? { game: { ...game, waypoints: mission(next, game) } } : {}) },
      'Captured ' + beat.title,
    )
    setStill(undefined)
    setSaved(true)
    if (send) {
      setExpanded(false)
      setPaused(true)
      ask(describeBeat(beat), beat.image)
    }
  }
  async function download() {
    setExporting(true)
    try {
      const source = await gameHTML(game, playerLook(project))
      saveFile(new Blob([source], { type: 'text/html' }), (game.title || project.name) + '.html')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to export game.')
    } finally {
      setExporting(false)
    }
  }
  function record() {
    if (recording) {
      rec.stop()
      return
    }
    setPaused(false)
    setLocations(false)
    focusGame()
    rec.start()
  }
  const flight = game.kind.startsWith('flight')
  const touch = [
    ['ArrowLeft', ArrowLeft],
    ['ArrowRight', ArrowRight],
    ...(flight
      ? ([
          ['ArrowUp', ArrowUp],
          ['ArrowDown', ArrowDown],
        ] as const)
      : []),
    ['Space', Zap],
  ] as const
  return (
    <section className={'md-stage' + (expanded ? ' md-expanded' : '')} aria-label="Playtest">
      <div className="md-viewport" style={{ background: game.sky }}>
        <canvas
          ref={canvas}
          aria-label={game.title + ' · game'}
          onKeyDown={(e) => {
            if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
            if (e.code === 'KeyC') snap()
            if (e.code === 'KeyP') setPaused((p) => !p)
          }}
        />
        <div className="md-hud md-row">
          {state && (
            <>
              <div className="md-row md-glass md-goal">
                {game.waypoints?.length ? <Flag /> : <Goal />}
                <span>{state.target}</span>
                <b>
                  {state.score} / {state.goal}
                </b>
              </div>
              {recording && (
                <div className="md-row md-glass md-rec">
                  <Circle /> {rec.elapsed}s
                </div>
              )}
            </>
          )}
          <button
            className="md-btn md-glass md-square"
            title={expanded ? 'Exit focus mode' : 'Focus mode'}
            aria-label={expanded ? 'Exit focus mode' : 'Focus mode'}
            onClick={() => {
              setExpanded(!expanded)
              focusGame()
            }}
          >
            {expanded ? <Minimize /> : <Maximize />}
          </button>
        </div>
        {state && !editing && !locations && (state.won || paused) && (
          <div className="md-paused">
            {state.won ? <Trophy /> : <Pause />}
            <strong>
              {state.won ? (game.kind === 'puzzle' ? 'Puzzle solved' : 'Mission complete') : 'Paused'}
            </strong>
            <button className="md-btn" onClick={state.won ? reset : () => setPaused(false)}>
              {state.won ? (
                <>
                  <RotateCcw /> Play again
                </>
              ) : (
                <>
                  <Play /> Resume
                </>
              )}
            </button>
          </div>
        )}
        {locations && (
          <div className="md-places">
            <div className="md-row">
              <strong>Return to a capture</strong>
              <button
                className="md-btn md-square"
                aria-label="Close locations"
                onClick={() => setLocations(false)}
              >
                <X />
              </button>
            </div>
            {places.map((b) => (
              <button
                key={b.id}
                className="md-btn"
                onClick={() => {
                  if (state?.won) controller.current?.reset()
                  controller.current?.teleport(b.state!)
                  setPaused(false)
                  setLocations(false)
                }}
              >
                <img src={b.image} alt="" />
                <span>{b.title}</span>
                <ChevronRight />
              </button>
            ))}
          </div>
        )}
        {state && !state.won && !paused && !locations && (
          <>
            <div className="md-hint md-glass">{state.hint}</div>
            {game.kind !== 'puzzle' && (
              <div className="md-touch">
                {touch.map(([key, Icon]) => (
                  <button
                    className="md-btn md-glass"
                    key={key}
                    aria-label={key === 'Space' ? (flight ? 'Boost' : 'Jump') : key}
                    onPointerDown={(e) => {
                      e.preventDefault()
                      e.currentTarget.setPointerCapture(e.pointerId)
                      controller.current?.input(key, true)
                    }}
                    onLostPointerCapture={() => controller.current?.input(key, false)}
                  >
                    <Icon />
                  </button>
                ))}
              </div>
            )}
          </>
        )}
        {saved && (
          <button onClick={() => navigate('storyboard')} className="md-btn md-saved">
            <Check /> Added to storyboard <ChevronRight />
          </button>
        )}
        {(error || rec.error) && (
          <div className="md-error md-row" role="alert">
            {error || rec.error}
            {state && (
              <button
                className="md-btn md-square"
                aria-label="Dismiss"
                onClick={() => {
                  setError('')
                  rec.setError('')
                }}
              >
                <X />
              </button>
            )}
          </div>
        )}
      </div>
      <div className="md-controls md-row">
        <div className="md-row">
          <button
            className="md-btn md-square"
            disabled={!state || state.won || recording}
            aria-label={paused ? 'Resume' : 'Pause'}
            title={paused ? 'Resume (P)' : 'Pause (P)'}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play /> : <Pause />}
          </button>
          <button
            className="md-btn md-square"
            disabled={!state}
            aria-label="Restart"
            title="Restart (R)"
            onClick={reset}
          >
            <RotateCcw />
          </button>
          {places.length > 0 && (
            <button
              disabled={recording}
              className="md-btn md-square"
              title="Saved locations"
              aria-label="Saved locations"
              aria-pressed={locations}
              onClick={() => setLocations(!locations)}
            >
              <MapPin />
            </button>
          )}
        </div>
        <div className="md-row">
          {!recording && rec.clip && (
            <button
              className="md-btn md-square"
              aria-label="Review clip"
              title="Review clip"
              onClick={() => rec.setReview(true)}
            >
              <Film />
            </button>
          )}
          <button
            className="md-btn md-bordered"
            title="Record up to 90 seconds of gameplay"
            disabled={rec.finishing || !state || (state.won && !recording)}
            onClick={record}
          >
            {rec.finishing ? (
              'Finishing…'
            ) : recording ? (
              <>
                <Square fill="currentColor" /> Stop
              </>
            ) : (
              <>
                <Video /> Record
              </>
            )}
          </button>
          <button
            className="md-btn md-primary"
            title="Capture and mark up (C)"
            disabled={!state || recording}
            onClick={snap}
          >
            <Camera /> Capture
          </button>
        </div>
        <button
          className="md-btn md-bordered"
          aria-label="Export game"
          title="Download standalone HTML game"
          onClick={download}
          disabled={exporting}
        >
          <Download /> <span>Export game</span>
        </button>
      </div>
      {still && <FrameEditor initial={still} game={game} isNew close={() => setStill(undefined)} save={save} />}
      {rec.review && rec.clip && (
        <ClipReview clip={rec.clip} title={game.title} close={() => rec.setReview(false)} edit={edit} />
      )}
    </section>
  )
}
