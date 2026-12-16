import { useEffect, useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Clock3,
  Copy,
  Flag,
  MousePointer2,
  Plus,
  RotateCcw,
  Trash2,
  Workflow,
} from 'lucide-react'
import {
  behaviorFields,
  stateLimit,
  advanceBehavior,
  initialBehavior,
  reachable,
  transitions,
  type Behavior,
  type BehaviorState,
} from '../engine/cartridge/behavior'
import { createState, neighbors, removeState } from './behavior'
import { Editor, Fields } from './RecordEditor'
import { Icon } from '../ui'
import './behavior.css'

type Props = {
  system: Behavior
  change: (rows: BehaviorState[]) => void
  initialObject?: string
  jump?: { id: string }
}
const dot = (r: BehaviorState) => <i className="bh-dot" style={{ background: r.color }} />
const byId = (s: Behavior, id: string) => s.value.find((r) => r.id === id) || s.value[0]
const name = (s: Behavior, r: BehaviorState) =>
  s.value.some((x) => x.id !== r.id && x.label === r.label) ? r.label + ' · ' + r.id : r.label

function Graph({
  system,
  selected,
  select,
  running,
}: {
  system: Behavior
  selected: BehaviorState
  select: (id: string) => void
  running?: boolean
}) {
  const { incoming, outgoing } = neighbors(system.value, selected.id)
  const [all, show] = useState(false)
  const edges = all ? incoming : incoming.slice(0, 3)
  function column(list: typeof incoming, left: boolean) {
    return (
      <div className={'bh-links ' + (left ? 'bh-before' : 'bh-after')}>
        {list.map((link, i) => {
          const id = left ? link.from : link.to
          const row = byId(system, id)
          const self = selected.id === id
          return (
            <button type="button" key={i} disabled={self} onClick={() => select(id)}>
              <small>
                {link.event ? <MousePointer2 /> : <Clock3 />}
                {link.event || link.delay + ' s'}
                <ChevronRight />
              </small>
              <strong>
                {dot(row)}
                {self ? 'Repeat ' + row.label : name(system, row)}
              </strong>
            </button>
          )
        })}
        {!list.length && <small>{left ? 'No incoming links' : 'No transitions'}</small>}
      </div>
    )
  }
  function wire(count: number, left: boolean) {
    return (
      <svg className="bh-wire" aria-hidden="true" viewBox="0 0 100 100" preserveAspectRatio="none">
        {Array.from({ length: count }, (_, i) => {
          const offset = ((i + 0.5) * 100) / count
          const a = left ? offset : 50,
            b = left ? 50 : offset
          return <path key={i} d={`M0 ${a} C50 ${a} 50 ${b} 100 ${b}`} vectorEffect="non-scaling-stroke" />
        })}
      </svg>
    )
  }
  return (
    <section className="bh-chart" aria-label="State transitions">
      <div className="bh-graph">
        {column(edges, true)}
        {wire(edges.length, true)}
        <div className="bh-current" style={{ borderTopColor: selected.color }}>
          <small>{running ? 'Active' : system.value[0].id === selected.id ? 'Start' : 'Selected'}</small>
          <strong>{name(system, selected)}</strong>
        </div>
        {wire(outgoing.length, false)}
        {column(outgoing, false)}
      </div>
      {incoming.length > 3 && (
        <button className="ml-link" onClick={() => show(!all)}>
          {all ? 'Show fewer links' : 'See all ' + incoming.length + ' incoming links'}
        </button>
      )}
    </section>
  )
}

function Simulator({ system, close }: { system: Behavior; close: (id: string) => void }) {
  const start = () => ({ state: initialBehavior(system), log: [system.value[0].label] })
  const [{ state, log }, set] = useState(start)
  const links = transitions(state.row)
  function run(event: string, seconds = 0) {
    const next = advanceBehavior(system, state, seconds, event)
    const message = (event || state.row.seconds + ' s') + ' → ' + next.row.label
    set({ state: next, log: [...log.slice(-7), message] })
  }
  return (
    <>
      <div className="bh-bar">
        <div>
          <b>Try the behavior</b>
          <small>Send events or advance to the next timer. The game decides when events happen during play.</small>
        </div>
        <div className="gs-actions">
          <button type="button" className="ml-btn" onClick={() => set(start())}>
            <RotateCcw />
            Restart
          </button>
          <button type="button" className="ml-btn" onClick={() => close(state.id)}>
            Edit active state
          </button>
        </div>
      </div>
      <Graph system={system} selected={state.row} select={close} running />
      <div className="bh-events">
        {links.map((t) => (
          <button key={t.event} className="ml-btn" type="button" onClick={() => run(t.event, t.delay)}>
            {t.event ? (
              <>
                <MousePointer2 />
                Send {t.event}
              </>
            ) : (
              <>
                <Clock3 />
                Advance {t.delay} s
              </>
            )}
          </button>
        ))}
        {!links.length && <small>This state has no exit. Restart or add a transition.</small>}
      </div>
      <div role="status" className="bh-log">
        {log.map((item, i) => (
          <span key={i}>{item}</span>
        ))}
      </div>
    </>
  )
}
function StateName({ row, rename }: { row: BehaviorState; rename: (label: string) => void }) {
  const [label, edit] = useState(row.label)
  useEffect(() => edit(row.label), [row.label])
  function save() {
    const text = label.trim()
    if (text && text !== row.label) rename(text)
    else edit(row.label)
  }
  return (
    <label>
      State name
      <input
        value={label}
        maxLength={60}
        onChange={(e) => edit(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') edit(row.label)
        }}
      />
    </label>
  )
}

export function BehaviorEditor({ system, change, jump, initialObject }: Props) {
  const rows = system.value
  const [id, focus] = useState(initialObject || jump?.id || rows[0].id)
  const [simulate, test] = useState(false)
  const [removing, remove] = useState(false)
  const [replacement, redirect] = useState('')
  const current = byId(system, id)
  const found = reachable(rows)
  const missing = rows.filter((s) => !found.has(s.id))
  const extra = system.fields.slice(behaviorFields.length)
  function select(target: string) {
    focus(target)
    remove(false)
    redirect('')
    test(false)
  }
  useEffect(() => {
    if (jump) select(jump.id)
  }, [jump])
  function patch(update: Partial<BehaviorState>) {
    change(rows.map((row) => (row === current ? ({ ...row, ...update } as BehaviorState) : row)))
  }
  function append(copy = false) {
    const next = createState(rows, current, copy)
    change([...rows, next])
    select(next.id)
  }
  function options(exclude = false) {
    return rows
      .filter((s) => !exclude || s !== current)
      .map((s) => (
        <option value={s.id} key={s.id}>
          {name(system, s)}
        </option>
      ))
  }
  function eventPair(which: 'event' | 'alternate') {
    const field = which === 'event' ? 'next' : 'other'
    const used = which === 'event' ? current.alternate : current.event
    const label = which === 'event' ? 'First' : 'Second'
    return (
      <div className="bh-pair">
        <label>
          {label} event
          <select
            value={current[which]}
            onChange={(e) =>
              patch({ [which]: e.target.value, [field]: e.target.value ? current[field] || current.id : '' })
            }
          >
            <option value="">No event</option>
            {system.signals
              .filter((s) => s !== used)
              .map((s) => (
                <option key={s}>{s}</option>
              ))}
          </select>
        </label>
        <ArrowRight />
        <label>
          Go to
          <select
            aria-label={label + ' event destination'}
            value={current[field]}
            disabled={!current[which]}
            onChange={(e) => patch({ [field]: e.target.value })}
          >
            {!current[which] && <option value="">Choose an event</option>}
            {options()}
          </select>
        </label>
      </div>
    )
  }
  const incoming = neighbors(rows, current.id).incoming.length
  const full = rows.length >= stateLimit
  return (
    <div className="bh-editor">
      {simulate ? (
        <Simulator system={system} key={JSON.stringify(rows)} close={select} />
      ) : (
        <>
          <div className="bh-bar">
            <div className="gs-actions">
              <label>
                Starting state
                <select
                  aria-label="Starting state"
                  value={rows[0].id}
                  onChange={(e) => {
                    const first = byId(system, e.target.value)
                    change([first, ...rows.filter((r) => r !== first)])
                    select(first.id)
                  }}
                >
                  {options()}
                </select>
              </label>
            </div>
            <div className="gs-actions">
              <button type="button" className="ml-btn" disabled={full} onClick={() => append()}>
                <Plus />
                Add state
              </button>
              <button type="button" className="ml-btn" onClick={() => test(true)}>
                <Workflow />
                Try behavior
              </button>
            </div>
          </div>
          <div role="group" aria-label="States" className="bh-states">
            {rows.map((r, i) => (
              <button
                type="button"
                key={r.id}
                onClick={() => select(r.id)}
                aria-pressed={r === current}
                title={!found.has(r.id) ? 'Unreachable from start' : i ? 'Select ' + r.label : 'Starting state'}
              >
                {dot(r)}
                {name(system, r)}
                {!i && <Flag size={12} />}
              </button>
            ))}
          </div>
          {!!missing.length && (
            <div className="bh-warning" role="status">
              No path from the starting state to {missing.map((s) => s.label).join(', ')}. Add an incoming
              transition or choose a new start.
            </div>
          )}
          <Graph system={system} selected={current} select={select} />
          <div className="bh-row" key={current.id}>
            <aside>
              <div className="bh-title">
                <div>
                  <strong>State</strong>
                  <small>{current.id}</small>
                </div>
                <div className="gs-icons">
                  <Icon title="Duplicate state" disabled={full} onClick={() => append(true)}>
                    <Copy />
                  </Icon>
                  <Icon title="Remove state" disabled={rows.length === 1} onClick={() => remove(true)}>
                    <Trash2 />
                  </Icon>
                </div>
              </div>
              <div className="bh-name">
                <StateName row={current} rename={(label) => patch({ label })} />
                <label>
                  Color
                  <input type="color" value={current.color} onChange={(e) => patch({ color: e.target.value })} />
                </label>
              </div>
              {!!extra.length && <Fields row={current} fields={extra} change={patch} />}
            </aside>
            <section>
              <strong>Transitions</strong>
              <div className="bh-pair">
                <div>
                  <label className="bh-check">
                    <input
                      type="checkbox"
                      checked={!!current.after}
                      onChange={(e) =>
                        patch(
                          e.target.checked
                            ? { seconds: 1, after: rows.find((r) => r !== current)?.id || current.id }
                            : { seconds: 0, after: '' },
                        )
                      }
                    />
                    Timer (seconds)
                  </label>
                  {current.after && (
                    <Editor
                      field={{
                        type: 'number',
                        label: 'Timer seconds',
                        key: 'seconds',
                        min: 0.01,
                        max: 600,
                        step: 0.01,
                      }}
                      set={(_, seconds) => patch({ seconds: Number(seconds) })}
                      value={current.seconds}
                    />
                  )}
                </div>
                {current.after && (
                  <>
                    <ArrowRight />
                    <label>
                      After timer
                      <select value={current.after} onChange={(e) => patch({ after: e.target.value })}>
                        {options()}
                      </select>
                    </label>
                  </>
                )}
              </div>
              {system.signals.length > 0 && eventPair('event')}
              {system.signals.length > 1 && eventPair('alternate')}
              <small>
                {current.after ? 'Time is in seconds. ' : ''}
                {system.signals.length
                  ? 'The game sends these events. A matching event takes priority over a timer.'
                  : 'Only timers drive this behavior. Ask Codex to add an event to the game.'}
              </small>
            </section>
          </div>
          {removing && (
            <div className="bh-confirm">
              <strong>Remove {current.label}?</strong>
              {rows[0] === current && <small>{rows[1]?.label} will become the starting state.</small>}
              {!!incoming && (
                <label>
                  Redirect incoming transitions ({incoming})
                  <select value={replacement} onChange={(e) => redirect(e.target.value)}>
                    <option value="">Remove these links</option>
                    {options(true)}
                  </select>
                </label>
              )}
              <small>Check any game logic, tools and saved checks that refer to this state.</small>
              <div className="gs-actions">
                <button className="ml-btn" onClick={() => remove(false)}>
                  Keep state
                </button>
                <button
                  className="ml-btn"
                  onClick={() => {
                    const next = removeState(rows, current.id, replacement)
                    change(next)
                    select(replacement || next[0].id)
                  }}
                >
                  Remove from draft
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
