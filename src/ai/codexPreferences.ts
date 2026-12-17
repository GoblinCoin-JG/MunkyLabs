import { isModel, isEffort, type CodexPreference } from './codexModels.ts'
import type { AIStatus } from './types.ts'

const key = 'munkylabs/codex-settings/1'
export const preferencesChanged = 'munkylabs:codex-settings'
let temporary: CodexPreference | undefined

export function currentPreference(): CodexPreference {
  if (temporary) return temporary
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '{}')
    if ((raw.model === undefined || isModel(raw.model)) && (raw.effort === undefined || isEffort(raw.effort)))
      return { model: raw.model, effort: raw.effort }
  } catch {}
  return {}
}
export function savePreference(value: CodexPreference) {
  try {
    if (!value.model && !value.effort) localStorage.removeItem(key)
    else localStorage.setItem(key, JSON.stringify(value))
    temporary = undefined
  } catch {
    temporary = value
  }
  window.dispatchEvent(new Event(preferencesChanged))
  return !temporary
}
export function withPreference(status: AIStatus): AIStatus {
  if (status.provider !== 'codex' || !status.catalog) return status
  const choice = currentPreference()
  return { ...status, choice, model: choice.model || status.catalog.model }
}
export function preferencesListener(change: () => void) {
  const sync = (e: StorageEvent) => {
    if (!e.key || e.key === key) change()
  }
  window.addEventListener(preferencesChanged, change)
  window.addEventListener('storage', sync)
  return () => {
    window.removeEventListener(preferencesChanged, change)
    window.removeEventListener('storage', sync)
  }
}
// Only generation requests carry preferences. Background polling never changes a run.
export function preferenceHeaders(): Record<string, string> {
  const choice = currentPreference()
  return {
    ...(choice.model ? { 'X-MunkyLabs-Model': choice.model } : {}),
    ...(choice.effort ? { 'X-MunkyLabs-Effort': choice.effort } : {}),
  }
}
