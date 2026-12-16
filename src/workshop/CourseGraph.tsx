import { useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, ChevronsRight, Plus, Trash2 } from 'lucide-react'
import { clamp } from '../engine/types'
import {
  platformPosts,
  limits,
  gateDepth,
  maxStops,
  airSpacing,
  stepSpacing,
  type Stop,
  type Course,
} from '../engine/levels'
import { changePoint } from './levelDesign'

function NumberBox({
  name,
  value,
  min,
  max,
  update,
}: {
  name: string
  value: number
  min: number
  max: number
  update: (n: number) => void
}) {
  const [typed, type] = useState<string>()
  const apply = () => {
    if (typed !== undefined && typed.trim() && Number.isFinite(Number(typed)))
      update(clamp(Math.round(Number(typed)), min, max))
    type(undefined)
  }
  return (
    <label>
      {name}
      <input
        type="number"
        aria-label={name}
        step={1}
        min={min}
        max={max}
        value={typed ?? Math.round(value)}
        onChange={(e) => type(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            type(undefined)
            e.stopPropagation()
          }
        }}
      />
      <small>
        {min} to {max}
      </small>
    </label>
  )
}

export function CourseGraph({
  course,
  seed,
  change,
}: {
  seed: number
  course: Course
  change: (course: Course, group?: number) => void
}) {
  const [index, select] = useState(0)
  const [side, toggle] = useState(false)
  const graph = useRef<HTMLDivElement>(null)
  const grab = useRef<{ id: number; offset: number; group: number } | undefined>(undefined)
  const { kind, points } = course
  const count = points.length
  const current = Math.min(index, count - 1)
  const chosen = points[current]
  const ground = kind === 'platformer',
    spatial = kind === 'flight3d'
  const noun = ground ? 'Landing' : spatial ? 'Ring' : 'Target'
  const axis = spatial && side ? 'x' : 'y'
  const { min, max } = axis === 'x' ? { min: -limits.flight3d.side, max: limits.flight3d.side } : limits[kind]
  const value = (p: Stop) => p[axis]!
  const top = (p: Stop) => 32 + (208 * (spatial ? max - value(p) : value(p) - min)) / (max - min)
  const left = (i: number) => (100 * (i + 1)) / (count + 1)
  const distance = spatial ? -gateDepth(current) : (current + 1) * (ground ? stepSpacing : airSpacing)
  const group = useRef(0)
  function aim(i: number, raw: number, group?: number) {
    const target = clamp(Math.round(raw), min, max)
    change(changePoint(course, i, { [axis]: target }), group)
  }
  function focus(i: number, keyboard = false) {
    select(i)
    requestAnimationFrame(() => {
      const spot = graph.current?.querySelector<HTMLButtonElement>('[data-index="' + i + '"]')
      spot?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      if (keyboard) spot?.focus({ preventScroll: true })
    })
  }
  function add() {
    if (count >= maxStops) return
    const next = [...points]
    const other = next[current + 1] || chosen
    const extra: Stop = { ...chosen, y: Math.round((chosen.y + other.y) / 2) }
    if (spatial) extra.x = Math.round((chosen.x! + other.x!) / 2)
    next.splice(current + 1, 0, extra)
    change({ ...course, points: next })
    focus(current + 1)
  }
  function move(to: number) {
    const next = [...points]
    next.splice(to, 0, ...next.splice(current, 1))
    change({ ...course, points: next })
    focus(to)
  }
  const xCoord = (i: number) => 100 * (i + 1)
  const alt = spatial ? chosen.y : 560 - chosen.y
  const zero = spatial ? 0 : ground ? platformPosts(seed, count)[0].y : 270
  const previous = current ? value(points[current - 1]) : zero
  const delta = Math.round((value(chosen) - previous) * (spatial ? 1 : -1))
  const shift =
    delta === 0
      ? side
        ? 'Straight'
        : 'Level'
      : (side ? (delta > 0 ? 'Right ' : 'Left ') : delta > 0 ? 'Up ' : 'Down ') + Math.abs(delta)
  const xEnd = (count + 1) * 100
  const height = top({ x: 0, y: zero })
  const path = 'M0,' + height + points.map((p, i) => ' L' + xCoord(i) + ',' + top(p)).join('')
  return (
    <div className="ld-course">
      <div className="ld-toolbar">
        {spatial ? (
          <div className="ld-group" role="group" aria-label="Path view">
            <button aria-pressed={!side} onClick={() => toggle(false)}>
              Altitude
            </button>
            <button aria-pressed={side} onClick={() => toggle(true)}>
              Left and right
            </button>
          </div>
        ) : (
          <b>{ground ? 'Landing heights' : 'Flight altitude'}</b>
        )}
        <span>
          {count} {ground ? 'platform' : spatial ? 'ring' : 'target'}
          {count === 1 ? '' : 's'} ·{' '}
          {spatial ? -gateDepth(count - 1) : count * (ground ? stepSpacing : airSpacing)}{' '}
          {spatial ? 'units forward' : 'px'}
        </span>
      </div>
      <div className="ld-wrap" role="region" aria-label={noun + ' positions'} tabIndex={0}>
        <div
          ref={graph}
          className={'ld-profile' + (ground ? ' land' : '')}
          style={{ minWidth: Math.max(240, (count + 1) * 67) }}
        >
          <svg viewBox={'0 0 ' + xEnd + ' 280'} preserveAspectRatio="none" aria-hidden="true">
            {[32, 84, 136, 188, 240].map((y) => (
              <line key={y} x1="0" x2={xEnd} y1={y} y2={y} />
            ))}
            {points.map((p, i) => (
              <line key={i} x1={xCoord(i)} y1={top(p)} x2={xCoord(i)} y2="280" />
            ))}
            <path d={path + ' V280 H0 Z'} fill="#78cfc62a" />
            <path
              d={path}
              stroke="#186b69"
              strokeWidth="3"
              strokeDasharray={ground ? '6 6' : undefined}
              vectorEffect="non-scaling-stroke"
              fill="none"
            />
            {ground &&
              points.map((p, i) => {
                const width = (p.width! * 100) / stepSpacing
                return (
                  <g key={i}>
                    <rect
                      x={xCoord(i) - width / 2}
                      y={top(p)}
                      width={width}
                      height={280 - top(p)}
                      fill="#678374"
                    />
                    <rect x={xCoord(i) - width / 2} y={top(p)} width={width} height={9} fill="#21463c" />
                  </g>
                )
              })}
          </svg>
          <span className="ld-axis high">{side ? 'Right' : spatial ? 'Climb' : 'Higher'}</span>
          <span className="ld-axis low">{side ? 'Left' : spatial ? 'Dive' : 'Lower'}</span>
          {points.map((p, i) => (
            <button
              key={i}
              data-index={i}
              className="ld-stop"
              aria-label={noun + ' ' + (i + 1)}
              aria-pressed={i === current}
              style={{ left: left(i) + '%', top: top(p) }}
              onClick={() => select(i)}
              onPointerDown={(e) => {
                if (e.button !== 0 || !graph.current) return
                select(i)
                grab.current = {
                  id: e.pointerId,
                  offset: e.clientY - graph.current.getBoundingClientRect().top - top(p),
                  group: ++group.current,
                }
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onPointerMove={(e) => {
                const held = grab.current
                if (
                  !held ||
                  held.id !== e.pointerId ||
                  !graph.current ||
                  !e.currentTarget.hasPointerCapture(e.pointerId)
                )
                  return
                const f = (e.clientY - graph.current.getBoundingClientRect().top - held.offset - 32) / 208
                aim(i, spatial ? max - f * (max - min) : min + f * (max - min), held.group)
              }}
              onLostPointerCapture={() => {
                grab.current = undefined
              }}
              onKeyDown={(e) => {
                if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return
                e.preventDefault()
                if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
                  focus(clamp(i + (e.key === 'ArrowRight' ? 1 : -1), 0, count - 1), true)
                else aim(i, value(p) + (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1) * (spatial ? 1 : -1))
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>
      <p className="ld-note">
        Drag a number up or down. Use ← → to select {ground ? 'a platform' : spatial ? 'a ring' : 'a target'} and ↑
        ↓ to move it. Hold Shift for a larger step.
      </p>
      <div className="ld-controls">
        <div className="ld-selected">
          <label>
            Selected {noun.toLowerCase()}
            <select value={current} onChange={(e) => focus(Number(e.target.value))}>
              {points.map((_, i) => (
                <option value={i} key={i}>
                  {noun} {i + 1}
                </option>
              ))}
            </select>
          </label>
          <small>
            {distance} {spatial ? 'units forward' : 'px from start'} · {shift}
          </small>
        </div>
        <NumberBox
          key={'elevation' + current}
          name={ground ? 'Landing height' : spatial ? 'Altitude' : 'Height'}
          min={spatial ? limits.flight3d.min : 560 - limits[kind].max}
          max={spatial ? limits.flight3d.max : 560 - limits[kind].min}
          value={alt}
          update={(v) => change(changePoint(course, current, { y: spatial ? v : 560 - v }))}
        />
        {spatial && (
          <NumberBox
            key={'lateral' + current}
            name="Right offset"
            min={-limits.flight3d.side}
            max={limits.flight3d.side}
            value={chosen.x!}
            update={(x) => change(changePoint(course, current, { x }))}
          />
        )}
        {ground && (
          <NumberBox
            key={'width' + current}
            name="Platform width"
            min={limits.platformer.narrow}
            max={limits.platformer.wide}
            value={chosen.width!}
            update={(width) => change(changePoint(course, current, { width }))}
          />
        )}
      </div>
      <div className="ld-row">
        <button className="ws-btn" onClick={add} disabled={count >= maxStops}>
          <Plus />
          Add after
        </button>
        <button
          className="ws-btn"
          onClick={() => {
            change({ ...course, points: points.filter((_, i) => i !== current) })
            focus(Math.min(current, count - 2))
          }}
          disabled={count === 1}
        >
          <Trash2 />
          Remove
        </button>
        <button className="ws-btn" disabled={!current} onClick={() => move(current - 1)}>
          <ArrowLeft />
          Earlier
        </button>
        <button className="ws-btn" disabled={current === count - 1} onClick={() => move(current + 1)}>
          Later
          <ArrowRight />
        </button>
        <button
          className="ws-btn"
          disabled={count < 2}
          onClick={() => change({ ...course, points: points.map((p) => ({ ...p, [axis]: value(chosen) })) })}
        >
          <ChevronsRight />
          {axis === 'x' ? 'Align all' : 'Match heights'}
        </button>
      </div>
    </div>
  )
}
