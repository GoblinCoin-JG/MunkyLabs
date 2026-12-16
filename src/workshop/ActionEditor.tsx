import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronsRight } from 'lucide-react'
import type { Layout } from '../engine/cartridge/motion'
import type { Row, Field } from '../engine/cartridge/systems'
import { counts, openLabel, actionDetails, roleSummary, type ActionKind, type ActionTable } from './interactions'
import { Editor } from './RecordEditor'
import './interactions.css'

export function ActionEditor({
  layout,
  rules,
  change,
  jump,
  open,
}: {
  layout: Layout
  rules: ActionTable
  change: (rows: Row[]) => void
  jump?: { id: string }
  open?: (object: string) => void
}) {
  const rows = rules.value
  const [chosen, select] = useState(() => rows.find((r) => counts(r.action))?.id || rows[0].id)
  const at = Math.max(
    0,
    rows.findIndex((r) => r.id === chosen),
  )
  const row = rows[at]
  const items = layout.value.filter((o) => o.role === row.id)
  const free = openLabel(layout)
  const group = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!jump?.id.startsWith('row/')) return
    const n = Number(jump.id.slice(4))
    if (rows[n]) {
      select(rows[n].id)
      group.current?.querySelectorAll('button')[n]?.focus()
    }
  }, [jump])
  const summary = roleSummary(layout, rows)
  function property(s: string) {
    const field = rules.fields.find((f) => f.key === s)
    if (!field) return null
    let f: Field = field
    if (s === 'needs' && field.type === 'choice') {
      f = { ...field, options: field.options.filter((o) => o !== row.id || o === row.needs) }
    }
    return (
      <label key={s}>
        <span>{f.label}</span>
        <Editor
          field={f}
          value={row[s]}
          set={(_, v) => {
            const updated = { ...row, [s]: v }
            if (s === 'action' && v === 'Scenery') updated.needs = free
            change(rows.map((r, i) => (at === i ? updated : r)))
          }}
        />
      </label>
    )
  }
  return (
    <div className="ia-view">
      <div className="ia-caption">
        <b>Roles</b>
        <span>
          <Check size={15} />
          {summary.count} {summary.count === 1 ? 'goal' : 'goals'} · {summary.points}{' '}
          {summary.points === 1 ? 'point' : 'points'}
        </span>
      </div>
      <div className="ia-roles" role="group" aria-label="Object roles" ref={group}>
        {rows.map((r, i) => {
          const objects = layout.value.filter((o) => o.role === r.id)
          return (
            <button
              type="button"
              key={String(r.id)}
              aria-label={'Actions for ' + r.id}
              aria-pressed={at === i}
              onClick={() => select(r.id)}
            >
              <i style={{ background: String(objects[0]?.color || '#dadbd2') }} />
              <span>
                <b>{String(r.id)}</b>
                <small>
                  {String(r.action)} · {objects.length} {objects.length === 1 ? 'object' : 'objects'}
                </small>
                {r.needs !== free && r.action !== 'Scenery' && (
                  <small>
                    <ChevronsRight size={12} /> After {String(r.needs)}
                  </small>
                )}
              </span>
            </button>
          )
        })}
      </div>
      <div className="ia-form">
        <b>{String(row.id)}</b>
        <div className="ia-objects">
          {items.length ? (
            items.map((o) =>
              open ? (
                <button key={String(o.id)} className="ml-link" type="button" onClick={() => open(String(o.id))}>
                  {String(o.label)} <ArrowUpRight size={13} />
                </button>
              ) : (
                <span key={String(o.id)}>{String(o.label)}</span>
              ),
            )
          ) : (
            <small>Assign this role to an object in {layout.title} to use it.</small>
          )}
        </div>
        <div className="ia-fields">
          {property('action')}
          {counts(row.action) && property('points')}
          {row.action !== 'Scenery' && property('needs')}
          {row.action !== 'Scenery' && <div className="ia-wide">{property('message')}</div>}
        </div>
        <small>
          {actionDetails[row.action as ActionKind]}
          {row.needs !== free && row.action !== 'Scenery'
            ? ' Complete all ' + row.needs + ' objects to unlock this role.'
            : ''}
          {row.action !== 'Scenery' ? ' A blank message uses the object name.' : ''}
        </small>
      </div>
    </div>
  )
}
