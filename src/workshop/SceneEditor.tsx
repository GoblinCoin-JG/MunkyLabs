import { useState, useMemo, useRef, type PointerEvent as Pointer } from 'react'
import { Box, Copy, Focus, Minus, Orbit, Plus, Scan, Trash2, LayoutGrid } from 'lucide-react'
import { pickObject } from '../engine/cartridge/scene'
import { MotionEditor } from './MotionEditor'
import { withMotion } from './motionPlan'
import { useLayoutCanvas } from './useLayoutCanvas'
import { ArrangeObjects } from './ArrangeObjects'
import type { Build } from './systems'
import { modelBank } from '../engine/cartridge/media'
import { rowLimit, solidNames, type Row, type GameSystem } from '../engine/cartridge/systems'
import { Icon } from '../ui'
import { Editor } from './RecordEditor'
import { cameraOf, fitScene, floorPoint, snapped, type Lens } from './spatial'
import './spatial.css'

type Props = {
  game?: Build
  initialObject?: string
  scene: Extract<GameSystem, { kind: 'scene' }>
  change: (rows: Row[], group?: number) => void
}
type Drag = { pointer: number; group: number; lens: Lens; x: number; y: number; row?: Row }
const titles: Record<string, string> = { box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder', cone: 'Cone' }
const snap = (a: number) => snapped(a, 0.01)
const at = (e: Pointer<HTMLCanvasElement>) => {
  const b = e.currentTarget.getBoundingClientRect()
  return { x: ((e.clientX - b.left) * 960) / b.width, y: ((e.clientY - b.top) * 540) / b.height }
}
export function SceneEditor({ scene, change, game, initialObject }: Props) {
  const models = game?.models
  const { value: rows, fields } = scene
  const [id, choose] = useState(() =>
    initialObject && rows.some((r) => r.id === initialObject) ? initialObject : String(rows[0].id),
  )
  const object = rows.find((o) => o.id === id) ?? rows[0]
  const [lens, look] = useState(() => fitScene(rows))
  const [move, mode] = useState(true)
  const [step, setStep] = useState(0.5)
  const [arranging, arrange] = useState(false)
  const drag = useRef<Drag | null>(null)
  const geometry = useMemo(() => modelBank(models), [models])
  const shapes = solidNames.filter((key) => !!titles[key] || geometry.has(key))
  const titleOf = (key: string) => titles[key] || models?.find((m) => m.key === key)?.title || key
  const selected = useMemo(() => new Set([String(object.id)]), [object.id])
  const { surface, current, error } = useLayoutCanvas(scene.key, rows, geometry, lens, selected)
  function modify(patch: Row, group?: number, selected = object.id) {
    change(
      rows.map((r) => (r.id === selected ? { ...r, ...patch } : r)),
      group,
    )
  }
  function zoom(factor: number) {
    look({ ...lens, distance: Math.max(0.2, Math.min(2000, lens.distance * factor)) })
  }
  function down(e: Pointer<HTMLCanvasElement>) {
    if (e.button !== 0 || drag.current) return
    const p = at(e)
    const hit = move && current.current ? pickObject(current.current, p.x, p.y) : undefined
    const selected = rows.find((r) => r.id === hit?.id)
    e.currentTarget.setPointerCapture(e.pointerId)
    e.currentTarget.focus({ preventScroll: true })
    if (selected) choose(String(selected.id))
    drag.current = { ...p, row: selected, lens, group: performance.now(), pointer: e.pointerId }
  }
  function motion(e: Pointer<HTMLCanvasElement>) {
    const d = drag.current
    if (!d || d.pointer !== e.pointerId) return
    const p = at(e)
    if (!d.row) {
      look({
        ...d.lens,
        yaw: d.lens.yaw + (d.x - p.x) * 0.006,
        elevation: Math.min(Math.PI / 2, Math.max(0.1, d.lens.elevation + (p.y - d.y) * 0.006)),
      })
      return
    }
    const row = d.row
    const camera = cameraOf(d.lens)
    const start = floorPoint(camera, d.x, d.y, Number(row.y))
    const end = floorPoint(camera, p.x, p.y, Number(row.y))
    if (!start || !end) return
    modify(
      { x: snapped(Number(row.x) + end.x - start.x, step), z: snapped(Number(row.z) + end.z - start.z, step) },
      d.group,
      row.id,
    )
  }
  function add(copy = false) {
    if (rows.length >= rowLimit) return
    let n = rows.length + 1
    while (rows.some((r) => r.id === 'item' + n)) n++
    const nextId = 'item' + n
    const next: Row = copy
      ? {
          ...object,
          id: nextId,
          label: String(object.label).slice(0, 174) + ' copy',
          x: snap(Number(object.x) + Number(object.width) + 0.25),
        }
      : {
          id: nextId,
          label: 'Object ' + n,
          shape: 'box',
          role: scene.roles[0],
          x: snap(lens.center[0]),
          y: 0.5,
          z: snap(lens.center[2]),
          width: 1,
          height: 1,
          depth: 1,
          yaw: 0,
          color: '#87dcc3',
        }
    const list = [...rows, next]
    change(list)
    choose(nextId)
    look({ ...fitScene(list), yaw: lens.yaw, elevation: lens.elevation })
  }
  return (
    <div className="gl-layout">
      <div className="gl-viewport">
        <div className="gs-actions">
          <button className="ml-btn" aria-pressed={move} onClick={() => mode(true)}>
            <Box size={15} />
            Move
          </button>
          <button className="ml-btn" aria-pressed={!move} onClick={() => mode(false)}>
            <Orbit size={15} />
            Orbit
          </button>
          <button className="ml-link" onClick={() => look({ ...lens, yaw: 0, elevation: Math.PI / 2 })}>
            Top view
          </button>
          <span style={{ flex: 1 }} />
          <Icon title="Zoom out" onClick={() => zoom(1.25)}>
            <Minus />
          </Icon>
          <Icon title="Zoom in" onClick={() => zoom(0.8)}>
            <Plus />
          </Icon>
          <Icon title="Frame scene" onClick={() => look(fitScene(rows))}>
            <Scan />
          </Icon>
        </div>
        <canvas
          ref={surface}
          tabIndex={0}
          width={960}
          height={540}
          aria-label="3D object layout"
          aria-describedby="gl-directions"
          data-mode={move ? 'move' : 'orbit'}
          onPointerDown={down}
          onPointerMove={motion}
          onLostPointerCapture={() => {
            drag.current = null
          }}
          onKeyDown={(e) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return
            e.preventDefault()
            const k = e.key === 'ArrowLeft' || e.key === 'ArrowRight' ? 'x' : e.shiftKey ? 'y' : 'z'
            const positive = k === 'y' ? e.key === 'ArrowUp' : e.key === 'ArrowRight' || e.key === 'ArrowDown'
            modify({ [k]: snap(Number(object[k]) + step * (positive ? 1 : -1)) })
          }}
        />
        {error && <small role="alert">{error}</small>}
        <div className="gs-bar">
          <label className="gl-snap">
            Snap
            <select value={step} onChange={(e) => setStep(+e.target.value)}>
              {[0.01, 0.1, 0.25, 0.5, 1, 5].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <button type="button" className="ml-btn" onClick={() => arrange(true)}>
            <LayoutGrid /> Arrange objects
          </button>
          <button className="ml-btn" onClick={() => add()} disabled={rows.length >= rowLimit}>
            <Plus size={15} />
            Add object
          </button>
        </div>
        <small id="gl-directions">
          Drag an object across the ground or drag the background to orbit. Arrow keys move along X and Z. Shift +
          up or down changes height. The editor camera is separate from the game.
        </small>
      </div>
      {arranging && (
        <ArrangeObjects
          scene={scene}
          game={game}
          geometry={geometry}
          initial={String(object.id)}
          close={() => arrange(false)}
          apply={(next, first) => {
            change(next)
            choose(first)
            look({ ...fitScene(next), yaw: lens.yaw, elevation: lens.elevation })
            arrange(false)
          }}
        />
      )}
      <div className="gl-props">
        <div className="gl-tools">
          <select aria-label="Selected object" value={String(object.id)} onChange={(e) => choose(e.target.value)}>
            {rows.map((r) => (
              <option key={String(r.id)} value={String(r.id)}>
                {String(r.label || r.id)} · {String(r.id)}
              </option>
            ))}
          </select>
          <Icon
            title="Focus on object"
            onClick={() =>
              look({
                ...fitScene([object]),
                distance: Math.max(
                  0.4,
                  Math.max(Number(object.width), Number(object.height), Number(object.depth)) * 2.5,
                ),
                yaw: lens.yaw,
                elevation: lens.elevation,
              })
            }
          >
            <Focus />
          </Icon>
          <Icon title="Duplicate object" onClick={() => add(true)} disabled={rows.length >= rowLimit}>
            <Copy />
          </Icon>
          <Icon
            title="Remove object"
            disabled={rows.length === 1}
            onClick={() => {
              const kept = rows.filter((r) => object.id !== r.id)
              choose(String(kept[0].id))
              change(kept)
            }}
          >
            <Trash2 />
          </Icon>
        </div>
        <MotionEditor
          game={game}
          system={scene}
          item={object}
          change={(track) => change(withMotion(rows, object, track))}
        />
        <div className="gl-fields" key={String(object.id)}>
          {fields.slice(1).map((f) => (
            <div className={'gs-field gl-' + f.key} key={f.key}>
              <span>{f.label}</span>
              {f.key === 'shape' ? (
                <select
                  aria-label="Shape"
                  value={String(object.shape)}
                  onChange={(e) => {
                    const model = models?.find((m) => m.key === e.target.value)
                    modify({ shape: e.target.value, ...(model ? { color: model.color } : {}) })
                  }}
                >
                  {shapes.map((s) => (
                    <option key={s} value={s}>
                      {titleOf(s)}
                    </option>
                  ))}
                </select>
              ) : (
                <Editor field={f} value={object[f.key]} set={(k, v) => modify({ [k]: v })} />
              )}
            </div>
          ))}
        </div>
        <small>Roles tell the game how to use each object. Positions refer to the center.</small>
      </div>
    </div>
  )
}
