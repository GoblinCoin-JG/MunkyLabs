import { themes, type Scenery } from '../art/scenes.ts'
import { readPlans } from '../workshop/plans.ts'
import type { GameSystem } from '../engine/cartridge/systems.ts'

export type Pitch = { name: string; premise: string; scene: Scenery }
export type Blueprint = Pitch & {
  loop: string
  feel: string
  art: string
  first: { title: string; details: string; goal: string }
  question: string
  options: string[]
  editors: GameSystem[]
}
export type Explore = { action: 'explore'; preferences: string; avoid: string[] }
export type Develop = {
  action: 'develop'
  name: string
  brief: string
  preferences?: string
  prior?: Blueprint
  feedback?: string
}
export type Request = Explore | Develop

const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const only = (value: Record<string, unknown>, keys: string[]) => Object.keys(value).every((k) => keys.includes(k))
const text = (v: unknown, n: number, optional = false): v is string =>
  typeof v === 'string' && v.length <= n && !v.includes('\0') && (optional || !!v.trim())
const strings = (v: unknown, n: number, count: number): v is string[] =>
  Array.isArray(v) && v.length <= count && v.every((x) => text(x, n))
export const nameKey = (v: string) => v.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase()
function pitch(v: Record<string, unknown>): Pitch | undefined {
  const { name, premise } = v
  const scene = themes.find((t) => t.scene === v.scene)?.scene
  if (scene && text(name, 85) && text(premise, 600)) return { name: name.trim(), premise: premise.trim(), scene }
}
export function readPitches(v: unknown): Pitch[] | undefined {
  if (!Array.isArray(v) || v.length !== 3) return
  const list = v.map((item) => (obj(item) && only(item, ['name', 'premise', 'scene']) ? pitch(item) : undefined))
  if (
    list.every((item) => item !== undefined) &&
    new Set(list.map((item) => nameKey(item.name))).size === 3 &&
    new Set(list.map((item) => nameKey(item.premise))).size === 3
  )
    return list
}
export function readBlueprint(v: unknown): Blueprint | undefined {
  if (
    !obj(v) ||
    !only(v, ['name', 'premise', 'scene', 'loop', 'feel', 'art', 'first', 'question', 'options', 'editors'])
  )
    return
  const base = pitch(v)
  const { loop, feel, art, first, question, options } = v
  if (
    !base ||
    !text(loop, 600) ||
    !text(feel, 400) ||
    !text(art, 400) ||
    !text(question, 280) ||
    !strings(options, 140, 3) ||
    options.length < 2 ||
    !obj(first) ||
    !only(first, ['title', 'details', 'goal']) ||
    !text(first.title, 100) ||
    !text(first.details, 600) ||
    !text(first.goal, 400)
  )
    return
  if (!Array.isArray(v.editors) || !v.editors.length || v.editors.length > 2) return
  const allowed = ['kind', 'key', 'title', 'description', 'fields', 'tiles', 'signals', 'roles', 'value']
  if (v.editors.some((e) => !obj(e) || !only(e, allowed))) return
  const editors = readPlans(v.editors)
  if (!editors || new Set(editors.map((e) => nameKey(e.title))).size !== editors.length) return
  return {
    ...base,
    loop,
    feel,
    art,
    first: { title: first.title, details: first.details, goal: first.goal },
    question,
    options,
    editors,
  }
}
export function readRequest(v: unknown): Request | undefined {
  if (!obj(v)) return
  if (
    v.action === 'explore' &&
    only(v, ['action', 'preferences', 'avoid']) &&
    text(v.preferences, 1200, true) &&
    strings(v.avoid, 85, 12)
  )
    return { action: 'explore', preferences: v.preferences, avoid: v.avoid }
  if (
    v.action !== 'develop' ||
    !only(v, ['action', 'name', 'brief', 'preferences', 'prior', 'feedback']) ||
    !text(v.name, 85, true) ||
    !text(v.brief, 4000)
  )
    return
  const base: Develop = { action: 'develop', name: v.name.trim(), brief: v.brief.trim() }
  if (v.preferences !== undefined) {
    if (!text(v.preferences, 1200, true)) return
    base.preferences = v.preferences.trim()
  }
  if (v.prior === undefined && v.feedback === undefined) return base
  const prior = readBlueprint(v.prior)
  if (prior && text(v.feedback, 1400)) return { ...base, prior, feedback: v.feedback.trim() }
}
