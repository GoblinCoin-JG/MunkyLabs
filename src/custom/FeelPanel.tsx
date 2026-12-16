import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Sparkles } from 'lucide-react'
import { suggestFeel } from '../ai'
import type { Build } from '../workshop/systems'
import { settingsFor, nearby, displayValue, feelBrief, type FeelPlan, type Profile } from './feel'

type Props = {
  game: Build
  connected: boolean
  disabled: boolean
  prepare?: (brief: string) => void
  choose: (profile: Profile) => void
}
export function Feel({ game, connected, disabled, prepare, choose }: Props) {
  const settings = settingsFor(game)
  const [goal, describe] = useState('')
  const [key, pick] = useState(settings[0]?.id)
  const [plan, show] = useState<FeelPlan>()
  const [error, fail] = useState('')
  const [busy, working] = useState(false)
  const ctrl = useRef<AbortController | null>(null)
  useEffect(() => () => ctrl.current?.abort(), [])
  const selected = settings.find((s) => s.id === key)
  function stop() {
    ctrl.current?.abort()
    ctrl.current = null
    working(false)
  }
  async function ask() {
    if (busy || disabled || !goal.trim()) return
    const task = new AbortController()
    ctrl.current = task
    working(true)
    fail('')
    try {
      const result = await suggestFeel(game, goal, task.signal)
      if (!task.signal.aborted) show(result)
    } catch (e) {
      if (!task.signal.aborted) fail((e as Error).message)
    } finally {
      if (!task.signal.aborted) {
        working(false)
        ctrl.current = null
      }
    }
  }
  const revision = plan && 'revision' in plan ? plan.revision : undefined
  return (
    <details className="lab-section lab-feel">
      <summary>Explore gameplay feel</summary>
      <div className="lf-options">
        {selected && (
          <div className="lf-local">
            <label>
              Try one setting
              <select
                value={key}
                disabled={busy || disabled}
                onChange={(e) => {
                  pick(e.target.value)
                  show(undefined)
                  fail('')
                }}
              >
                {settings.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} · {displayValue(s.value)}
                  </option>
                ))}
              </select>
            </label>
            <small>
              Each option starts from your saved game. Try a nearby value locally, then compare the same moves.
            </small>
            <button
              type="button"
              className="ml-btn"
              disabled={busy || disabled}
              onClick={() => {
                const profiles = nearby(game, selected)
                fail(profiles.length ? '' : 'No other valid values for this setting. Try another one.')
                show({ profiles })
              }}
            >
              Try nearby values
            </button>
          </div>
        )}
        <div>
          <label>
            How should it feel?
            <textarea
              maxLength={1200}
              rows={2}
              disabled={busy || disabled}
              value={goal}
              onChange={(e) => {
                describe(e.target.value)
                fail('')
                show(undefined)
              }}
              placeholder="Let the player coast longer after releasing the key, with less lift at first."
            />
          </label>
          {selected && connected ? (
            <small>
              Codex can review the saved code, rules and your goal. No media or conversation is included.
            </small>
          ) : (
            <small>
              {selected
                ? 'Connect Codex to suggest a mix of settings.'
                : 'This game has no adjustable controls or rules. Describe the change to prepare a game edit.'}
            </small>
          )}
          <div className="lf-actions">
            {selected &&
              connected &&
              (busy ? (
                <button type="button" className="ml-btn" onClick={stop}>
                  Stop suggestions
                </button>
              ) : (
                <button
                  type="button"
                  className="ml-btn"
                  disabled={disabled || !goal.trim()}
                  onClick={() => void ask()}
                >
                  <Sparkles />
                  Suggest settings
                </button>
              ))}
            {prepare && (
              <button
                type="button"
                className="ml-link"
                disabled={busy || disabled || !goal.trim()}
                onClick={() => prepare(feelBrief(goal, revision))}
              >
                Prepare control request
              </button>
            )}
          </div>
          {!prepare && <small>Return to the saved game to prepare a request for new controls.</small>}
        </div>
      </div>
      {busy && <p role="status">Looking for settings that affect this mechanic…</p>}
      {error && <p role="alert">{error}</p>}
      {revision && (
        <p className="lf-advice" role="status">
          {revision}
        </p>
      )}
      {plan && 'profiles' in plan && !!plan.profiles.length && (
        <div className="lf-grid" aria-label="Gameplay profiles">
          {plan.profiles.map((p) => (
            <article key={p.title}>
              <strong>{p.title}</strong>
              <p>{p.reason}</p>
              {Object.entries(p.values).map(([key, value]) => {
                const s = settings.find((s) => s.id === key)!
                return (
                  <div key={key}>
                    <span>{s.label}</span>
                    <b>
                      {displayValue(s.value)} → {displayValue(value)}
                    </b>
                  </div>
                )
              })}
              <button
                className="ml-btn"
                type="button"
                aria-label={'Try ' + p.title + ' on right'}
                disabled={busy || disabled}
                onClick={() => choose(p)}
              >
                Try on right <ArrowRight />
              </button>
            </article>
          ))}
        </div>
      )}
    </details>
  )
}
