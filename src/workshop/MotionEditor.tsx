import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowLeft,
  ArrowRight,
  BetweenHorizontalEnd,
  Focus,
  Move,
  Orbit,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
} from 'lucide-react'
import { Icon, Modal } from '../ui'
import { modelBank } from '../engine/cartridge/media'
import {
  motionFrame,
  motionLabel,
  destination,
  trackOf,
  endTime,
  curves,
  readMotion,
  maxPoints,
  type Layout,
  type Motion,
  type Waypoint,
} from '../engine/cartridge/motion'
import { readSystems, type Row, type StageItem } from '../engine/cartridge/systems'
import type { Build } from './systems'
import { cameraOf, fitScene, floorPoint, projectPoint, type Lens } from './spatial'
import { useLayoutCanvas } from './useLayoutCanvas'
import { useStageCanvas } from './useStageCanvas'
import { Editor } from './RecordEditor'
import { withMotion, insertPoint, locate, motionPreset, movePoint, pointTime, setPoint } from './motionPlan'
import './motion.css'

type Media = Pick<Build, 'assets' | 'models' | 'systems'>
type Props = {
  system: Layout
  game?: Media
  item: Row
  change: (motion?: Motion) => void
}
type SceneProps = { name: string; game?: Media; rows: Row[]; time: number; lens: Lens }
type Shot = { track: Motion; point: number; group?: number }
const modes = { once: 'Play once', loop: 'Repeat', bounce: 'Back and forth' }
const easing = {
  linear: 'Steady',
  ease: 'Ease in and out',
  in: 'Speed up',
  out: 'Slow down',
  hold: 'Hold then jump',
}
const round = (value: number) => Number(value.toFixed(2))
const label = (s: number) => round(s) + 's'
function Stage({ game, name, rows, time }: SceneProps) {
  const { surface, problem } = useStageCanvas(game?.assets, name, rows as StageItem[], [], 1, true, true, time)
  return (
    <>
      <canvas aria-label="Animated 2D layout" width={960} height={540} ref={surface} />
      {problem && <span role="alert">{problem}</span>}
    </>
  )
}
function Space({ game, name, rows, lens }: SceneProps) {
  const geometry = useMemo(() => modelBank(game?.models), [game?.models])
  const selected = useMemo(() => new Set<string>(), [])
  const { surface, error } = useLayoutCanvas(name, rows, geometry, lens, selected)
  return (
    <>
      <canvas aria-label="Animated 3D layout" width={960} height={540} ref={surface} />
      {error && <span role="alert">{error}</span>}
    </>
  )
}
function lensFor(system: Layout, item: Row, track: Motion): Lens {
  if (system.kind === 'stage') return { center: [0, 0, 0], distance: 10, elevation: 0.6, yaw: 0 }
  return fitScene([...system.value, ...track.points.map((p) => ({ ...item, ...destination(item, p) }))])
}
function PathEditor({ system, game, item, change, close }: Props & { close: () => void }) {
  const original = trackOf(item)
  const [{ track, point, group }, set] = useState<Shot>(() => ({
    track: original || motionPreset(item, 'slide'),
    point: 0,
  }))
  const [history, keep] = useState<Shot[]>([])
  const [lens, look] = useState(() => lensFor(system, item, track))
  const [playing, play] = useState(false)
  const [sample, seek] = useState<number>()
  const [outline, show] = useState(true)
  const drag = useRef<{ pointer: number; index: number; group: number; dx: number; dy: number } | undefined>(
    undefined,
  )
  const flat = system.kind === 'stage'
  const View = flat ? Stage : Space
  const selected = track.points[point]
  const pose = destination(item, selected)
  const total = round(endTime(track))
  const time = sample ?? pointTime(track, point)
  const camera = cameraOf(lens)
  const route = [destination(item), ...track.points.map((p) => destination(item, p))].map((p) =>
    flat ? p : projectPoint(camera, [p.x, p.y, p.z]),
  )
  const rows = system.value.map((r) =>
    r.id === item.id
      ? motionFrame({ ...item, motion: sample === undefined ? { ...track, mode: 'once' } : track }, time)
      : motionFrame(r, time),
  )
  const tail = track.points.at(-1)!
  const snapBack = track.mode === 'loop' && !!(tail.x || tail.y || tail.z || tail.turn % 360)
  const valid = readMotion(track, flat)
  const changed = JSON.stringify(original) !== JSON.stringify(track)
  const [issue, notice] = useState('')
  const [discard, ask] = useState(false)
  function dismiss() {
    if (changed && (original || history.length)) {
      play(false)
      ask(true)
    } else close()
  }
  useEffect(() => {
    if (!playing) return
    let raf = 0,
      last = 0
    const start = performance.now()
    const offset = sample === undefined || sample >= total ? 0 : sample
    function tick(now: number) {
      const t = offset + (now - start) / 1000
      if (t >= total) {
        seek(total)
        play(false)
        return
      }
      if (now - last >= 1000 / 36) {
        seek(t)
        last = now
      }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, total])
  function focus(index: number) {
    play(false)
    seek(undefined)
    set({ track, point: index })
  }
  function update(next: Motion, index = point, gesture?: number) {
    play(false)
    seek(undefined)
    notice('')
    ask(false)
    if (gesture === undefined || group !== gesture) keep((old) => [...old.slice(-47), { track, point }])
    set({ track: next, point: index, group: gesture })
  }
  function field(patch: Partial<Waypoint>) {
    update(setPoint(track, point, patch))
  }
  function relocate(e: ReactPointerEvent<SVGSVGElement>, index: number, group: number) {
    const box = e.currentTarget.getBoundingClientRect()
    const x = ((e.clientX - box.left) * 960) / box.width + (drag.current?.dx || 0),
      y = ((e.clientY - box.top) * 540) / box.height + (drag.current?.dy || 0)
    const here = destination(item, track.points[index])
    const onFloor = !flat ? floorPoint(camera, x, y, here.y) : undefined
    if (!flat && !onFloor) return
    const offsets = flat ? locate(item, x, y) : locate(item, onFloor!.x, here.y, onFloor!.z)
    update(setPoint(track, index, offsets), index, group)
  }
  function grab(e: ReactPointerEvent<SVGSVGElement>) {
    if (!outline || !e.isPrimary || e.button !== 0) return
    const id = (e.target as Element).closest('[data-point]')?.getAttribute('data-point')
    const index = id ? Number(id) - 1 : point
    const p = id && route[index + 1]
    const box = e.currentTarget.getBoundingClientRect()
    const dx = p ? p.x - ((e.clientX - box.left) * 960) / box.width : 0
    const dy = p ? p.y - ((e.clientY - box.top) * 540) / box.height : 0
    drag.current = { pointer: e.pointerId, index, group: e.timeStamp, dx, dy }
    e.currentTarget.setPointerCapture(e.pointerId)
    if (id) focus(index)
    else relocate(e, index, e.timeStamp)
  }
  function adjust(key: 'x' | 'y' | 'z' | 'turn', value: number) {
    if (key === 'turn') field({ turn: value })
    else {
      const next = { ...pose, [key]: value }
      field(locate(item, next.x, next.y, next.z))
    }
  }
  function add(origin = false) {
    if (track.points.length >= maxPoints) return
    update(insertPoint(track, item, point, origin), point + 1)
  }
  function number(name: string, value: number, min: number, max: number, step: number, edit: (n: number) => void) {
    return (
      <label key={name}>
        <span>{name}</span>
        <Editor
          field={{ key: name, label: name, type: 'number', min, max, step }}
          set={(_, v) => edit(Number(v))}
          value={round(value)}
        />
      </label>
    )
  }
  function apply(next?: Motion) {
    try {
      const revised = { ...system, value: withMotion<Row>(system.value, item, next) }
      if (!readSystems([revised, ...(game?.systems || []).filter((s) => s.key !== system.key)]))
        throw Error('The motion does not fit the editor data limit. Remove a point or shorten game data.')
      change(next)
      close()
    } catch (e) {
      notice((e as Error).message)
    }
  }
  return (
    <Modal title={'Animate · ' + String(item.label || item.id)} close={dismiss} wide>
      <div className="mo-view">
        <div className="mo-body">
          <div className="mo-left">
            <div className="mo-bar">
              <b>{flat ? '2D motion' : '3D motion'}</b>
              <div className="mo-tools">
                {!flat && (
                  <>
                    <Icon title="Rotate view" onClick={() => look({ ...lens, yaw: lens.yaw + Math.PI / 4 })}>
                      <Orbit />
                    </Icon>
                    <Icon title="Fit motion" onClick={() => look(lensFor(system, item, track))}>
                      <Focus />
                    </Icon>
                  </>
                )}
                <button type="button" className="ml-btn" aria-pressed={outline} onClick={() => show(!outline)}>
                  Show path
                </button>
              </div>
            </div>
            <div className="mo-screen">
              <View game={game} name={system.key} rows={rows} time={time} lens={lens} />
              <svg
                viewBox="0 0 960 540"
                style={{ pointerEvents: outline ? 'auto' : 'none' }}
                aria-label="Motion path"
                role="img"
                onPointerDown={grab}
                onPointerMove={(e) => {
                  const g = drag.current
                  if (g?.pointer === e.pointerId) relocate(e, g.index, g.group)
                }}
                onLostPointerCapture={() => {
                  drag.current = undefined
                }}
              >
                {outline && (
                  <>
                    {route.map((p, i) => {
                      const q = route[i - 1]
                      return (
                        p &&
                        q && (
                          <g key={i}>
                            <line x1={q.x} y1={q.y} x2={p.x} y2={p.y} stroke="#142536" strokeWidth="6" />
                            <line
                              x1={q.x}
                              y1={q.y}
                              x2={p.x}
                              y2={p.y}
                              stroke="#ffdf79"
                              strokeDasharray="10 7"
                              strokeWidth="3"
                            />
                          </g>
                        )
                      )
                    })}
                    {route
                      .map((p, i) => ({ p, i }))
                      .sort((a, b) => Number(a.i === point + 1) - Number(b.i === point + 1))
                      .map(
                        ({ p, i }) =>
                          p && (
                            <g
                              key={i}
                              data-point={i || undefined}
                              transform={'translate(' + p.x + ' ' + p.y + ')'}
                            >
                              {i ? (
                                <circle
                                  r={i === point + 1 ? 21 : 18}
                                  fill={i === point + 1 ? '#ffd56c' : '#163446'}
                                  stroke="white"
                                  strokeWidth={3}
                                />
                              ) : (
                                <rect
                                  width="28"
                                  height="28"
                                  x="-14"
                                  y="-14"
                                  fill="#163446"
                                  stroke="white"
                                  strokeWidth={3}
                                />
                              )}
                              <text
                                x={0}
                                y={7}
                                fontSize={19}
                                fontWeight={700}
                                textAnchor="middle"
                                fill={i === point + 1 ? '#142536' : 'white'}
                              >
                                {i || 'S'}
                              </text>
                            </g>
                          ),
                      )}
                  </>
                )}
              </svg>
            </div>
            <div className="mo-transport">
              <Icon title={playing ? 'Pause motion' : 'Play motion'} onClick={() => play(!playing)}>
                {playing ? <Pause /> : <Play />}
              </Icon>
              <Icon
                title="Go to start"
                onClick={() => {
                  play(false)
                  seek(0)
                }}
              >
                <RotateCcw />
              </Icon>
              <input
                aria-label="Motion time"
                type="range"
                min={0}
                max={total}
                step={0.01}
                value={round(time)}
                onChange={(e) => {
                  play(false)
                  seek(e.target.valueAsNumber)
                }}
              />
              <output>
                {label(time)} / {label(total)}
              </output>
            </div>
            <small>
              {outline ? 'Drag a numbered point or tap to place it.' : 'Show the path to move points.'}{' '}
              {flat ? 'The square is the starting position.' : 'Drag moves across X and Z. Change height with Y.'}
            </small>
            <div className="mo-picks">
              <b>Starting paths</b>
              {(['slide', 'lift', 'spin', 'square'] as const).map((n, i) => (
                <button
                  key={n}
                  className="ml-btn"
                  onClick={() => {
                    const next = motionPreset(item, n)
                    update(next, 0)
                    if (!flat) look(lensFor(system, item, next))
                  }}
                >
                  {['Slide', 'Bob', 'Spin', 'Circuit'][i]}
                </button>
              ))}
            </div>
          </div>
          <div className="mo-config">
            <div className="mo-fields">
              <label>
                Playback
                <select
                  aria-label="Playback"
                  value={track.mode}
                  onChange={(e) => update({ ...track, mode: e.target.value as Motion['mode'] })}
                >
                  {Object.entries(modes).map(([value, title]) => (
                    <option value={value} key={value}>
                      {title}
                    </option>
                  ))}
                </select>
              </label>
              {number('Delay (s)', track.delay, 0, 600, 0.01, (n) => update({ ...track, delay: n }))}
            </div>
            <div className="mo-bar">
              <b>
                Point {point + 1} of {track.points.length}
              </b>
              <div className="mo-tools">
                <Icon
                  title="Move point earlier"
                  disabled={!point}
                  onClick={() => update(movePoint(track, point, point - 1), point - 1)}
                >
                  <ArrowLeft />
                </Icon>
                <Icon
                  title="Move point later"
                  disabled={point === track.points.length - 1}
                  onClick={() => update(movePoint(track, point, point + 1), point + 1)}
                >
                  <ArrowRight />
                </Icon>
                <Icon
                  title="Remove point"
                  disabled={track.points.length < 2}
                  onClick={() =>
                    update(
                      { ...track, points: track.points.filter((_, i) => i !== point) },
                      Math.max(0, point - 1),
                    )
                  }
                >
                  <Trash2 />
                </Icon>
              </div>
            </div>
            <div className="mo-points">
              {track.points.map((p, i) => (
                <button
                  key={i}
                  aria-label={'Point ' + (i + 1)}
                  aria-pressed={i === point}
                  onClick={() => focus(i)}
                >
                  {i + 1}
                  <small>{label(p.seconds)}</small>
                </button>
              ))}
            </div>
            <div className="mo-fields">
              {number('Point X', pose.x, flat ? 0 : -512, flat ? 960 : 512, flat ? 1 : 0.01, (v) =>
                adjust('x', v),
              )}
              {number(
                flat ? 'Point Y' : 'Height Y',
                pose.y,
                flat ? 0 : -512,
                flat ? 540 : 512,
                flat ? 1 : 0.01,
                (v) => adjust('y', v),
              )}
              {!flat && number('Point Z', pose.z, -512, 512, 0.01, (v) => adjust('z', v))}
              {number('Turn (°)', selected.turn, -1440, 1440, 1, (v) => adjust('turn', v))}
              {number('Travel (s)', selected.seconds, 0.01, 600, 0.01, (seconds) => field({ seconds }))}
              <label>
                Timing
                <select
                  aria-label="Timing"
                  value={selected.curve}
                  onChange={(e) => field({ curve: e.target.value as Waypoint['curve'] })}
                >
                  {curves.map((n) => (
                    <option key={n} value={n}>
                      {easing[n]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="mo-tools">
              <button className="ml-btn" disabled={track.points.length >= maxPoints} onClick={() => add()}>
                <Plus />
                Add point
              </button>
              <button className="ml-btn" disabled={track.points.length >= maxPoints} onClick={() => add(true)}>
                <BetweenHorizontalEnd />
                To start
              </button>
            </div>
            {snapBack && (
              <small>
                Repeat jumps back to the start after the last point. Add a point at the start to close the path.
              </small>
            )}
            <small>
              Times are per segment. Turn is relative to the starting angle. The whole path moves with the object.
            </small>
          </div>
        </div>
        {issue && <div role="alert">{issue}</div>}
        <div className="mo-bar mo-footer">
          <div className="mo-tools">
            <Icon
              title="Undo motion edit"
              disabled={!history.length}
              onClick={() => {
                play(false)
                seek(undefined)
                set(history.at(-1)!)
                keep(history.slice(0, -1))
              }}
            >
              <Undo2 />
            </Icon>
            {original && (
              <button className="ml-link" onClick={() => apply()}>
                Remove motion
              </button>
            )}
          </div>
          <div className="mo-tools">
            <button className="ml-btn" onClick={dismiss}>
              Cancel
            </button>
            <button className="ml-btn primary" disabled={!valid || !changed} onClick={() => apply(track)}>
              Use motion
            </button>
          </div>
        </div>
        {discard && (
          <Modal title="Discard motion edits?" close={() => ask(false)}>
            <div className="mo-confirm">
              This will close the motion editor without using the changes to this path.
            </div>
            <div className="mo-tools">
              <button className="ml-btn" onClick={close}>
                Discard edits
              </button>
              <button className="ml-btn primary" onClick={() => ask(false)}>
                Keep editing
              </button>
            </div>
          </Modal>
        )}
      </div>
    </Modal>
  )
}
export function MotionEditor(props: Props) {
  const [open, show] = useState(false)
  const motion = trackOf(props.item)
  return (
    <>
      <div className="mo-trigger">
        <button type="button" className="ml-btn" onClick={() => show(true)}>
          <Move />
          {motion ? 'Edit motion' : 'Animate object'}
        </button>
        {motion && <small>{motionLabel(motion)}</small>}
      </div>
      {open && createPortal(<PathEditor {...props} close={() => show(false)} />, document.body)}
    </>
  )
}
