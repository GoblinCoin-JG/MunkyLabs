export type CodexModel = { id: string; name: string; efforts: string[]; defaultEffort?: string }
export type CodexCatalog = { model?: string; effort?: string; models: CodexModel[] }
export type CodexPreference = { model?: string; effort?: string }

// Model ids are opaque provider identifiers. Keep them out of prompts and project data.
export function isModel(v: unknown): v is string {
  return typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,95}$/.test(v)
}
export function isEffort(v: unknown): v is string {
  return typeof v === 'string' && /^[a-z][a-z0-9_-]{0,31}$/.test(v)
}
export function effortName(value?: string) {
  if (!value) return 'Codex default'
  if (value === 'xhigh') return 'Extra high'
  return value[0].toUpperCase() + value.slice(1).replace(/[_-]/g, ' ')
}
export function selectedModel(catalog: CodexCatalog, choice: CodexPreference) {
  return catalog.models.find((m) => m.id === (choice.model || catalog.model))
}
export function validPreference(catalog: CodexCatalog, choice: CodexPreference) {
  if (!choice.model && !choice.effort) return true
  const model = selectedModel(catalog, choice)
  return !!model && (!choice.effort || model.efforts.includes(choice.effort))
}
// Automatic preserves task-specific levels. A different model may lack the
// requested level or have a different default than the terminal's model.
export function effortFor(catalog: CodexCatalog, choice: CodexPreference, task?: string) {
  if (choice.effort) return choice.effort
  const model = selectedModel(catalog, choice)
  if (task && (!model || model.efforts.includes(task))) return task
  if (
    (!choice.model || choice.model === catalog.model) &&
    catalog.effort &&
    (!model || model.efforts.includes(catalog.effort))
  )
    return catalog.effort
  return model?.defaultEffort
}

export function codexSummary(
  catalog: CodexCatalog,
  choice: CodexPreference = {},
  task?: string,
  morePasses = false,
) {
  if (!validPreference(catalog, choice)) return 'Review Codex settings'
  const name = selectedModel(catalog, choice)?.name || catalog.model || 'Codex default'
  const level = effortFor(catalog, choice, task)
  const next = morePasses ? effortFor(catalog, choice, 'medium') : level
  return name + ' · ' + effortName(level) + (next !== level ? ' → ' + effortName(next) : '')
}
