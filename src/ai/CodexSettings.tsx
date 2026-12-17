import { useState } from 'react'
import {
  codexSummary,
  effortFor,
  effortName,
  selectedModel,
  validPreference,
  type CodexPreference,
} from './codexModels'
import { savePreference } from './codexPreferences'
import type { AIStatus } from './types'

export function ModelOptions({
  status,
  revision = false,
  morePasses = false,
}: {
  status: AIStatus
  revision?: boolean
  morePasses?: boolean
}) {
  if (!status.catalog) return null
  return (
    <details className="codex-options">
      <summary>
        Model &amp; effort{' '}
        <span>{codexSummary(status.catalog, status.choice, revision ? 'medium' : 'low', morePasses)}</span>
      </summary>
      <CodexSettings status={status} />
    </details>
  )
}

export function CodexSettings({ status }: { status: AIStatus }) {
  const { catalog, choice = {} } = status
  const [notice, report] = useState('')
  if (!catalog || status.provider !== 'codex') return null
  const model = selectedModel(catalog, choice)
  const standard = selectedModel(catalog, {})
  const valid = validPreference(catalog, choice)
  const changed = !!(choice.model || choice.effort)
  const save = (next: CodexPreference) => {
    let note = 'Saved in this browser for all projects.'
    if (next.effort && !validPreference(catalog, next)) {
      next = { model: next.model }
      note = 'That effort isn’t available for this model. Switched to automatic.'
    }
    report(savePreference(next) ? note : 'Storage is unavailable. Changes apply only in this tab.')
  }
  const level = (task?: string) => effortName(effortFor(catalog, choice, task))
  return (
    <div className="codex-settings">
      <div className="codex-fields">
        <label>
          Model
          <select
            value={choice.model || ''}
            onChange={(e) => save({ ...choice, model: e.target.value || undefined })}
          >
            <option value="">
              Default{standard || catalog.model ? ' · ' + (standard?.name || catalog.model) : ''}
            </option>
            {!!choice.model && !model && (
              <option disabled value={choice.model}>
                Unavailable · {choice.model}
              </option>
            )}
            {catalog.models.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Reasoning effort
          <select
            value={choice.effort || ''}
            disabled={!model?.efforts.length && !choice.effort}
            onChange={(e) => save({ ...choice, effort: e.target.value || undefined })}
          >
            <option value="">Automatic by task</option>
            {!!choice.effort && !model?.efforts.includes(choice.effort) && (
              <option value={choice.effort} disabled>
                Unavailable · {effortName(choice.effort)}
              </option>
            )}
            {model?.efforts.map((e) => (
              <option value={e} key={e}>
                {effortName(e)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!valid ? (
        <small role="alert">
          Your saved choice is unavailable. Choose another option or restore defaults before sending.
        </small>
      ) : !catalog.models.length ? (
        <small>Codex didn’t return a model list. Check the connection to refresh it.</small>
      ) : !choice.effort ? (
        <dl>
          <div>
            <dt>Chat and art requests</dt>
            <dd>{level()}</dd>
          </div>
          <div>
            <dt>New Project, planning and first builds</dt>
            <dd>{level('low')}</dd>
          </div>
          <div>
            <dt>Game and tool revisions</dt>
            <dd>{level('medium')}</dd>
          </div>
        </dl>
      ) : (
        <small>
          All new Codex requests will use <b>{level()}</b> effort. Higher effort can take longer and use more of
          your limit.
        </small>
      )}
      <div className="codex-pref-actions">
        <small role="status">{notice || 'Applies to all projects in this browser.'}</small>
        {changed && (
          <button type="button" className="ml-link" onClick={() => save({})}>
            Restore defaults
          </button>
        )}
      </div>
    </div>
  )
}
