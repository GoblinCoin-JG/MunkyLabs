import { isEffort, isModel, type CodexCatalog, type CodexModel } from '../src/ai/codexModels.ts'

const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

// Only public model labels and capabilities cross the localhost boundary.
// Never return the account, config layers, integration names or model metadata.
export async function readCatalog(
  config: Record<string, unknown>,
  call: (method: string, params: object) => Promise<unknown>,
): Promise<CodexCatalog> {
  const models: CodexModel[] = []
  const seen = new Set<string>()
  let fallback: string | undefined
  let cursor: string | undefined
  for (let i = 0; i < 8; i++) {
    const page = await call('model/list', { includeHidden: false, limit: 100, cursor })
    if (!object(page) || !Array.isArray(page.data)) break
    for (const m of page.data) {
      if (!object(m) || m.hidden || !isModel(m.model) || seen.has(m.model)) continue
      seen.add(m.model)
      if (m.isDefault === true) fallback = m.model
      const efforts: string[] = []
      if (Array.isArray(m.supportedReasoningEfforts))
        for (const level of m.supportedReasoningEfforts) {
          if (object(level) && isEffort(level.reasoningEffort) && !efforts.includes(level.reasoningEffort))
            efforts.push(level.reasoningEffort)
        }
      const name =
        typeof m.displayName === 'string' && m.displayName.trim() && m.displayName.length <= 96
          ? m.displayName.trim()
          : m.model
      const defaultEffort =
        isEffort(m.defaultReasoningEffort) && efforts.includes(m.defaultReasoningEffort)
          ? m.defaultReasoningEffort
          : undefined
      models.push({ id: m.model, name, efforts, defaultEffort })
    }
    if (!page.nextCursor || typeof page.nextCursor !== 'string' || page.nextCursor === cursor) break
    cursor = page.nextCursor
  }
  const model = isModel(config.model) ? config.model : fallback
  const effort = isEffort(config.model_reasoning_effort)
    ? config.model_reasoning_effort
    : models.find((m) => m.id === model)?.defaultEffort
  return { model, effort, models }
}
