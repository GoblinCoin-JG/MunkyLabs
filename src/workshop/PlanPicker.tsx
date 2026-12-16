import type { GameSystem } from '../engine/cartridge/systems'
import { systemSummary } from '../engine/cartridge/systems'
import { samePlan } from './plans'
import './planner.css'
export function PlanPicker({
  available,
  selected,
  fixed,
  change,
  disabled,
  problem,
}: {
  available: GameSystem[]
  selected: string[]
  fixed: GameSystem[]
  change: (keys: string[]) => void
  disabled: boolean
  problem?: string
}) {
  const plans = [...fixed, ...available.filter((p) => !fixed.some((s) => s.key === p.key))]
  if (!plans.length) return null
  return (
    <fieldset className="ep-pick" disabled={disabled}>
      <legend>Editor plans</legend>
      <small>
        Include selected data in this request. Applying the preview moves matching plans into Project tools.
      </small>
      {plans.map((plan) => {
        const locked = fixed.includes(plan)
        return (
          <label key={plan.key}>
            <input
              type="checkbox"
              aria-label={'Include ' + plan.title}
              checked={locked || selected.includes(plan.key)}
              disabled={locked}
              onChange={(e) =>
                change(e.target.checked ? [...selected, plan.key] : selected.filter((k) => k !== plan.key))
              }
            />
            <span>
              <b>{plan.title}</b>
              <small>
                {systemSummary(plan)}
                {locked ? ' · In this draft' : ''}
              </small>
            </span>
          </label>
        )
      })}
      {fixed.some((s) => !available.some((a) => samePlan(a, s))) && (
        <small>This draft uses an earlier plan. Any newer plan stays in the workshop.</small>
      )}
      {problem && <small role="alert">{problem}</small>}
    </fieldset>
  )
}
