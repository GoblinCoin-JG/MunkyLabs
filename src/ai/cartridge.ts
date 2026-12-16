import type { Cartridge } from '../engine/cartridge/guide.ts'

export type CartridgeRequest = {
  kind: 'game' | 'tool'
  message: string
  context: string
  previous?: Cartridge
}

function row(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function label(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.length <= max && value.trim() !== '' && !value.includes('\0')
}

function numeric(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 100000
}

/** Only data validation here. Never import a VM, execute, or interpret cartridge source on this path. */
export function readCartridge(input: unknown): Cartridge | undefined {
  if (!row(input)) return
  const { id, title, description, code, controls } = input
  if (
    typeof id !== 'string' ||
    !/^[a-z0-9][a-z0-9_:-]{0,159}$/i.test(id) ||
    id === 'new-game' ||
    id === 'new-tool' ||
    Object.hasOwn(Object.prototype, id) ||
    !label(title, 100) ||
    !label(description, 1000) ||
    !label(code, 32000) ||
    !Array.isArray(controls) ||
    controls.length > 12
  )
    return
  const result: Cartridge = { id, title, description, code, controls: [] }
  for (const item of controls) {
    if (!row(item)) return
    const { key, min, max, step, value } = item
    if (
      typeof key !== 'string' ||
      !/^[A-Za-z][A-Za-z0-9_]{0,31}$/.test(key) ||
      key === 'prototype' ||
      Object.hasOwn(Object.prototype, key) ||
      result.controls.some((c) => c.key === key) ||
      !label(item.label, 80) ||
      !numeric(min) ||
      !numeric(max) ||
      !numeric(step) ||
      !numeric(value) ||
      min >= max ||
      value < min ||
      value > max ||
      step <= 0 ||
      step > max - min + Number.EPSILON
    )
      return
    result.controls.push({ key, label: item.label, min, max, step, value })
  }
  return result
}

export function readCartridgeRequest(input: unknown): CartridgeRequest | undefined {
  if (!row(input)) return
  const { kind, message, context } = input
  if ((kind !== 'game' && kind !== 'tool') || !label(message, 6000) || typeof context !== 'string') return
  const request: CartridgeRequest = { kind, message: message.trim(), context: context.slice(0, 20000) }
  if (input.previous !== undefined) {
    const previous = readCartridge(input.previous)
    if (!previous) return
    request.previous = previous
  }
  return request
}
