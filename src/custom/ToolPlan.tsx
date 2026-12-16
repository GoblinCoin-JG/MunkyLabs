import { useState } from 'react'
import type { Build } from '../workshop/systems'
import { makePlan, planKey, checkPlan, type ToolPlan } from './toolPlans'

export function useToolPlan(project: string, tool: string | undefined, game: Build | undefined, fixed?: string) {
  const key = tool ? planKey(project, tool) : ''
  const [prior, replace] = useState(() => {
    try {
      return key ? sessionStorage.getItem(key) || '' : ''
    } catch {
      return ''
    }
  })
  const [warning, warn] = useState(false)
  const plan = game && prior ? checkPlan(game, prior, fixed) : undefined
  function keep(primary = '', read: string[] = [], edit: string[] = []) {
    if (!key) return
    try {
      if (!game || !primary) sessionStorage.removeItem(key)
      else sessionStorage.setItem(key, JSON.stringify(makePlan(game, primary, read, edit)))
      warn(false)
    } catch {
      warn(true)
    }
    replace('')
  }
  return { plan, keep, warning }
}

export function EarlierConnections({
  game,
  plan,
  resume,
  discard,
}: {
  game: Build
  plan: ToolPlan
  resume: () => void
  discard: () => void
}) {
  const names = (keys: string[]) => keys.map((k) => game.systems?.find((s) => s.key === k)?.title).join(', ')
  const read = plan.read.filter((k) => !plan.edit.includes(k))
  return (
    <div className="ct-resume ct-restore-files">
      <div>
        <strong>Earlier tool connections</strong>
        <small>Edits · {names([plan.primary, ...plan.edit])}</small>
        {!!read.length && <small>Reads · {names(read)}</small>}
        <small>Choose which connections to use before sending this brief.</small>
      </div>
      <div className="row">
        <button type="button" className="ml-btn" onClick={discard}>
          Keep current choice
        </button>
        <button type="button" className="ml-btn" onClick={resume}>
          Resume connections
        </button>
      </div>
    </div>
  )
}
