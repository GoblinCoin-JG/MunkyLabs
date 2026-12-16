import type { Cartridge } from '../engine/cartridge/guide.ts'
export const passLabels = ['Build', 'Check controls', 'Refine visuals'] as const
export const lifetime = 7 * 24 * 60 * 60 * 1000
export const isTicket = (value: unknown): value is string =>
  typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value)
export type PassStatus = {
  status: 'running' | 'ready' | 'failed' | 'stopped' | 'interrupted'
  total: number
  completed: number
  steps?: Cartridge[]
  error?: string
}
export function validCount(total: unknown, offset: unknown) {
  return (
    typeof total === 'number' &&
    Number.isInteger(total) &&
    total > 0 &&
    total <= passLabels.length &&
    typeof offset === 'number' &&
    Number.isInteger(offset) &&
    offset >= 0 &&
    offset < total
  )
}

export const ideaLabels = ['Idea A', 'Idea B', 'Idea C'] as const
export function validIdeas(value: unknown, total: number): value is string[] {
  return (
    Array.isArray(value) &&
    total >= 2 &&
    total <= ideaLabels.length &&
    value.length === total &&
    value.every((v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 240) &&
    new Set(value.map((v) => v.trim().toLowerCase())).size === value.length
  )
}
