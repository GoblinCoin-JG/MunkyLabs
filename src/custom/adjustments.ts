import { systemVersion } from '../book/watch.ts'
import { reviseEditor, editableExtras, type GameSystem, type EditorLink } from '../engine/cartridge/systems.ts'
import { logicVersion, type Build } from '../workshop/systems.ts'

export type Adjustments = { controls: Record<string, number>; proposal?: GameSystem; extras?: GameSystem[] }

// Keep saved versions and Codex passes separate. A proposed edit only makes
// sense with the same game data, tool inputs, logic and starting controls.
export function adjustmentKey(project: string, source: Build, preview: boolean) {
  const version = systemVersion({
    logic: logicVersion(source),
    systems: source.systems || [],
    editor: source.editor || null,
  })
  return 'ml-adjustments-v1/' + JSON.stringify([project, source.kind, source.id, preview, version])
}

export function changedValues(original: EditorLink, primary: GameSystem, extra: GameSystem[]) {
  const extras = extra.filter(
    (s) => JSON.stringify(original.inputs?.find((e) => s.key === e.key)?.value) !== JSON.stringify(s.value),
  )
  const changed = extras.length || JSON.stringify(primary.value) !== JSON.stringify(original.system.value)
  return { proposal: changed ? primary : undefined, extras: extras.length ? extras : undefined }
}
export function readAdjustments(source: Build, json: string, preview: boolean): Adjustments | undefined {
  try {
    if (json.length > 150000) return
    const raw = JSON.parse(json)
    if (!raw?.controls || typeof raw.controls !== 'object' || Array.isArray(raw.controls)) return
    const controls: Record<string, number> = {}
    for (const [key, value] of Object.entries(raw.controls)) {
      const field = source.controls.find((c) => c.key === key)
      if (!field || typeof value !== 'number' || !Number.isFinite(value) || value < field.min || value > field.max)
        return
      const steps = (value - field.min) / field.step
      if (
        value !== field.max &&
        Math.abs(Math.round(steps) - steps) > Math.max(1e-6, Math.abs(steps) * Number.EPSILON * 4)
      )
        return
      if (value !== field.value) controls[key] = value
    }
    if (raw.value !== undefined || raw.extras !== undefined) {
      if (
        preview ||
        source.kind !== 'tool' ||
        !source.editor ||
        raw.value === undefined ||
        (raw.extras !== undefined && !Array.isArray(raw.extras))
      )
        return
      const revised = reviseEditor(source.editor, [
        { key: source.editor.system.key, value: raw.value },
        ...(raw.extras ?? []),
      ])
      const changes = changedValues(source.editor, revised.system, editableExtras(revised))
      if (changes.proposal) return { controls, ...changes }
    }
    if (Object.keys(controls).length) return { controls }
  } catch {}
}
