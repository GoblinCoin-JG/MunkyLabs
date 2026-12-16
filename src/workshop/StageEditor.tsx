import { useMemo, useRef, useState, type PointerEvent as Pointer } from 'react'
import {
  Lock,
  LockOpen,
  SquareDashedMousePointer,
  ArrowUp,
  ArrowDown,
  Plus,
  Copy,
  Trash2,
  Layers,
  Eye,
  EyeOff,
  RotateCw,
  Maximize2,
  Sun,
  Moon,
} from 'lucide-react'
import { rowLimit, type Row, type StageItem, type GameSystem } from '../engine/cartridge/systems'
import type { Build } from './systems'
import { uid } from '../model'
import { Icon } from '../ui'
import { Editor } from './RecordEditor'
import { MotionEditor } from './MotionEditor'
import { withMotion } from './motionPlan'
import { useStageCanvas } from './useStageCanvas'
import {
  offsetGroup,
  arrangeLayers,
  begin,
  transform,
  changeLayer,
  originalRatio,
  wrapAngle,
  type Gesture,
} from './placement'
import './placement.css'

type Props = {
  stage: Extract<GameSystem, { kind: 'stage' }>
  game: Pick<Build, 'assets' | 'systems'>
  initialObject?: string
  change: (next: StageItem[], group?: number) => void
}
type Drag = Gesture & { layers?: StageItem[]; pointer: number; group: number; moved?: boolean }
const at = (e: Pointer<HTMLCanvasElement>) => {
  const b = e.currentTarget.getBoundingClientRect()
  return { x: ((e.clientX - b.left) * 960) / b.width, y: ((e.clientY - b.top) * 540) / b.height }
}

export function StageEditor({ stage, game, initialObject, change }: Props) {
  const { value: rows } = stage
  const [id, select] = useState(initialObject || rows[0].id)
  const item = rows.find((r) => r.id === id) ?? rows[0]
  const index = rows.indexOf(item)
  const [step, snap] = useState(1)
  const [dark, shade] = useState(true)
  const [clean, solo] = useState(false)
  const [layerText, filter] = useState('')
  const [multiple, multi] = useState(false)
  const [ids, group] = useState<string[]>([])
  const [protectedIds, protect] = useState<string[]>([])
  const locked = protectedIds.includes(item.id)
  const selected = useMemo(
    () => rows.filter((r) => r === item || (multiple && ids.includes(r.id))),
    [item, rows, ids, multiple],
  )
  const batch = selected.length > 1
  const frozen = selected.some((r) => protectedIds.includes(r.id))
  const { surface, sprites, problem } = useStageCanvas(game.assets, stage.key, rows, selected, step, clean, dark)
  const image = sprites?.get(item.shape)
  const drag = useRef<Drag | null>(null)
  const max = rows.length >= rowLimit
  const visible = rows
    .filter((row) =>
      (row.label + ' ' + row.id + ' ' + row.role)
        .toLocaleLowerCase()
        .includes(layerText.trim().toLocaleLowerCase()),
    )
    .reverse()
  function place(items: StageItem[], group?: number) {
    if (frozen) return
    const changed = new Map(items.map((r) => [r.id, r]))
    change(
      rows.map((r) => changed.get(r.id) ?? r),
      group,
    )
  }
  function toggle(row: StageItem) {
    const list = selected.includes(row) ? selected.filter((i) => i !== row) : [...selected, row]
    if (!list.length) return
    group(list.map((i) => i.id))
    choose(list.includes(item) ? item.id : list[0].id)
  }
  function modify(patch: Row, group?: number, selected = item.id) {
    change(
      rows.map((row) => (row.id === selected ? { ...row, ...patch } : row)),
      group,
    )
  }
  function choose(key: string) {
    select(key)
    solo(false)
  }
  function add(duplicate: boolean) {
    if (max) return
    if (duplicate && batch) {
      if (rows.length + selected.length > rowLimit) return
      const copies = offsetGroup(selected, 40, 40).map((r) => ({
        ...r,
        id: 'item-' + uid().slice(0, 14),
        label: (r.label || r.id).slice(0, 174) + ' copy',
      }))
      change([...rows, ...copies])
      choose(copies[0].id)
      group(copies.map((i) => i.id))
      filter('')
      return
    }
    multi(false)
    group([])
    let nextId = 'item-' + uid().slice(0, 10)
    while (rows.some((r) => r.id === nextId)) nextId = 'item-' + uid().slice(0, 10)
    const next: StageItem = duplicate
      ? {
          ...item,
          id: nextId,
          label: (item.label || item.id).slice(0, 174) + ' copy',
          x: item.x + (item.x <= 920 ? 40 : -40),
          y: item.y + (item.y <= 500 ? 40 : -40),
        }
      : {
          id: nextId,
          label: 'Object ' + (rows.length + 1),
          role: stage.roles[0],
          shape: 'rect',
          clip: '',
          x: 480,
          y: 270,
          width: 100,
          height: 80,
          rotation: 0,
          opacity: 100,
          color: '#ffb868',
        }
    change([...rows, next])
    choose(nextId)
    filter('')
  }
  function remove() {
    if (rows.length <= selected.length || frozen) return
    if (batch) {
      const remaining = rows.filter((row) => !selected.includes(row))
      choose(remaining[0].id)
      group([])
      multi(false)
      change(remaining)
      return
    }
    choose(rows[index + 1]?.id || rows[index - 1].id)
    change(rows.filter((row) => row !== item))
  }
  function down(e: Pointer<HTMLCanvasElement>) {
    if (e.button !== 0 || !e.isPrimary || drag.current) return
    e.currentTarget.focus({ preventScroll: true })
    const available = rows.filter((r) => !protectedIds.includes(r.id))
    const gesture = begin(
      available,
      item,
      at(e),
      clean || batch || locked ? 0 : (10 * 960) / e.currentTarget.clientWidth,
    )
    if (!gesture) return
    if (e.ctrlKey || e.metaKey || (multiple && !selected.includes(gesture.item))) {
      multi(true)
      toggle(gesture.item)
      return
    }
    if (multiple && frozen) return
    choose(gesture.item.id)
    if (batch) group(selected.map((i) => i.id))
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { ...gesture, pointer: e.pointerId, group: e.timeStamp, layers: batch ? selected : undefined }
  }
  function move(e: Pointer<HTMLCanvasElement>) {
    const current = drag.current
    if (!current || current.pointer !== e.pointerId) return
    const p = at(e)
    if (!current.moved && Math.hypot(p.x - current.start.x, p.y - current.start.y) < 2) return
    current.moved = true
    const value = transform(current, p, step, e.shiftKey)
    if (current.layers)
      place(offsetGroup(current.layers, value.x - current.item.x, value.y - current.item.y), current.group)
    else modify(value, current.group, value.id)
  }
  return (
    <div className="pe-layout">
      <div className="pe-view">
        <div className="gs-actions pe-tools">
          <button className="ml-btn" disabled={max} onClick={() => add(false)}>
            <Plus />
            Add object
          </button>
          <Icon
            title="Duplicate object"
            disabled={rows.length + selected.length > rowLimit}
            onClick={() => add(true)}
          >
            <Copy />
          </Icon>
          <Icon title="Remove object" disabled={rows.length <= selected.length || frozen} onClick={remove}>
            <Trash2 />
          </Icon>
          <button
            className="ml-btn"
            aria-pressed={multiple}
            onClick={() => {
              group([])
              multi(!multiple)
            }}
          >
            <SquareDashedMousePointer />
            {multiple ? 'Done selecting' : 'Select several'}
          </button>
          <label>
            Snap
            <select aria-label="Snap distance" value={step} onChange={(e) => snap(Number(e.target.value))}>
              {[1, 8, 12, 20, 30, 60].map((value) => (
                <option key={value} value={value}>
                  {value === 1 ? 'Off' : value + ' px'}
                </option>
              ))}
            </select>
          </label>
          <Icon title={dark ? 'Use light backdrop' : 'Use dark backdrop'} onClick={() => shade(!dark)}>
            {dark ? <Sun /> : <Moon />}
          </Icon>
          <Icon title={clean ? 'Show handles' : 'Hide handles'} aria-pressed={clean} onClick={() => solo(!clean)}>
            {clean ? <EyeOff /> : <Eye />}
          </Icon>
        </div>
        <canvas
          ref={surface}
          width="960"
          height="540"
          tabIndex={0}
          aria-label="2D layout canvas"
          aria-describedby="pe-guide"
          onPointerDown={down}
          onPointerMove={move}
          onLostPointerCapture={() => (drag.current = null)}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onKeyDown={(e) => {
            const delta: Record<string, number[]> = {
              ArrowLeft: [-1, 0],
              ArrowRight: [1, 0],
              ArrowUp: [0, -1],
              ArrowDown: [0, 1],
            }
            const d = delta[e.key]
            if (d) {
              const unit = e.shiftKey ? 10 : step
              place(offsetGroup(selected, d[0] * unit, d[1] * unit))
            } else if (e.key === 'Delete') remove()
            else if (e.key === 'd' && (e.metaKey || e.ctrlKey)) add(true)
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
        />
        {problem && <p role="alert">{problem}</p>}
        <div className="pe-hint">
          <small id="pe-guide">
            {multiple
              ? 'Select layers in the list. Drag a selected object to move the group. Choose Done selecting for individual changes.'
              : 'Drag to place or use arrow keys. Drag the square to resize and the circle to rotate. Shift locks the axis, proportions or 15° turns.'}
          </small>
          <small>960 × 540</small>
        </div>
        <div className="pe-layers">
          <div>
            <b>
              <Layers /> Layers · {rows.length}
            </b>
            {rows.length > 5 && (
              <input
                type="search"
                aria-label="Find a layer"
                placeholder="Find a layer or role"
                value={layerText}
                onChange={(e) => filter(e.target.value)}
              />
            )}
            <Icon
              title="Move layer forward"
              disabled={batch || locked || index === rows.length - 1}
              onClick={() => change(changeLayer(rows, item, index + 1))}
            >
              <ArrowUp />
            </Icon>
            <Icon
              title="Move layer back"
              disabled={batch || locked || index === 0}
              onClick={() => change(changeLayer(rows, item, index - 1))}
            >
              <ArrowDown />
            </Icon>
          </div>
          <div className="pe-stack">
            {visible.map((r) => {
              const art = game.assets?.find((a) => a.key === r.shape)
              return (
                <div key={r.id} className="pe-layer">
                  <button
                    title={r.id}
                    aria-label={'Select layer · ' + (r.label || r.id)}
                    aria-pressed={selected.includes(r)}
                    onClick={(e) => {
                      if (multiple || e.ctrlKey || e.metaKey) {
                        multi(true)
                        toggle(r)
                      } else choose(r.id)
                    }}
                  >
                    {art ? (
                      <img src={art.image} alt="" />
                    ) : (
                      <i className={'pe-' + r.shape} style={{ background: r.color }} />
                    )}
                    <span>{r.label || r.id}</span>
                    <small>{r.role}</small>
                  </button>
                  <Icon
                    title={(protectedIds.includes(r.id) ? 'Unlock layer · ' : 'Lock layer · ') + (r.label || r.id)}
                    onClick={() =>
                      protect(
                        protectedIds.includes(r.id)
                          ? protectedIds.filter((id) => id !== r.id)
                          : [...protectedIds, r.id],
                      )
                    }
                  >
                    {protectedIds.includes(r.id) ? <Lock /> : <LockOpen />}
                  </Icon>
                </div>
              )
            })}
            {!visible.length && <small>No matching layers.</small>}
          </div>
        </div>
      </div>
      {batch ? (
        <div className="pe-group">
          <b>{selected.length} objects selected</b>
          {frozen ? (
            <small>Unlock the selected layers to move or align them.</small>
          ) : (
            <small>Align centers within the selection. Spacing keeps the two outer centers in place.</small>
          )}
          <button
            className="ml-btn"
            disabled={frozen}
            onClick={() => place(arrangeLayers(selected, 'y', 'center'))}
          >
            Align in a row
          </button>
          <button
            className="ml-btn"
            disabled={frozen}
            onClick={() => place(arrangeLayers(selected, 'x', 'center'))}
          >
            Align in a column
          </button>
          <button
            className="ml-btn"
            disabled={frozen || selected.length < 3}
            onClick={() => place(arrangeLayers(selected, 'x', 'spread'))}
          >
            Space horizontally
          </button>
          <button
            className="ml-btn"
            disabled={frozen || selected.length < 3}
            onClick={() => place(arrangeLayers(selected, 'y', 'spread'))}
          >
            Space vertically
          </button>
          <button
            className="ml-link"
            onClick={() => {
              multi(false)
              group([])
            }}
          >
            Select only {item.label || item.id}
          </button>
        </div>
      ) : (
        <fieldset className="pe-inspector" key={item.id} disabled={locked}>
          <div className="pe-current">
            <b>{item.label || item.id}</b>
            <small>
              {item.id} · Layer {index + 1} of {rows.length}
            </small>
          </div>
          <MotionEditor
            game={game}
            system={stage}
            item={item}
            change={(track) => change(withMotion(rows, item, track))}
          />
          {locked && (
            <small>This layer is locked in this editor session. Unlock it in Layers to make changes.</small>
          )}
          {stage.fields.slice(1).map((f) =>
            (f.key === 'color' && item.shape.startsWith('art')) || (f.key === 'clip' && !image?.sheet) ? null : (
              <div className={'gs-field pe-' + f.key} key={f.key}>
                <span>{f.label}</span>
                {f.key === 'shape' ? (
                  <select
                    aria-label="Appearance"
                    value={item.shape}
                    onChange={(e) => modify({ shape: e.target.value, clip: '' })}
                  >
                    <option value="rect">Rectangle</option>
                    <option value="oval">Oval</option>
                    <option value="diamond">Diamond</option>
                    {game.assets?.map((a) => (
                      <option key={a.key} value={a.key}>
                        {a.title} · {a.key}
                      </option>
                    ))}
                  </select>
                ) : f.key === 'clip' ? (
                  <select
                    aria-label="Layer animation"
                    value={item.clip}
                    onChange={(e) => modify({ clip: e.target.value })}
                  >
                    <option value="">Default · {image?.sheet?.clips[0].name}</option>
                    {image?.sheet?.clips.map((c) => (
                      <option key={c.name} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <Editor field={f} value={item[f.key]} set={(key, value) => modify({ [key]: value })} />
                )}
              </div>
            ),
          )}
          <div className="pe-quick">
            <button className="ml-btn" onClick={() => modify({ rotation: wrapAngle(item.rotation + 90) })}>
              <RotateCw /> Turn 90°
            </button>
            {image && (
              <button className="ml-btn" onClick={() => modify(originalRatio(image, item))}>
                <Maximize2 /> Fit image ratio
              </button>
            )}
          </div>
          {image?.sheet && <small>Hide handles to preview the animation.</small>}
          <small>Objects draw from the bottom layer up. The backdrop and grid stay in this editor.</small>
        </fieldset>
      )}
    </div>
  )
}
