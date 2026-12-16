import type { Cartridge } from '../engine/cartridge/guide.ts'
import { acceptsField, readSystems, type Field, type Row } from '../engine/cartridge/systems.ts'
import { nearest } from '../workshop/balanceValues.ts'

type Value = Row[string]
type Setting = { id: string; label: string; field: Field; value: Value }
export type Profile = { title: string; reason: string; values: Row }
export type FeelPlan = { profiles: Profile[] } | { revision: string }

// Only player settings and scalar game rules may be varied. In particular,
// row identities, scene objects, maps, artwork and source are kept intact.
export function settingsFor(game: Cartridge): Setting[] {
  const settings: Setting[] = game.controls.map(({ value, ...c }) => ({
    id: 'settings.' + c.key,
    label: c.label,
    field: { ...c, type: 'number' },
    value,
  }))
  for (const s of game.systems || []) {
    if (s.kind !== 'fields') continue
    for (const f of s.fields)
      if (f.type === 'number' || f.type === 'toggle' || f.type === 'choice')
        settings.push({
          id: 'data.' + s.key + '.' + f.key,
          label: s.title + ' · ' + f.label,
          field: f,
          value: s.value[f.key],
        })
  }
  return settings
}
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const text = (v: unknown, n: number): v is string =>
  typeof v === 'string' && !!v.trim() && v.length <= n && !v.includes('\0')
export function profiled<T extends Cartridge>(game: T, profile: Profile): T {
  const { values } = profile
  const controls = game.controls.map((c) => {
    const value = values['settings.' + c.key]
    return typeof value === 'number' ? { ...c, value } : c
  })
  const systems = game.systems?.map((s) => {
    if (s.kind !== 'fields') return s
    const value = { ...s.value }
    for (const f of s.fields) {
      const id = 'data.' + s.key + '.' + f.key
      if (Object.hasOwn(values, id)) value[f.key] = values[id]
    }
    return { ...s, value }
  })
  if (systems && !readSystems(systems)) throw Error('These values exceed the game data limit.')
  return { ...game, controls, ...(systems ? { systems } : {}) }
}

export function readFeel(input: unknown, game: Cartridge): FeelPlan | undefined {
  if (!object(input) || Object.keys(input).length !== 1) return
  if (text(input.revision, 1200)) return { revision: input.revision.trim() }
  if (!Array.isArray(input.profiles) || input.profiles.length < 1 || input.profiles.length > 3) return
  const permitted = new Map(settingsFor(game).map((s) => [s.id, s]))
  const profiles: Profile[] = []
  const seen = new Set<string>()
  for (const p of input.profiles) {
    if (
      !object(p) ||
      Object.keys(p).some((k) => !['values', 'title', 'reason'].includes(k)) ||
      !text(p.title, 64) ||
      !text(p.reason, 400) ||
      !object(p.values) ||
      Object.keys(p.values).length > 12
    )
      return
    const title = p.title.trim()
    const values: Row = {}
    for (const k of Object.keys(p.values).sort()) {
      const setting = permitted.get(k)
      const v = p.values[k]
      if (!setting || !acceptsField(setting.field, v)) return
      if (setting.value !== v) values[k] = v as Value
    }
    const fingerprint = JSON.stringify(values)
    if (
      !Object.keys(values).length ||
      seen.has(fingerprint) ||
      profiles.some((x) => x.title.toLowerCase() === title.toLowerCase())
    )
      return
    const profile = { title, reason: p.reason.trim(), values }
    try {
      profiled(game, profile)
    } catch {
      return
    }
    seen.add(fingerprint)
    profiles.push(profile)
  }
  return { profiles }
}

export function displayValue(value: Value) {
  return typeof value === 'boolean' ? (value ? 'On' : 'Off') : String(value)
}

export function nearby(game: Cartridge, setting: Setting): Profile[] {
  const { field: f, value, id, label } = setting
  let variants: Value[] = []
  if (f.type === 'number') {
    const delta = Math.max(f.step, (f.max - f.min) * 0.2)
    try {
      variants = [nearest(f, Number(value) - delta), nearest(f, Number(value) + delta)]
    } catch {
      return []
    }
  } else if (f.type === 'choice') variants = f.options
  else if (f.type === 'toggle') variants = [!value]
  const choices = [...new Set(variants)]
    .filter((v) => v !== value)
    .slice(0, 3)
    .map((v, i) => ({
      title:
        label.slice(0, 30) +
        ' · ' +
        (displayValue(v).length > 28 ? displayValue(v).slice(0, 24) + '… ' + (i + 1) : displayValue(v)),
      reason: 'Try this change alone with the same moves. Every other setting stays at its saved value.',
      values: { [id]: v },
    }))
  const plan = readFeel({ profiles: choices }, game)
  return plan && 'profiles' in plan ? plan.profiles : []
}

export function feelBrief(goal: string, revision?: string) {
  return [
    'Here is how I want the game to feel. ' + goal.trim(),
    revision?.trim(),
    'Expose the relevant parameters as clearly named controls or a set of editable rules. Use them in play and choose meaningful limits, steps and defaults. Keep the current game, existing data, artwork, input scheme and other mechanics intact. Explain what to compare in the Comparison lab.',
  ]
    .filter(Boolean)
    .join('\n\n')
}
