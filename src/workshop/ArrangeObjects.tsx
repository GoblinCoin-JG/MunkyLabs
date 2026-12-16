import { useMemo, useState, useRef } from 'react'
import { createPortal } from 'react-dom'
import { ArrowRight, Check, Dices, Minus, Plus, RotateCcw } from 'lucide-react'
import { Modal, Icon } from '../ui'
import { type Row, type GameSystem, rowLimit, reviseSystem } from '../engine/cartridge/systems'
import type { ModelBank } from '../engine/cartridge/media'
import { withSystem, type Build } from './systems'
import { fitScene } from './spatial'
import { useLayoutCanvas } from './useLayoutCanvas'
import { arrange, defaults, patterns, type Plan } from './arrange'
import './arrange.css'

type Props = {
  scene: Extract<GameSystem, { kind: 'scene' }>
  initial: string
  game?: Build
  geometry: ModelBank
  apply: (rows: Row[], first: string) => void
  close: () => void
}
type NumericKey = { [K in keyof Plan]: Plan[K] extends number ? K : never }[keyof Plan]
const notes: Record<Plan['pattern'], string> = {
  Transform: 'Move and rotate the selected objects together. Scale from the lowest base.',
  Line: 'Repeat the selection toward +X. Set the heading to change direction.',
  Grid: 'Fill rows from the selection across X, then along Z. The original occupies the first slot.',
  Ring: 'Place copies around the center of the selection, starting along +Z.',
  Scatter: 'Distribute copies inside a circle. Spacing separates group centers. Check for overlaps in the game.',
}

export function ArrangeObjects({ scene, initial, game, geometry, apply, close }: Props) {
  const [ids, select] = useState(() => new Set([initial]))
  const [plan, edit] = useState<Plan>(defaults)
  const [filter, search] = useState('')
  const [spin, orbit] = useState({ yaw: 0.48, elevation: 0.57, zoom: 1 })
  const drag = useRef<{ id: number; x: number; y: number; start: typeof spin } | undefined>(undefined)
  const rows = scene.value
  const { pattern } = plan
  const repeat = pattern !== 'Transform'
  const outcome = useMemo(() => {
    try {
      const result = arrange(rows, ids, plan)
      // Use the same validator as Apply, including the whole-game data limit
      // and triangle budget for imported models.
      if (game) {
        const original = game.systems?.find((s) => s.key === scene.key)
        if (!original) throw Error('This layout is unavailable. Reopen the editor.')
        withSystem(game, original, reviseSystem(scene, result.value))
      } else reviseSystem(scene, result.value)
      return { result, changed: JSON.stringify(rows) !== JSON.stringify(result.value) }
    } catch (error) {
      return { problem: (error as Error).message }
    }
  }, [game, scene, rows, ids, plan])
  const preview = outcome.result?.value || rows
  const highlights = outcome.result?.highlight || ids
  const lens = useMemo(() => {
    const fitted = fitScene(preview)
    return { ...fitted, yaw: spin.yaw, elevation: spin.elevation, distance: fitted.distance * spin.zoom }
  }, [preview, spin])
  const { surface, error } = useLayoutCanvas(scene.key, preview, geometry, lens, highlights)
  const matches = rows.filter((r) =>
    [r.label, r.id, r.role, r.shape].join(' ').toLowerCase().includes(filter.toLowerCase().trim()),
  )
  function change(patch: Partial<Plan>) {
    edit((prev) => ({ ...prev, ...patch }))
  }
  function number(key: NumericKey, title: string, min: number, max: number, step = 0.01) {
    return (
      <label>
        {title}
        <input
          type="number"
          aria-label={title}
          value={Number.isFinite(plan[key]) ? plan[key] : ''}
          min={min}
          max={max}
          step={step}
          onChange={(e) => change({ [key]: e.target.valueAsNumber })}
        />
      </label>
    )
  }
  function zoom(factor: number) {
    orbit({ ...spin, zoom: Math.max(0.1, Math.min(6, spin.zoom * factor)) })
  }
  const problem = outcome.problem || error
  const count = preview.length - rows.length
  return createPortal(
    <Modal title="Arrange objects" wide close={close}>
      <div className="gl-arrange">
        <div className="gl-modes">
          {patterns.map((name) => (
            <button key={name} aria-pressed={name === pattern} onClick={() => change({ pattern: name })}>
              {name}
            </button>
          ))}
        </div>
        <div className="gl-arrange-main">
          <div className="gl-arrange-view">
            <canvas
              ref={surface}
              width={960}
              height={540}
              aria-label="Arrangement preview"
              onPointerDown={(e) => {
                if (e.button !== 0 || !e.isPrimary) return
                e.currentTarget.setPointerCapture(e.pointerId)
                drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, start: spin }
              }}
              onPointerMove={(e) => {
                const d = drag.current
                if (!d || d.id !== e.pointerId) return
                orbit({
                  ...d.start,
                  yaw: d.start.yaw + (d.x - e.clientX) * 0.01,
                  elevation: Math.min(Math.PI / 2, Math.max(0.1, d.start.elevation + (e.clientY - d.y) * 0.01)),
                })
              }}
              onLostPointerCapture={() => {
                drag.current = undefined
              }}
            />
            <div className="gl-arrange-line">
              <button className="ml-link" onClick={() => orbit({ yaw: 0, elevation: Math.PI / 2, zoom: 1 })}>
                Top view
              </button>
              <button className="ml-link" onClick={() => orbit({ yaw: 0.48, elevation: 0.57, zoom: 1 })}>
                Perspective
              </button>
              <span style={{ flex: 1 }} />
              <Icon title="Zoom out" onClick={() => zoom(1.25)}>
                <Minus />
              </Icon>
              <Icon title="Zoom in" onClick={() => zoom(0.8)}>
                <Plus />
              </Icon>
            </div>
            <div className="gl-arrange-line">
              <b>{ids.size} selected</b>
              <span style={{ flex: 1 }} />
              <button
                className="ml-link"
                disabled={!matches.length}
                onClick={() => select(new Set(matches.map((o) => String(o.id))))}
              >
                {filter ? 'Select matches' : 'Select all'}
              </button>
              <button className="ml-link" onClick={() => select(new Set())}>
                Clear
              </button>
            </div>
            <input
              type="search"
              aria-label="Find objects"
              value={filter}
              onChange={(e) => search(e.target.value)}
              placeholder="Search by name, role or shape"
            />
            <div className="gl-arrange-list" role="group" aria-label="Choose objects">
              {matches.map((r) => (
                <label key={String(r.id)}>
                  <input
                    type="checkbox"
                    checked={ids.has(String(r.id))}
                    onChange={(e) => {
                      const next = new Set(ids)
                      if (e.target.checked) next.add(String(r.id))
                      else next.delete(String(r.id))
                      select(next)
                    }}
                    aria-label={'Include ' + (r.label || r.id)}
                  />
                  <i style={{ background: String(r.color) }} />
                  <span>
                    {String(r.label || r.id)}
                    <small>
                      {String(r.role)} · {String(r.id)}
                    </small>
                  </span>
                </label>
              ))}
              {!matches.length && <small>No matching objects.</small>}
            </div>
          </div>
          <div className="gl-arrange-options">
            <p>{notes[pattern]}</p>
            {repeat && (
              <>
                <div className="gl-arrange-fields">
                  {number('copies', 'Copies', 1, rowLimit, 1)}
                  {pattern === 'Grid' && number('columns', 'Columns', 1, rowLimit, 1)}
                  {(pattern === 'Ring' || pattern === 'Scatter') && number('radius', 'Radius', 0.01, 512)}
                  {pattern !== 'Ring' && number('spacing', 'Spacing', pattern === 'Scatter' ? 0 : 0.01, 512)}
                </div>
                {pattern === 'Scatter' && (
                  <div className="gl-arrange-fields">
                    {number('seed', 'Seed', 0, 999999, 1)}
                    <button
                      className="ml-btn"
                      onClick={() =>
                        change({ seed: Number.isInteger(plan.seed) ? (plan.seed + 1) % 1000000 : 17 })
                      }
                    >
                      <Dices /> New seed
                    </button>
                  </div>
                )}
              </>
            )}
            <div className="gl-arrange-fields">
              {number('x', 'Offset X', -1024, 1024)}
              {number('y', 'Offset Y', -1024, 1024)}
              {number('z', 'Offset Z', -1024, 1024)}
            </div>
            <div className="gl-arrange-fields">
              {number('angle', repeat ? 'Heading (°)' : 'Turn (°)', -360, 360, 1)}
              {number('scale', 'Scale (%)', 1, 1000, 1)}
            </div>
            {repeat && (
              <label className="gl-arrange-line">
                <input
                  type="checkbox"
                  checked={plan.orient}
                  onChange={(e) => change({ orient: e.target.checked })}
                />
                {pattern === 'Scatter'
                  ? 'Vary rotation'
                  : pattern === 'Ring'
                    ? 'Rotate with ring'
                    : 'Rotate with heading'}
              </label>
            )}
            <label>
              {repeat ? 'Role for copies' : 'Role for selection'}
              <select value={plan.role} onChange={(e) => change({ role: e.target.value })}>
                <option value="">Keep original roles</option>
                {scene.roles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </label>
            <div className="gl-arrange-line">
              <label className="gl-arrange-line">
                <input
                  type="checkbox"
                  checked={!!plan.color}
                  onChange={(e) =>
                    change({
                      color: e.target.checked
                        ? String(rows.find((r) => ids.has(String(r.id)))?.color || '#8ec898')
                        : '',
                    })
                  }
                />{' '}
                Use one tint
              </label>
              {plan.color && (
                <input
                  type="color"
                  aria-label="Group tint"
                  value={plan.color}
                  onChange={(e) => change({ color: e.target.value })}
                />
              )}
            </div>
            <small>
              {repeat
                ? 'Original objects stay in place. New objects have unique IDs. Test how the game handles their roles.'
                : 'Each object keeps its identity and links. Drag the preview to orbit.'}
            </small>
          </div>
        </div>
        {!!problem ? (
          <p role="alert">{problem} Preview shows the original layout.</p>
        ) : (
          <div className="gl-arrange-line gl-count" role="status">
            <b>{repeat ? count + ' new objects' : ids.size + ' selected'}</b>
            <ArrowRight size={15} />
            <span>
              {preview.length} of {rowLimit} slots used
            </span>
            {outcome.result?.coincident && <strong>Some objects share the same center.</strong>}
          </div>
        )}
        <div className="ml-actions">
          <button className="ml-btn" onClick={() => edit(defaults)}>
            <RotateCcw />
            Reset
          </button>
          <button className="ml-btn" onClick={close}>
            Cancel
          </button>
          <button
            className="ml-btn primary"
            disabled={!outcome.changed || !!problem}
            onClick={() => {
              const result = outcome.result
              if (result && !problem && outcome.changed) apply(result.value, [...result.highlight][0])
            }}
          >
            <Check /> Update layout draft
          </button>
        </div>
      </div>
    </Modal>,
    document.querySelector('.studio') || document.body,
  )
}
