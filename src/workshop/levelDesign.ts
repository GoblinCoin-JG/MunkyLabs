import type { GameConfig } from '../engine/types.ts'
import {
  activeLevel,
  levelGoal,
  readLevel,
  solveLights,
  generatedLevel,
  type TemplateLevel,
  type Stop,
  type Course,
} from '../engine/levels.ts'
import { mission, sameWorld } from '../director/types.ts'
import type { Project } from '../types.ts'
import { stable } from '../engine/signature.ts'

export type LevelEdit = TemplateLevel | null
export type Draft = { base: string; value: LevelEdit }
export const levelId = (kind: GameConfig['kind']) => 'level/' + kind
export const draftKey = (p: Project) => 'ml-level-v1/' + p.id + '/' + p.game.kind
export const levelBase = (p: Project) =>
  stable({
    level: p.game.level,
    goal: p.game.goal,
    seed: p.game.seed,
    kind: p.game.kind,
    locations: mission(p.beats, p.game),
  })
export const same = (a: LevelEdit, b: LevelEdit) => stable(a) === stable(b)
export function readDraft(p: Project) {
  try {
    const item = JSON.parse(sessionStorage.getItem(draftKey(p)) || 'null')
    if (!item || typeof item.base !== 'string' || !item.base || item.base.length > 250000) return
    const value = item.value === null ? null : readLevel(item.value, true)
    if (value === undefined || (value && value.kind !== p.game.kind) || same(value, activeLevel(p.game) ?? null))
      return
    return { base: item.base, value }
  } catch {
    return
  }
}
export function keepDraft(p: Project, item?: Draft) {
  try {
    if (item) sessionStorage.setItem(draftKey(p), JSON.stringify(item))
    else sessionStorage.removeItem(draftKey(p))
    return true
  } catch {
    return false
  }
}
export const sizeLabel = (value: TemplateLevel) =>
  value.kind === 'puzzle'
    ? value.rows.length + ' × ' + value.rows.length
    : value.points.length +
      (value.kind === 'platformer' ? ' landing' : ' target') +
      (value.points.length === 1 ? '' : 's')
export function levelDescription(value: TemplateLevel) {
  if (value.kind !== 'puzzle') return sizeLabel(value) + (value.kind === 'flight3d' ? ' · 3D' : ' · 2D')
  const min = solveLights(value.rows)?.length
  return (
    sizeLabel(value) +
    (min
      ? ' · ' + min + ' move' + (min === 1 ? '' : 's') + ' minimum'
      : min === 0
        ? ' · No lights on'
        : ' · No solution')
  )
}
export const designSummary = (game: GameConfig) => {
  const custom = activeLevel(game)
  return (custom ? 'Custom · ' : 'Generated · ') + levelDescription(custom || generatedLevel(game))
}
export function levelChanges(original: TemplateLevel, updated: TemplateLevel) {
  if (original.kind === 'puzzle' && updated.kind === 'puzzle' && original.rows.length === updated.rows.length) {
    const before = original.rows.join('')
    const n = Array.from(updated.rows.join('')).filter((r, i) => r !== before[i]).length
    return n === 0 ? 'Same starting lights' : n + ' light' + (n === 1 ? '' : 's') + ' changed'
  }
  if (original.kind !== 'puzzle' && updated.kind !== 'puzzle') {
    const n = updated.points.filter(
      (p, i) => i < original.points.length && stable(p) !== stable(original.points[i]),
    ).length
    const count = updated.points.length - original.points.length
    const text = [
      count ? (count > 0 ? count + ' added' : -count + ' removed') : '',
      n ? n + ' repositioned or resized' : '',
    ].filter(Boolean)
    return text.join(' · ') || 'Same positions'
  }
  return sizeLabel(original) + ' → ' + sizeLabel(updated)
}

export function changePoint(level: Course, index: number, patch: Partial<Stop>) {
  return { ...level, points: level.points.map((p, i) => (i === index ? { ...p, ...patch } : p)) }
}

export function levelPreview(p: Project, value: LevelEdit): GameConfig {
  const { level, waypoints, ...game } = p.game
  return value ? { ...game, level: value, goal: levelGoal(value) } : game
}

// Keep all photos, notes and goals. Turning off matching waypoint flags
// is separate from editing the level and requires an explicit choice.
export function applyLevel(p: Project, value: LevelEdit, release: boolean): Partial<Project> {
  if (value && (!readLevel(value) || value.kind !== p.game.kind))
    throw Error('Review your level before applying it.')
  const game = levelPreview(p, value)
  if (!mission(p.beats, p.game).length) return { game }
  if (!release) throw Error('Choose whether to turn off storyboard waypoints for this course.')
  const beats = p.beats.map((b) => (b.waypoint && sameWorld(b, p.game) ? { ...b, waypoint: false } : b))
  return { game, beats }
}
