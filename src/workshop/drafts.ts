import { readSystems, reviseSystem, sameSchema, type GameSystem, type Row } from '../engine/cartridge/systems.ts'
import { stable } from '../workspaces/recovery.ts'
import { displayValue } from './systems.ts'

export type DraftReview = {
  base: GameSystem
  draft: GameSystem
  combined?: GameSystem
  savedFirst?: GameSystem
  conflicts: string[]
  canReplace?: boolean
}
export type Recovered = { value?: GameSystem; review?: DraftReview }
export const storageKeyFor = (project: string, game: string, system: string) =>
  'ml-system-v1/' + project + '/' + game + '/' + system

const equal = (a: unknown, b: unknown) => stable(a) === stable(b)
const identity = (r: Row) => {
  for (const name of ['id', 'beat', 'key', 'name', 'label', 'title']) {
    if (typeof r[name] === 'number' || (typeof r[name] === 'string' && r[name].trim()))
      return JSON.stringify([name, r[name]])
  }
}
const unique = (keys: (string | undefined)[]) => keys.every(Boolean) && new Set(keys).size === keys.length

// A changed table can move or add rows on one side. Read the other side by
// stable identity and decline ambiguous matches instead of guessing by index.
export function mergeValues(
  base: GameSystem,
  live: GameSystem,
  draft: GameSystem,
  decide: (label: string, old: Row[string], mine: Row[string], now: Row[string]) => Row[string],
) {
  if (!sameSchema(base, live) || !sameSchema(base, draft)) return
  if (base.kind === 'grid' && draft.kind === 'grid' && live.kind === 'grid') {
    const prior = base.value,
      own = draft.value
    return live.value.map((line, y) =>
      [...line]
        .map((ch, x) => decide('Row ' + (y + 1) + ', column ' + (x + 1), prior[y][x], own[y][x], ch))
        .join(''),
    )
  }
  if (base.kind === 'grid' || draft.kind === 'grid' || live.kind === 'grid') return
  const fields = live.fields
  const row = (old: Row, mine: Row, now: Row, label: string) => {
    const next = { ...now }
    for (const f of fields) next[f.key] = decide(label + f.label, old[f.key], mine[f.key], now[f.key])
    if (live.kind === 'stage' || live.kind === 'scene') {
      const motion = decide(label + 'Motion', old.motion ?? '', mine.motion ?? '', now.motion ?? '')
      if (typeof motion === 'object') next.motion = motion
      else delete next.motion
    }
    return next
  }
  if (base.kind === 'fields' && draft.kind === 'fields' && live.kind === 'fields')
    return row(base.value, draft.value, live.value, '')
  if (base.kind === 'fields' || draft.kind === 'fields' || live.kind === 'fields') return
  const ids = base.value.map(identity),
    latest = live.value.map(identity)
  if (!unique(ids) || !unique(latest) || !equal(ids, draft.value.map(identity))) return
  const next = [...live.value]
  for (const [i, old] of base.value.entries()) {
    if (equal(old, draft.value[i])) continue
    const at = latest.indexOf(ids[i])
    if (at < 0) return
    const current = next[at]
    next[at] = row(
      old,
      draft.value[i],
      current,
      String(current.label || current.name || current.title || 'Row ' + (at + 1)) + ' · ',
    )
  }
  return next
}

// Merge only changes the director actually made. Never interpret an old
// position in a sorted table as the identity of the object currently there.
export function recoverDraft(live: GameSystem, source: unknown): Recovered {
  if (!source || typeof source !== 'object' || !('base' in source) || !('value' in source)) return {}
  const base = readSystems([source.base])?.[0]
  if (!base || base.key !== live.key) return {}
  let draft: GameSystem
  try {
    draft = reviseSystem(base, source.value)
  } catch {
    return {}
  }
  if (equal(draft.value, base.value)) return {}
  const review: DraftReview = { base, draft, conflicts: [] }
  if (!sameSchema(base, live)) return { review }
  if (equal(draft.value, live.value)) return {}
  if (equal(base.value, live.value)) return { value: reviseSystem(live, draft.value) }
  review.canReplace = true
  function merge(keepSaved: boolean) {
    function cell(what: string, old: Row[string], mine: Row[string], now: Row[string]) {
      if (equal(mine, old) || equal(mine, now)) return now
      if (equal(now, old)) return mine
      if (!keepSaved)
        review.conflicts.push(what + ' · Saved ' + displayValue(now) + ' · Yours ' + displayValue(mine))
      return keepSaved ? now : mine
    }
    return mergeValues(base!, live, draft, cell)
  }
  const value = merge(false)
  if (!value) {
    review.conflicts = []
    return { review }
  }
  if (equal(value, live.value)) return {}
  try {
    const combined = reviseSystem(live, value)
    if (review.conflicts.length) review.savedFirst = reviseSystem(live, merge(true))
    review.combined = combined
  } catch {
    // Two valid edits can remove a state while adding a transition to it.
    // Keep each valid draft available for explicit recovery.
    review.conflicts = []
  }
  return { review }
}

export function storedDraft(key: string, system: GameSystem): Recovered {
  try {
    return recoverDraft(system, JSON.parse(sessionStorage.getItem(key) || 'null'))
  } catch {
    return {}
  }
}
