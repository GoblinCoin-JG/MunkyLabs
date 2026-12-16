import { useMemo, useState } from 'react'
import { ChartLine, Check } from 'lucide-react'
import type { Run } from './run'
import type { Expectation } from './model'
import { stepName } from './evidence'
import { tracks, series, finalCondition } from './series'
import './measurements.css'

type Props = {
  runs: Run[]
  titles: string[]
  current: number
  action: number
  expect: Expectation
  busy: boolean
  inspect: (index: number) => void
  useResult: (e: Expectation) => void
}
const colors = ['#006856', '#ac430f']
const display = (v: number) => Number(v.toPrecision(6)).toString()

export function Measurements({ runs, titles, current, action, expect, busy, inspect, useResult }: Props) {
  const choices = useMemo(() => tracks(runs), [runs])
  const [key, pick] = useState(expect.kind === 'measurement' ? 'm/' + expect.name : '')
  const track = choices.find((t) => t.key === key) || choices.find((t) => t.type === 'measurement') || choices[0]
  const [axis, select] = useState<0 | 1 | 2>(0)
  const position = track.type === 'world' || track.type === 'screen'
  const data = useMemo(() => series(runs, track, axis), [runs, track, axis])
  const goal = finalCondition(track, data?.rows[current]?.at(-1))
  const unit = track.type === 'screen' ? ' px' : ''
  const applied =
    goal &&
    (goal.kind === 'measurement' && expect.kind === 'measurement'
      ? goal.name === expect.name
      : goal.kind === expect.kind)
  const title = track.title + (position ? ' · ' + 'XYZ'[axis] : '')
  return (
    <details className="pc-plot">
      <summary>
        <ChartLine /> Compare measurements
      </summary>
      <div className="pc-pick">
        <label>
          Track
          <select
            aria-label="Track measurement"
            value={track.key}
            onChange={(e) => {
              pick(e.target.value)
              select(0)
            }}
          >
            {(['score', 'measurement', 'screen', 'world'] as const).map((type, i) => {
              const list = choices.filter((t) => t.type === type || (type === 'score' && t.type === 'goal'))
              return list.length ? (
                <optgroup
                  key={type}
                  label={['Results', 'Game measurements', '2D centers in pixels', '3D world positions'][i]}
                >
                  {list.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.title}
                      {item.type === 'world' && item.system ? ' · ' + item.system : ''}
                    </option>
                  ))}
                </optgroup>
              ) : null
            })}
          </select>
        </label>
        {position && (
          <label>
            Axis
            <select value={axis} onChange={(e) => select(Number(e.target.value) as 0 | 1 | 2)}>
              <option value="0">X</option>
              <option value="1">Y</option>
              {track.type === 'world' && <option value="2">Z</option>}
            </select>
          </label>
        )}
      </div>
      {data && (
        <>
          <div className="pc-key">
            {data.rows.map((row, i) => (
              <div key={i} style={{ color: colors[i] }}>
                <i />
                {titles[i]} <strong>{row[action] === undefined ? '—' : display(row[action]) + unit}</strong>
              </div>
            ))}
          </div>
          <div className="pc-graph">
            <div>
              <span>{display(data.high)}</span>
              <span>{display(data.low)}</span>
            </div>
            <svg
              role="slider"
              tabIndex={0}
              aria-label={title + ' timeline'}
              aria-valuemin={0}
              aria-valuemax={data.last}
              aria-valuenow={action}
              aria-valuetext={stepName(action)}
              onKeyDown={(e) => {
                const next =
                  e.key === 'Home'
                    ? 0
                    : e.key === 'End'
                      ? data.last
                      : ['ArrowLeft', 'ArrowDown'].includes(e.key)
                        ? action - 1
                        : ['ArrowRight', 'ArrowUp'].includes(e.key)
                          ? action + 1
                          : undefined
                if (next === undefined) return
                e.preventDefault()
                if (!busy) inspect(Math.max(0, Math.min(data.last, next)))
              }}
              onPointerDown={(e) => {
                if (busy) return
                e.currentTarget.focus({ preventScroll: true })
                const rect = e.currentTarget.getBoundingClientRect()
                const ratio = (((e.clientX - rect.left) * 100) / rect.width - 2) / 96
                inspect(Math.max(0, Math.min(data.last, Math.round(ratio * data.last))))
              }}
            >
              {[10, 50, 90].map((y) => (
                <line key={y} x1="2%" x2="98%" y1={y + '%'} y2={y + '%'} stroke="#d6dbd7" strokeDasharray="3 3" />
              ))}
              <line x1={data.x(action) + '%'} x2={data.x(action) + '%'} y1="5%" y2="95%" stroke="#303437" />
              {data.rows.map((row, i) => (
                <g key={i} stroke={colors[i]} strokeWidth={i ? 2 : 3}>
                  {row.map((v, n) => {
                    if (v === undefined) return null
                    const previous = row[n - 1],
                      x = data.x(n) + '%',
                      y = data.y(v) + '%'
                    return (
                      <g key={n}>
                        {previous !== undefined && (
                          <line
                            x1={data.x(n - 1) + '%'}
                            y1={data.y(previous) + '%'}
                            x2={x}
                            y2={y}
                            strokeDasharray={i ? '6 3' : undefined}
                          />
                        )}
                        <circle cx={x} cy={y} r={n === action ? 6 - i * 3 : 2 - i} fill="white">
                          <title>{titles[i] + ' · ' + stepName(n) + ' · ' + v + unit}</title>
                        </circle>
                      </g>
                    )
                  })}
                </g>
              ))}
            </svg>
          </div>
          <div className="pc-scale">
            <span>Start</span>
            <b>{stepName(action)}</b>
            <span>End</span>
          </div>
          <small>
            One reading per action. Gaps indicate missing readings.{' '}
            {position
              ? 'Match objects by name. These positions stay local.'
              : 'Select a point to inspect its frame.'}
          </small>
          {goal && !applied && (
            <button className="ml-btn" type="button" disabled={busy} onClick={() => useResult(goal)}>
              <Check /> Test final {track.title} value
            </button>
          )}
          {applied && <small>Checking the final value. Change the threshold in Expected result.</small>}
        </>
      )}
      {!data && <small>This object has no distinct readings. Choose another.</small>}
    </details>
  )
}
