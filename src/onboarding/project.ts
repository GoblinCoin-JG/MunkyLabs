import { createConcept, note, section, uid } from '../model.ts'
import type { Project } from '../types.ts'
import { themes, suggestTheme, type Scenery } from '../art/scenes.ts'
import { nameKey, readBlueprint, readPitches, type Pitch, type Blueprint } from './brief.ts'

export type Look = { accent: string; board: string; font: string; scene: Scenery }
export type Page = 'idea' | 'explore' | 'review'
export type Draft = {
  page: Page
  name: string
  brief: string
  preferences: string
  pitches?: Pitch[]
  source?: 'local' | 'Codex' | 'OpenAI'
  selected?: Pitch
  look?: Look
  plan?: Blueprint
  omit: string[]
  feedback: string
}
export function empty(): Draft {
  return { name: '', brief: '', page: 'idea', preferences: '', omit: [], feedback: '' }
}
export function appearance(d: Draft): Look {
  return (
    d.look || themes.find((t) => t.scene === (d.plan || d.selected)?.scene) || suggestTheme(d.name + ' ' + d.brief)
  )
}

export function projectFrom(d: Draft, title: string, mode?: Project['mode']): Project {
  const look = appearance(d)
  const plan = d.plan
  const brief = d.brief.trim()
  const p = createConcept(title, plan?.premise || brief, look.accent, look.board, mode)
  p.font = look.font
  p.backdrop = look.scene
  const preferences = d.selected && d.preferences.trim()
  if (!plan) {
    if (preferences) p.sections.push(section('Creative preferences', preferences))
    return p
  }
  const notes = [
    ['Creative vision', plan.premise],
    ['Core loop', plan.loop],
    ['Game feel', plan.feel],
    ['Visual identity', plan.art],
  ]
  p.cards = notes.map(([label, body], i) => ({
    ...note(label, body, (i % 2) * 320, Math.floor(i / 2) * 292),
    color: ['#ffefad', '#c9e7f4', '#d7ecd3', '#eadcfb'][i],
  }))
  p.sections = p.cards.map((c) => ({ ...section(c.title, c.text!), cardIds: [c.id] }))
  if (brief !== plan.premise) p.sections.push(section('Original brief', brief))
  if (preferences) p.sections.push(section('Creative preferences', preferences))
  p.artNotes = plan.art
  const editors = plan.editors.filter((e) => !d.omit.includes(e.key))
  if (editors.length) p.editorPlans = editors
  const loop = p.sections[1]
  p.tasks = [
    {
      ...plan.first,
      id: uid(),
      phase: 'Planned',
      links: [{ key: 'section/' + loop.id, label: loop.title }],
      after: [],
    },
  ]
  return p
}

export function freeName(name: string, names: string[]) {
  const used = new Set(names.map(nameKey))
  const root = name.trim() || 'Untitled project'
  if (!used.has(nameKey(root))) return root
  for (let n = 2; ; n++) {
    const suffix = ' ' + n
    const next = root.slice(0, 85 - suffix.length).trimEnd() + suffix
    if (!used.has(nameKey(next))) return next
  }
}

// A draft lives in this tab, outside the project library. Never send it on resume.
export const draftKey = 'ml-new-project-v1'
export function restoreDraft(): Draft | undefined {
  try {
    const d = JSON.parse(sessionStorage.getItem(draftKey) || 'null')
    if (!d || !['idea', 'explore', 'review'].includes(d.page)) return
    const sizes = { name: 85, brief: 4000, preferences: 1200, feedback: 1400 }
    for (const [k, n] of Object.entries(sizes))
      if (typeof d[k] !== 'string' || d[k].length > n || d[k].includes('\0')) return
    const pitches = readPitches(d.pitches)
    const selected = pitches?.find((p) => p.name === d.selected?.name)
    const plan = readBlueprint(d.plan)
    if (d.page === 'review' && !plan) return
    const style = d.look
    const color = (v: unknown) => typeof v === 'string' && /^#[a-f0-9]{6}$/i.test(v)
    const look =
      style &&
      themes.some((t) => t.scene === style.scene) &&
      color(style.accent) &&
      color(style.board) &&
      ['Georgia', 'Inter'].includes(style.font)
        ? { accent: style.accent, board: style.board, font: style.font, scene: style.scene }
        : undefined
    return {
      name: d.name,
      brief: d.brief,
      preferences: d.preferences,
      page: d.page,
      feedback: d.feedback,
      plan,
      selected,
      pitches,
      source: ['Codex', 'OpenAI', 'local'].includes(d.source) ? d.source : undefined,
      look,
      omit: plan?.editors.filter((e) => Array.isArray(d.omit) && d.omit.includes(e.key)).map((e) => e.key) || [],
    }
  } catch {
    return
  }
}
