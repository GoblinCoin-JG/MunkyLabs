import { useId, useLayoutEffect, useRef } from 'react'
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react'
import { Icon } from '../ui'
import { buttons, maxSteps, actionName, type Step, type Check, type Expectation } from './model'
type Props = {
  behaviors: import('../engine/cartridge/behavior').Behavior[]
  measurements: string[]
  plan: Check
  change: (patch: Partial<Check>) => void
  selected: number
  select: (i: number) => void
  highlight?: (index: number) => void
}
const titles = ['←', '→', '↑', '↓', 'Space']
export function ExpectationFields({
  expect,
  change,
  measurements,
  behaviors,
  objective = false,
}: Pick<Props, 'change' | 'measurements' | 'behaviors'> & { expect: Expectation; objective?: boolean }) {
  const listId = useId()
  const selectedBehavior = expect.kind === 'state' ? behaviors.find((b) => b.key === expect.system) : undefined
  function expectation(kind: Expectation['kind']) {
    if (kind === 'state') {
      const system = behaviors[0]
      if (system) change({ expect: { kind, system: system.key, state: system.value[0].id } })
      return
    }
    if (kind === 'measurement')
      change({ expect: { kind, name: measurements[0] || '', compare: 'atLeast', value: 1 } })
    else if (kind === 'score') change({ expect: { kind, minimum: 1 } })
    else if (kind === 'hint') change({ expect: { kind, text: '' } })
    else change({ expect: { kind } })
  }

  return (
    <>
      <div className="pc-expect">
        <label>
          {objective ? 'Goal condition' : 'Expected result'}
          <select value={expect.kind} onChange={(e) => expectation(e.target.value as Expectation['kind'])}>
            <option value="win">Game completed</option>
            <option value="score">Minimum score</option>
            <option value="measurement">Game measurement</option>
            {(behaviors.length > 0 || expect.kind === 'state') && <option value="state">Behavior state</option>}
            <option value="hint">Hint contains</option>
            {!objective && (
              <>
                <option value="playing">Still playing</option>
                <option value="render">No runtime error</option>
              </>
            )}
          </select>
        </label>
        {expect.kind === 'state' && (
          <label>
            Behavior
            <select
              value={expect.system}
              onChange={(e) => {
                const next = behaviors.find((s) => s.key === e.target.value)
                if (next) change({ expect: { kind: 'state', system: next.key, state: next.value[0].id } })
              }}
            >
              {!selectedBehavior && <option value={expect.system}>Missing · {expect.system}</option>}
              {behaviors.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.title}
                </option>
              ))}
            </select>
          </label>
        )}
        {expect.kind === 'measurement' && (
          <label>
            Measurement
            <input
              maxLength={40}
              list={listId}
              placeholder="Exact name"
              value={expect.name}
              onChange={(e) => change({ expect: { ...expect, name: e.target.value } })}
            />
            <datalist id={listId}>
              {measurements.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>
        )}
        {expect.kind === 'score' && (
          <label>
            Score
            <input
              type="number"
              value={Number.isFinite(expect.minimum) ? expect.minimum : ''}
              onChange={(e) => change({ expect: { kind: 'score', minimum: e.target.valueAsNumber } })}
            />
          </label>
        )}
        {expect.kind === 'hint' && (
          <label>
            Text
            <input
              maxLength={120}
              value={expect.text}
              onChange={(e) => change({ expect: { kind: 'hint', text: e.target.value } })}
            />
          </label>
        )}
      </div>
      {expect.kind === 'state' && (
        <label>
          Final state
          <select value={expect.state} onChange={(e) => change({ expect: { ...expect, state: e.target.value } })}>
            {!selectedBehavior?.value.some((s) => s.id === expect.state) && (
              <option value={expect.state}>Missing · {expect.state}</option>
            )}
            {selectedBehavior?.value.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
                {selectedBehavior.value.some((other) => other.id !== s.id && other.label === s.label)
                  ? ' · ' + s.id
                  : ''}
              </option>
            ))}
          </select>
        </label>
      )}
      {expect.kind === 'measurement' && (
        <>
          <div className="pc-expect">
            <label>
              Final value
              <select
                value={expect.compare}
                onChange={(e) =>
                  change({ expect: { ...expect, compare: e.target.value === 'atMost' ? 'atMost' : 'atLeast' } })
                }
              >
                <option value="atLeast">At least</option>
                <option value="atMost">At most</option>
              </select>
            </label>
            <label>
              Threshold
              <input
                type="number"
                step="any"
                min="-1000000000"
                max="1000000000"
                value={Number.isFinite(expect.value) ? expect.value : ''}
                onChange={(e) => change({ expect: { ...expect, value: e.target.valueAsNumber } })}
              />
            </label>
          </div>
          <small>
            {objective ? 'Use an exact game reading.' : 'Run the check to discover measurements.'} The game must
            report this name at the end.
          </small>
        </>
      )}
    </>
  )
}
export function Actions({ plan, change, selected, select, highlight, measurements, behaviors }: Props) {
  const { steps, expect } = plan
  const step = steps[selected]
  const list = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const parent = list.current
    const active = parent?.querySelector('button[aria-pressed=true]')
    if (!parent || !active) return
    const item = active.getBoundingClientRect(),
      box = parent.getBoundingClientRect()
    if (item.top < box.top) parent.scrollTop -= box.top - item.top + 1
    else if (item.bottom > box.bottom) parent.scrollTop += item.bottom - box.bottom + 1
  }, [selected, steps.length])
  const keys = step.keys || []
  const apply = (patch: Partial<Step>) =>
    change({ steps: steps.map((s, i) => (i === selected ? { ...s, ...patch } : s)) })
  function trimMotion() {
    const moves = step.trace?.moves
    if (!moves || !Number.isInteger(step.frames) || step.frames < 1 || moves.at(-1)![0] < step.frames) return
    const remaining = moves.filter(([frame]) => frame < step.frames)
    apply({ trace: { ...step.trace, moves: remaining.length ? remaining : undefined } })
  }
  function insert(index: number, item: Step) {
    const updated = steps.slice()
    updated.splice(index, 0, item)
    change({ steps: updated })
    select(index)
  }
  function move(dir: number) {
    const updated = steps.slice()
    updated.splice(selected, 1)
    updated.splice(selected + dir, 0, step)
    change({ steps: updated })
    select(selected + dir)
  }
  return (
    <div className="pc-actions">
      <label>
        Check name
        <input maxLength={90} value={plan.name} onChange={(e) => change({ name: e.target.value })} />
      </label>
      <ExpectationFields expect={expect} change={change} behaviors={behaviors} measurements={measurements} />
      <div ref={list} role="group" className="pc-steps" aria-label="Playtest actions">
        {steps.map((s, i) => (
          <button
            type="button"
            key={i}
            aria-label={'Action ' + (i + 1)}
            aria-pressed={selected === i}
            onClick={() => {
              select(i)
              highlight?.(i + 1)
            }}
          >
            <b>{i + 1}</b> {actionName(s)}
          </button>
        ))}
      </div>
      <button
        type="button"
        className="ml-btn pc-add-action"
        disabled={steps.length >= maxSteps}
        onClick={() => insert(steps.length, { frames: 1, keys: ['Space'] })}
      >
        <Plus /> Add action
      </button>
      <div className="pc-card">
        <div className="pc-line">
          <b>Action {selected + 1}</b>
          <Icon title="Move action up" disabled={!selected} onClick={() => move(-1)}>
            <ArrowUp />
          </Icon>
          <Icon title="Move action down" disabled={selected === steps.length - 1} onClick={() => move(1)}>
            <ArrowDown />
          </Icon>
          <Icon
            title="Repeat action"
            disabled={steps.length >= maxSteps}
            onClick={() => insert(selected + 1, { ...step })}
          >
            <Copy />
          </Icon>
          <Icon
            title="Remove action"
            disabled={steps.length < 2}
            onClick={() => {
              change({ steps: steps.filter((_, i) => i !== selected) })
              select(Math.max(0, selected - 1))
            }}
          >
            <Trash2 />
          </Icon>
        </div>
        <div className="pc-line pc-buttons">
          {buttons.map((key, i) => (
            <button
              className="ml-btn"
              key={key}
              type="button"
              aria-pressed={keys.includes(key)}
              aria-label={'Hold ' + key}
              onClick={() => apply({ keys: keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key] })}
            >
              {titles[i]}
            </button>
          ))}
          <button
            type="button"
            className="ml-btn"
            aria-pressed={!!step.tap}
            onClick={() => {
              if (step.tap || !step.trace) return apply({ tap: step.tap ? undefined : [480, 270] })
              const moves = step.trace.moves?.filter(([fr]) => fr > 0)
              apply({ tap: [480, 270], trace: moves?.length ? { moves } : {} })
            }}
          >
            Tap
          </button>
        </div>
        <div className="pc-fields">
          <label>
            Frames
            <input
              type="number"
              min={1}
              max={300}
              value={Number.isFinite(step.frames) ? step.frames : ''}
              onChange={(e) => apply({ frames: e.target.valueAsNumber })}
              onBlur={trimMotion}
            />
          </label>
          {step.tap ? (
            <>
              <label>
                X
                <input
                  type="number"
                  min={0}
                  max={960}
                  value={Number.isFinite(step.tap[0]) ? step.tap[0] : ''}
                  onChange={(e) => apply({ tap: [e.target.valueAsNumber, step.tap![1]] })}
                />
              </label>
              <label>
                Y
                <input
                  type="number"
                  min={0}
                  max={540}
                  value={Number.isFinite(step.tap[1]) ? step.tap[1] : ''}
                  onChange={(e) => apply({ tap: [step.tap![0], e.target.valueAsNumber] })}
                />
              </label>
            </>
          ) : (
            <small>
              {step.trace
                ? step.trace.held
                  ? 'Pointer held from previous action.'
                  : step.trace.moves
                    ? 'Recorded pointer movement.'
                    : 'Use the exact recorded timing.'
                : keys.length
                  ? 'Held together, then released for one frame.'
                  : 'With no buttons selected, this action waits.'}
            </small>
          )}
        </div>
        {step.trace && (
          <small className="pc-exact">
            Recorded timing{step.trace.moves?.length ? ' · ' + step.trace.moves.length + ' pointer positions' : ''}{' '}
            · No extra release frame.
            <button
              type="button"
              className="ml-link"
              onClick={() => {
                if (!step.trace?.moves?.length || confirm('Remove the recorded pointer path from this action?'))
                  apply({ trace: undefined })
              }}
            >
              Use manual timing
            </button>
          </small>
        )}
        <label className="pc-resume">
          <input
            type="checkbox"
            checked={!!step.resume}
            onChange={(e) => apply({ resume: e.target.checked ? true : undefined })}
          />
          Save and resume after this action
        </label>
        {step.resume && (
          <small>Reopen this checkpoint in a fresh game before continuing. Your own saves stay untouched.</small>
        )}
        <small>60 frames = 1 second. Choose 1–300 frames per action.</small>
      </div>
    </div>
  )
}
