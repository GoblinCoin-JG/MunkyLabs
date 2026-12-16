import { useState } from 'react'
import { ArrowDown, CheckCircle2, Flag, LockKeyhole, Play, RotateCcw } from 'lucide-react'
import type { Beat, Unlock } from './types'
import { missionProgress, advanceMission, type Flow } from '../engine/cartridge/missionFlow'
import { requirement } from './mission'
import './paths.css'

export function UnlockField({
  steps,
  index,
  change,
}: {
  steps: Beat[]
  index: number
  change: (unlock?: Unlock) => void
}) {
  const current = steps[index]
  const unlock = current.objective?.unlock
  const mode = unlock?.mode || 'previous'
  const options = steps.filter((b) => b !== current)
  const missing = unlock?.after.filter((id) => !options.some((b) => b.id === id)) || []
  return (
    <div className="mp-unlock">
      <label>
        Unlock step
        <select
          aria-label="Unlock step"
          value={mode}
          onChange={(e) => {
            const next = e.target.value as Unlock['mode'] | 'previous'
            if (next === 'previous') change()
            else if (next === 'start') change({ mode: 'start', after: [] })
            else
              change({
                mode: next,
                after: unlock?.after.length ? unlock.after : index ? [steps[index - 1].id] : [],
              })
          }}
        >
          <option value="previous">Follow storyboard order</option>
          <option value="start">At mission start</option>
          <option value="all">After all selected steps</option>
          <option value="any">After any selected step</option>
        </select>
      </label>
      {unlock && mode !== 'start' ? (
        <div className="mp-picks" role="group" aria-label="Prerequisites">
          {!options.length && <small>Add another step or choose At mission start.</small>}
          {steps.map(
            (step, i) =>
              i !== index && (
                <label className="ms-check" key={step.id}>
                  <input
                    type="checkbox"
                    checked={unlock.after.includes(step.id)}
                    aria-label={'Require step ' + (i + 1) + ' · ' + step.title}
                    onChange={(e) =>
                      change({
                        ...unlock,
                        after: e.target.checked
                          ? [...unlock.after, step.id]
                          : unlock.after.filter((id) => id !== step.id),
                      })
                    }
                  />
                  <span>
                    {i + 1}. {step.title}
                  </span>
                </label>
              ),
          )}
          {!!missing.length && (
            <button
              type="button"
              className="ml-link"
              onClick={() => change({ ...unlock, after: unlock.after.filter((id) => !missing.includes(id)) })}
            >
              Remove missing links
            </button>
          )}
        </div>
      ) : (
        <small>{requirement(steps, index)}</small>
      )}
    </div>
  )
}

export function PathPreview({ steps, flow }: { steps: Beat[]; flow: Flow }) {
  const [progress, set] = useState(() => missionProgress(flow))
  return (
    <details
      className="mp-preview"
      onToggle={(e) => {
        if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' })
      }}
    >
      <summary>Preview mission paths</summary>
      <p>
        Complete an available step to test what unlocks. Finish every step marked with a flag to win. This preview
        only tests the plan.
      </p>
      <div className="mp-status">
        <strong role="status">
          {progress.finished
            ? 'Mission complete'
            : progress.ready.length + ' available · ' + progress.done.length + ' complete'}
        </strong>
        <button
          className="ml-link"
          type="button"
          disabled={!progress.done.length}
          onClick={() => set(missionProgress(flow))}
        >
          <RotateCcw size={14} /> Reset preview
        </button>
      </div>
      <div className="mp-tree">
        {flow.levels.map((level, j) => (
          <div key={j}>
            {j > 0 && <ArrowDown className="mp-arrow" size={17} />}
            <div className="mp-level">
              {level.map((n) => {
                const beat = steps[n - 1]
                const done = progress.done.includes(n)
                const ready = progress.ready.includes(n)
                const rule = flow.rules[n - 1]
                const ending = flow.ends.includes(n)
                return (
                  <button
                    type="button"
                    className={'mp-step ' + (ready ? 'ready' : done ? 'done' : '')}
                    key={n}
                    aria-label={'Complete step ' + n + ' · ' + beat.title}
                    disabled={!ready}
                    title={requirement(steps, n - 1)}
                    onClick={() => set((state) => advanceMission(flow, state, n))}
                  >
                    {beat.image && <img src={beat.image} alt="" />}
                    <span className="mp-title">
                      {n}. {beat.title}
                      {ending && <Flag size={15} aria-label="End step" />}
                    </span>
                    <small>
                      {!rule.requires.length
                        ? 'Start'
                        : 'After ' + rule.requires.join(rule.match === 'All' ? ' and ' : ' or ')}
                    </small>
                    <b>
                      {done ? (
                        <>
                          <CheckCircle2 />
                          Complete
                        </>
                      ) : ready ? (
                        <>
                          <Play />
                          Available
                        </>
                      ) : progress.finished ? (
                        'Skipped'
                      ) : (
                        <>
                          <LockKeyhole />
                          Locked
                        </>
                      )}
                    </b>
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </details>
  )
}
