import { useState } from 'react'
import { ChartNoAxesColumn, ArrowRight } from 'lucide-react'
import type { GameSystem, Row } from '../engine/cartridge/systems'
import { Modal } from '../ui'
import { groups, projectValues, type NumberField, type EditMethod } from './balanceValues'
import './balance.css'

type Data = Extract<GameSystem, { kind: 'table' | 'path' }>
type Props = { lab?: boolean; system: Data; change: (rows: Row[]) => void }

export function Balance({ lab, system, change }: Props) {
  const [open, show] = useState(false)
  const columns = system.fields.filter((f): f is NumberField => f.type === 'number')
  if (!columns.length || system.value.length < 2) return null
  return (
    <>
      <button
        type="button"
        className="ml-btn"
        aria-label={lab ? 'Balance ' + system.title : undefined}
        onClick={() => show(true)}
      >
        <ChartNoAxesColumn /> Balance values
      </button>
      {open && (
        <Modal wide title="Balance values" close={() => show(false)}>
          <Chart
            lab={lab}
            system={system}
            columns={columns}
            change={(value) => {
              change(value)
              show(false)
            }}
          />
        </Modal>
      )}
    </>
  )
}

function Chart({ lab, system, columns, change }: Props & { columns: NumberField[] }) {
  const { value: rows, fields } = system
  const [column, choose] = useState(columns[0].key)
  const [filter, filterBy] = useState(0)
  const [query, search] = useState('')
  const [skipped, skip] = useState<number[]>([])
  const [method, adjust] = useState<EditMethod>('percent')
  const [start, setStart] = useState('0')
  const [end, setEnd] = useState('')
  const f = columns.find((c) => c.key === column)!
  const sets = groups(fields, rows)
  const name = fields.find((c) => c.type === 'text')
  const paint = fields.find((c) => c.type === 'color')
  const names = rows.map(
    (row, i) =>
      (name && String(row[name.key]).trim()) || (system.kind === 'path' ? 'Waypoint ' : 'Row ') + (i + 1),
  )
  const visible = sets[filter].ids.filter((i) =>
    (names[i] + ' ' + Object.values(rows[i]).join(' ')).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const selected = visible.filter((i) => !skipped.includes(i))
  const values = rows.map((row) => Number(row[f.key]))
  const valueOf = (s: string) => (s.trim() ? Number(s) : NaN)
  let preview: ReturnType<typeof projectValues> | undefined
  let error = ''
  try {
    preview = projectValues(rows, f, selected, { method, first: valueOf(start), last: valueOf(end) })
  } catch (e) {
    error = (e as Error).message
  }
  const next = preview?.next.map((row) => Number(row[f.key])) || values
  const low = Math.min(0, ...values, ...next)
  const high = Math.max(0, ...values, ...next)
  const at = (n: number) => (100 * (n - low)) / (high - low || 1)
  const bar = (n: number) => ({ left: Math.min(at(0), at(n)) + '%', width: Math.abs(at(n) - at(0)) + '%' })
  const mean = (list: number[]) => Number((selected.reduce((v, i) => list[i] + v, 0) / selected.length).toFixed(6))
  function reset(m: EditMethod, list = values) {
    adjust(m)
    setStart(m === 'add' || m === 'percent' ? '0' : String(list[selected[0] ?? 0]))
    setEnd(String(list[selected.at(-1) ?? list.length - 1]))
  }
  return (
    <div className="gb-root">
      <p>
        {system.title} · Select entries to adjust together. Review the result in your draft before updating the
        game.
      </p>
      <div className="gb-params">
        <label>
          Column
          <select
            value={column}
            onChange={(e) => {
              const key = e.target.value
              choose(key)
              reset(
                method,
                rows.map((r) => Number(r[key])),
              )
            }}
          >
            {columns.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
        {sets.length > 1 && (
          <label>
            Group
            <select
              value={filter}
              onChange={(e) => {
                filterBy(Number(e.target.value))
                skip([])
              }}
            >
              {sets.map((s, i) => (
                <option key={i} value={i}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Find rows
          <input
            type="search"
            placeholder="Name or value"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
      </div>
      <div className="gb-params">
        <label>
          Adjustment
          <select value={method} onChange={(e) => reset(e.target.value as EditMethod)}>
            <option value="percent">Change by %</option>
            <option value="add">Add</option>
            <option value="set">Set to</option>
            <option value="ramp">Progression</option>
          </select>
        </label>
        <label>
          {method === 'ramp' ? 'First value' : method === 'percent' ? 'Percent change' : 'Amount'}
          <input type="number" step="any" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        {method === 'ramp' && (
          <label>
            Last value
            <input type="number" step="any" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
        )}
      </div>
      <small>
        {f.label} · Range {f.min} to {f.max} · Step {f.step}
        {method === 'ramp' && ' · Evenly spaced in the selected order.'}
      </small>
      <div className="gb-header">
        <strong>
          {selected.length} of {rows.length} selected
        </strong>
        <button
          className="ml-link"
          disabled={!visible.length}
          onClick={() =>
            skip(
              selected.length === visible.length
                ? [...skipped, ...visible]
                : skipped.filter((i) => !visible.includes(i)),
            )
          }
        >
          {selected.length && selected.length === visible.length ? 'Clear selection' : 'Select visible'}
        </button>
        <span>
          <i /> Current
        </span>
        <span>
          <i /> Proposed
        </span>
      </div>
      <div className="gb-rows" role="group" aria-label={'Preview ' + f.label}>
        {!visible.length && <p>No matching rows. Try changing the group or search.</p>}
        {visible.map((i) => (
          <label className="gb-row" key={i}>
            <input
              type="checkbox"
              checked={selected.includes(i)}
              aria-label={'Include ' + names[i] + ' row ' + (i + 1)}
              onChange={(e) => skip(e.target.checked ? skipped.filter((j) => j !== i) : [...skipped, i])}
            />
            <span>
              {paint && <i style={{ background: String(rows[i][paint.key]) }} />}
              {names[i]}
            </span>
            <span className="gb-chart" aria-hidden="true">
              <b style={{ left: at(0) + '%' }} />
              <i style={bar(values[i])} />
              <i style={bar(next[i])} />
            </span>
            <span className="gb-values">
              {values[i]} <ArrowRight size={13} />
              <b>{next[i]}</b>
            </span>
          </label>
        ))}
      </div>
      <div className="gb-summary" role="status">
        {error ? (
          <span>{error}</span>
        ) : (
          preview && (
            <>
              <b>
                Average {mean(values)} → {mean(next)}
              </b>
              <span>
                {preview.changed} changed{preview.rounded ? ' · ' + preview.rounded + ' rounded to step' : ''}
                {preview.limited ? ' · ' + preview.limited + ' limited to range' : ''}
              </span>
            </>
          )
        )}
      </div>
      <div className="gb-bottom">
        <small>
          {lab
            ? 'Play both versions to try this change before keeping it.'
            : 'You can undo the whole adjustment in one step.'}
        </small>
        <button
          className="ml-btn primary"
          type="button"
          disabled={!preview?.changed}
          onClick={() => preview && change(preview.next)}
        >
          {lab ? 'Update right game' : 'Update draft'}
        </button>
      </div>
    </div>
  )
}
