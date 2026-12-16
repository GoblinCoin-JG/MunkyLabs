import { useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react'
import { acceptsField, rowLimit, type Field, type Row } from '../engine/cartridge/systems'
import { nearest } from './balanceValues'
import { Icon } from '../ui'

type SetValue = (key: string, value: Row[string]) => void
type NumberField = Extract<Field, { type: 'number' }>

function Numeric({
  field: f,
  name,
  value,
  set,
}: {
  field: NumberField
  name: string
  value: number
  set: SetValue
}) {
  const [text, write] = useState(String(value))
  useLayoutEffect(() => write(String(value)), [value])
  const invalid = !text.trim() || !acceptsField(f, Number(text))
  return (
    <span className="gs-number">
      <input
        aria-label={name}
        type="number"
        min={f.min}
        max={f.max}
        step={f.step}
        value={text}
        title={f.min + ' – ' + f.max + ' · step ' + f.step}
        aria-invalid={invalid}
        onChange={(e) => {
          const n = e.target.valueAsNumber
          write(e.target.value)
          if (acceptsField(f, n)) set(f.key, n)
        }}
        onBlur={() => write(String(value))}
      />
      {invalid && (
        <small role="alert">
          {f.min} – {f.max} · step {f.step}
        </small>
      )}
    </span>
  )
}

export function Editor({
  field: f,
  index,
  value,
  set,
}: {
  field: Field
  index?: number
  value: Row[string]
  set: SetValue
}) {
  const name = f.label + (index === undefined ? '' : ' row ' + (index + 1))
  if (f.type === 'number') return <Numeric field={f} name={name} value={Number(value)} set={set} />
  if (f.type === 'choice')
    return (
      <select aria-label={name} value={String(value)} onChange={(e) => set(f.key, e.target.value)}>
        {f.options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    )
  if (f.type === 'toggle')
    return (
      <button
        type="button"
        role="switch"
        aria-label={name}
        aria-checked={Boolean(value)}
        className="gs-switch"
        onClick={() => set(f.key, !value)}
      >
        <span />
        {value ? 'On' : 'Off'}
      </button>
    )
  if (f.type === 'color')
    return (
      <span className="gs-color">
        <input type="color" aria-label={name} value={String(value)} onChange={(e) => set(f.key, e.target.value)} />
        {String(value)}
      </span>
    )
  if (String(value).includes('\n'))
    return (
      <textarea
        aria-label={name}
        value={String(value)}
        maxLength={180}
        onChange={(e) => set(f.key, e.target.value)}
        rows={3}
      />
    )
  return (
    <input
      aria-label={name}
      maxLength={180}
      type="text"
      value={String(value)}
      onChange={(e) => set(f.key, e.target.value)}
    />
  )
}
export function Fields({
  fields,
  row,
  change,
  jump,
}: {
  fields: Field[]
  row: Row
  change: (row: Row) => void
  jump?: { id: string }
}) {
  const group = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!jump?.id.startsWith('field/')) return
    const i = fields.findIndex((f) => 'field/' + f.key === jump.id)
    if (i < 0) return
    const input = group.current?.children.item(i)?.querySelector<HTMLElement>('button,input,select')
    input?.scrollIntoView({ block: 'center' })
    input?.focus({ preventScroll: true })
  }, [jump])
  return (
    <div ref={group} className="gs-fields">
      {fields.map((f) => (
        <div className="gs-field" key={f.key}>
          <span>{f.label}</span>
          <Editor field={f} value={row[f.key]} set={(k, v) => change({ ...row, [k]: v })} />
          {f.type === 'number' && (
            <small>
              From {f.min} to {f.max} in steps of {f.step}
            </small>
          )}
        </div>
      ))}
    </div>
  )
}
type RecordsProps = {
  jump?: { id: string }
  saved?: Row[]
  fields: Field[]
  rows: Row[]
  change: (rows: Row[], group?: number) => void
  path: boolean
}
function Path({
  fields,
  rows,
  change,
  index,
  select,
}: RecordsProps & { index: number; select: (i: number) => void }) {
  const x = fields.find((f) => f.key === 'x')! as NumberField
  const y = fields.find((f) => f.key === 'y')! as NumberField
  const ratio = (v: Row[string], f: NumberField) => (Number(v) - f.min) / (f.max - f.min)
  const move = (i: number, a: number, b: number, group?: number) => {
    change(
      rows.map((r, j) => (j === i ? { ...r, x: nearest(x, a), y: nearest(y, b) } : r)),
      group,
    )
  }
  const [drag, begin] = useState<{ id: number; group: number }>()
  function point(e: ReactPointerEvent<HTMLButtonElement>) {
    if (!drag || !e.currentTarget.hasPointerCapture(e.pointerId)) return
    const bounds = e.currentTarget.parentElement!.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return
    move(
      drag.id,
      x.min + ((x.max - x.min) * (e.clientX - bounds.left)) / bounds.width,
      y.min + ((y.max - y.min) * (e.clientY - bounds.top)) / bounds.height,
      drag.group,
    )
  }
  const r = rows[index]
  return (
    <div className="gs-route">
      <div>
        <div className="gs-plot">
          <svg aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline
              fill="none"
              vectorEffect="non-scaling-stroke"
              strokeWidth="3"
              stroke="currentColor"
              strokeLinejoin="round"
              points={rows.map((row) => 100 * ratio(row.x, x) + ',' + 100 * ratio(row.y, y)).join(' ')}
            />
          </svg>
          {rows.map((v, i) => (
            <button
              key={i}
              type="button"
              aria-label={'Waypoint ' + (i + 1)}
              aria-pressed={i === index}
              style={{ left: 100 * ratio(v.x, x) + '%', top: 100 * ratio(v.y, y) + '%' }}
              onPointerDown={(e) => {
                select(i)
                e.currentTarget.setPointerCapture(e.pointerId)
                begin({ id: i, group: e.timeStamp })
              }}
              onPointerMove={point}
              onLostPointerCapture={() => begin(undefined)}
              onFocus={() => select(i)}
              onKeyDown={(e) => {
                const k = e.key
                if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(k)) return
                e.preventDefault()
                move(
                  i,
                  Number(v.x) + x.step * (k === 'ArrowLeft' ? -1 : k === 'ArrowRight' ? 1 : 0),
                  Number(v.y) + y.step * (k === 'ArrowUp' ? -1 : k === 'ArrowDown' ? 1 : 0),
                )
              }}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </div>
      <aside>
        <strong>Waypoint {index + 1}</strong>
        <Fields fields={fields} row={r} change={(row) => change(rows.map((v, i) => (i === index ? row : v)))} />
      </aside>
    </div>
  )
}
export function Records(props: RecordsProps) {
  const { fields, rows, change, path } = props
  const [selected, select] = useState(0)
  const index = Math.min(selected, rows.length - 1)
  const table = useRef<HTMLTableSectionElement>(null)
  useLayoutEffect(() => {
    const id = props.jump?.id
    if (!id?.startsWith('row/')) return
    const at = Number(id.slice(4))
    const source = props.saved?.[at]
    if (!source) return
    const matches = (row?: Row) => JSON.stringify(row) === JSON.stringify(source)
    const index = matches(rows[at]) ? at : rows.findIndex(matches)
    if (index < 0) return
    select(index)
    const row = table.current?.rows.item(index)
    row?.scrollIntoView({ block: 'center' })
    row?.querySelector<HTMLElement>('input,select,button[role="switch"]')?.focus({ preventScroll: true })
  }, [props.jump])
  const unit = path ? 'waypoint' : 'row'
  function append(i?: number) {
    const target = i === undefined ? rows.length : i + 1
    const item = { ...rows[i ?? rows.length - 1] }
    if (i === undefined) {
      const type = fields.find((f) => f.type === 'text')
      if (type) item[type.key] = path ? 'Point ' + (target + 1) : 'New entry'
      if (path) {
        for (const f of fields)
          if (f.type === 'number' && (f.key === 'x' || f.key === 'y')) {
            const delta = Math.max(1, Math.round(((f.max - f.min) * 0.1) / f.step)) * f.step
            const n = Number(item[f.key])
            const moved = n + (n + delta > f.max ? -delta : delta)
            const result = Number(moved.toFixed(6))
            item[f.key] = acceptsField(f, result) ? result : f.min
          }
      }
    }
    change([...rows.slice(0, target), item, ...rows.slice(target)])
    select(target)
  }
  function move(index: number, dir: number) {
    const next = [...rows]
    next.splice(index + dir, 0, ...next.splice(index, 1))
    change(next)
    select(index + dir)
  }
  function actions(i: number) {
    const label = unit + ' ' + (i + 1)
    return (
      <div className="gs-icons">
        <Icon title={'Move ' + label + ' up'} disabled={i === 0} onClick={() => move(i, -1)}>
          <ArrowUp />
        </Icon>
        <Icon title={'Move ' + label + ' down'} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
          <ArrowDown />
        </Icon>
        <Icon title={'Duplicate ' + label} disabled={rows.length >= rowLimit} onClick={() => append(i)}>
          <Copy />
        </Icon>
        <Icon
          title={'Remove ' + label}
          disabled={rows.length <= (path ? 2 : 1)}
          onClick={() => {
            change(rows.filter((_, j) => j !== i))
            select(Math.max(0, i - 1))
          }}
        >
          <Trash2 />
        </Icon>
      </div>
    )
  }
  return (
    <>
      {path ? (
        <>
          <p>Drag the points or use arrow keys. The numbers set their order along the route.</p>
          <Path {...props} index={index} select={select} />
          <div className="gs-actions">
            <select aria-label="Selected waypoint" value={index} onChange={(e) => select(Number(e.target.value))}>
              {rows.map((_, i) => (
                <option key={i} value={i}>
                  Waypoint {i + 1}
                </option>
              ))}
            </select>
            {actions(index)}
          </div>
        </>
      ) : (
        <div className="gs-scroll" tabIndex={0} role="region" aria-label="Editable table">
          <table>
            <thead>
              <tr>
                <th>#</th>
                {fields.map((f) => (
                  <th key={f.key}>
                    {f.label}
                    {f.type === 'number' && (
                      <small>
                        {f.min} – {f.max}
                      </small>
                    )}
                  </th>
                ))}
                <th>Actions</th>
              </tr>
            </thead>
            <tbody ref={table}>
              {rows.map((row, i) => (
                <tr key={i}>
                  <th scope="row">{i + 1}</th>
                  {fields.map((f) => (
                    <td key={f.key}>
                      <span className="gs-narrow-label" aria-hidden="true">
                        {f.label}
                        {f.type === 'number' && (
                          <small>
                            {f.min} – {f.max}
                          </small>
                        )}
                      </span>
                      <Editor
                        field={f}
                        index={i}
                        value={row[f.key]}
                        set={(k, v) => change(rows.map((r, j) => (i === j ? { ...r, [k]: v } : r)))}
                      />
                    </td>
                  ))}
                  <td>{actions(i)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <button type="button" className="ml-btn gs-add" disabled={rows.length >= rowLimit} onClick={() => append()}>
        <Plus /> Add {unit}
      </button>
    </>
  )
}
