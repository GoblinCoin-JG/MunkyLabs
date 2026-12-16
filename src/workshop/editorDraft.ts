import { contextLimit } from '../ai/cartridge.ts'
import type { GameSystem } from '../engine/cartridge/systems.ts'
import { planKinds, type Kind } from './plannerModel.ts'
import { readPlans } from './plans.ts'

export type EditorRequest = { message: string; context: string; focus?: Kind; plans?: [GameSystem] }
export const editorBriefLimit = 1800
export const editorBriefTarget = 'editor-plan'
const obj = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
const keys = (o: Record<string, unknown>, allowed: string[]) => Object.keys(o).every((k) => allowed.includes(k))

// The only full data sent is the single unsaved plan being revised. A
// concept can use this flow without a cartridge, tool or game source.
export function readEditorRequest(input: unknown): EditorRequest | undefined {
  if (!obj(input) || !keys(input, ['message', 'context', 'focus', 'plans'])) return
  const { message, context, focus, plans } = input
  if (
    typeof message !== 'string' ||
    !message.trim() ||
    message.length > editorBriefLimit ||
    message.includes('\0') ||
    typeof context !== 'string' ||
    context.length > contextLimit
  )
    return
  const kind = planKinds.find((k) => k.kind === focus)?.kind
  if (focus !== undefined && !kind) return
  const request: EditorRequest = { message: message.trim(), context }
  if (kind) request.focus = kind
  if (plans !== undefined) {
    const parsed = readPlans(plans)
    if (parsed?.length !== 1 || parsed[0].kind !== kind) return
    request.plans = [parsed[0]]
  }
  return request
}

// Accept a single data description. It cannot return a program or a
// change to the project. Existing plans keep their author's identity.
export function readEditorDraft(input: unknown, request: EditorRequest): GameSystem | undefined {
  if (
    !obj(input) ||
    !keys(input, ['kind', 'key', 'title', 'description', 'fields', 'tiles', 'signals', 'roles', 'value'])
  )
    return
  const previous = request.plans?.[0]
  if (request.focus && input.kind !== request.focus) return
  const label = previous ? { key: previous.key, title: previous.title, description: previous.description } : {}
  const value = { key: 'draft', ...input, ...label }
  return readPlans([value])?.[0]
}
