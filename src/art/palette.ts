import { reviseSystem, type GameSystem, type Row } from '../engine/cartridge/systems.ts'
import { blend, coverColors, ratio } from './identity.ts'
import type { Project } from '../types'

export const roles = ['background', 'surface', 'ink', 'accent', 'highlight'] as const
export type Role = (typeof roles)[number]
export type GamePalette = Record<Role, string>
export const names: GamePalette = {
  background: 'Background',
  surface: 'Surface',
  ink: 'Text',
  accent: 'Accent',
  highlight: 'Highlight',
}
export const isColor = (s: string) => /^#[a-f0-9]{6}$/i.test(s)
export const samePalette = (a?: GamePalette, b?: GamePalette) =>
  roles.every((role) => a?.[role]?.toLowerCase() === b?.[role]?.toLowerCase())
export const paletteText = (colors: GamePalette) => roles.map((r) => names[r] + ' ' + colors[r]).join(' · ')

// Keep all five sampled colors when possible. Suggest an accent by saturation
// and reserve the most separated pair for the background and text.
export function suggestPalette(input: string[], base = '#f45f40'): GamePalette {
  const colors = [...new Set(input.map((s) => s.toLowerCase()).filter(isColor))]
  const accent = coverColors(colors)?.accent ?? base
  const sorted = colors.sort((a, b) => ratio(a, '#000000') - ratio(b, '#000000'))
  const background = sorted.length >= 3 ? sorted[0] : blend('#0f1722', accent, 0.1)
  const ink = sorted.length >= 3 ? sorted[sorted.length - 1] : '#fff9ed'
  const remaining = sorted.filter((s) => s !== background && s !== ink)
  const active = coverColors(remaining)?.accent ?? accent
  const others = remaining.filter((s) => s !== active)
  const highlight = others.pop() ?? '#ffdb75'
  const surface = others.shift() ?? blend(background, ink, 0.12)
  return { background, surface, ink, accent: active, highlight }
}

export type ColorCell = { id: string; label: string; color: string; field: string }
export type Assignment = Partial<Record<string, Role>>
export function colorCells(system: GameSystem): ColorCell[] {
  if (system.kind === 'grid') return []
  const fields = system.fields.filter((f) => f.type === 'color')
  const rows = system.kind === 'fields' ? [system.value] : system.value
  return rows.flatMap((row, i) => {
    if (system.kind === 'stage' && String(row.shape).startsWith('art')) return []
    const name =
      row.name ||
      row.label ||
      row.title ||
      row.id ||
      system.fields.map((f) => f.type === 'text' && row[f.key]).find(Boolean)
    const prefix = system.kind === 'fields' ? '' : (name || 'Row ' + (i + 1)) + ' · '
    return fields.map((f) => ({
      id: i + ':' + f.key,
      label: prefix + f.label,
      color: String(row[f.key]).toLowerCase(),
      field: f.key,
    }))
  })
}

// Assign from the original values so swaps never cascade. A grid's legend
// describes an editor, not a set of color fields consumed by the game.
export function recolor(system: GameSystem, palette: GamePalette, mapping: Assignment): GameSystem {
  if (system.kind === 'grid') return system
  function paint(row: Row, i: number) {
    const next = { ...row }
    if (system.kind === 'grid') return next
    for (const f of system.fields) {
      const role = mapping[i + ':' + f.key]
      if (f.type === 'color' && role && palette[role] !== String(row[f.key]).toLowerCase())
        next[f.key] = palette[role]
    }
    return next
  }
  return reviseSystem(system, system.kind === 'fields' ? paint(system.value, 0) : system.value.map(paint))
}

export function starterColors(game: Project['game']): GameSystem {
  return {
    key: 'starterColors',
    title: 'Starter colors',
    kind: 'fields',
    fields: [
      { key: 'sky', label: 'Sky', type: 'color' },
      { key: 'accent', label: 'Accent', type: 'color' },
    ],
    value: { sky: game.sky, accent: game.accent },
  }
}

export function colorRequest(palette: GamePalette, concept: boolean) {
  return [
    concept
      ? 'Make a first playable version of this project with the following art direction.'
      : 'Apply the following art direction to the current game. Preserve its controls, mechanics, systems, progress rules and assets.',
    'Use this game palette throughout the scene and UI. Maintain readable text and distinct interactive objects.',
    ...roles.map((key) => key + ' (' + names[key] + ') = ' + palette[key]),
    'Reuse existing editable color fields. If there is room, expose missing colors as a fields system called gamePalette with color fields named by those keys, then use i.data.gamePalette for drawing. Keep any existing field keys and avoid duplicate systems.',
  ].join('\n')
}
