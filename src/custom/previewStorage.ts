import { createStore, del, get, keys, set } from 'idb-keyval'
import { uid } from '../model'
import { retention, selectionTime, validPointer } from './staging'
import type { Preview } from './previews'

const key = 'ml-studio-previews-v1'
const inlineLimit = 512 * 1024
type Draft = NonNullable<Preview['draft']>
type State = 'saving' | 'stored' | 'failed'
type Stored = { ref: string; state: State }
export type Snapshot = Pick<
  Preview,
  | 'projectId'
  | 'toolId'
  | 'base'
  | 'prompt'
  | 'proposal'
  | 'draft'
  | 'broken'
  | 'mission'
  | 'plans'
  | 'task'
  | 'repair'
  | 'paths'
  | 'canvas'
>
const files = new Map<Draft, Stored>()
let store: ReturnType<typeof createStore> | undefined
const db = () => (store ??= createStore('ml-preview-media-v1', 'drafts'))

// Never copy an attachment, in-flight request or retry into draft recovery.
// A small session entry points only this tab back to each large draft.
function snapshot(row: Preview): Snapshot {
  const { projectId, toolId, base, prompt, proposal, draft, broken, mission, plans, task, repair, paths, canvas } =
    row
  return { projectId, toolId, base, prompt, proposal, draft, broken, mission, plans, task, repair, paths, canvas }
}
function large(row: Snapshot) {
  const draft = row.draft!
  const pieces = [
    row.base,
    draft.code,
    ...(draft.modules || []).map((m) => m.code),
    ...(draft.assets || []).map((a) => a.image),
    ...(draft.models || []).map((m) => m.geometry),
    ...(draft.sounds || []).map((s) => s.audio),
  ]
  return pieces.reduce((n, v) => n + v.length, 0) > inlineLimit
}
async function expire() {
  try {
    const cutoff = Date.now() - retention
    for (const id of await keys(db()))
      if (typeof id === 'string' && selectionTime(id) < cutoff) await del(id, db())
  } catch {}
}
async function drop(ref: string) {
  try {
    await del(ref, db())
  } catch {}
}
async function persist(data: Snapshot, entry: Stored, settled: () => void) {
  try {
    await Promise.resolve()
    await set(entry.ref, data, db())
    entry.state = 'stored'
  } catch {
    entry.state = 'failed'
  }
  if (files.get(data.draft!) === entry) settled()
  else if (entry.state === 'stored') void drop(entry.ref)
}
export async function loadPreviews(decode: (row: Snapshot) => Preview | undefined) {
  const list: Preview[] = []
  let lost = 0
  void expire()
  const keep: unknown[] = []
  try {
    const records = JSON.parse(sessionStorage.getItem(key) || '[]')
    if (!Array.isArray(records)) {
      sessionStorage.removeItem(key)
      return { list, lost: 1 }
    }
    for (const value of records) {
      try {
        const ref = value?.ref
        if (ref !== undefined && (typeof ref !== 'string' || !validPointer(ref))) {
          lost++
          continue
        }
        let data: Snapshot | undefined
        if (ref) {
          try {
            data = await get<Snapshot>(ref, db())
          } catch {
            // An unavailable database may be readable on the next attempt.
            lost++
            keep.push(value)
            continue
          }
        } else data = value
        if (!data || data.projectId !== value.projectId || data.toolId !== value.toolId) {
          lost++
          continue
        }
        const row = decode({ ...data, broken: value.broken === true })
        if (!row?.draft || list.some((p) => p.projectId === row.projectId && p.toolId === row.toolId)) {
          lost++
          continue
        }
        if (ref) files.set(row.draft, { ref, state: 'stored' })
        if (typeof value.handoff === 'string') row.handoff = value.handoff
        list.push(row)
        keep.push(value)
      } catch {
        lost++
      }
    }
    if (keep.length !== records.length) {
      if (keep.length) sessionStorage.setItem(key, JSON.stringify(keep))
      else sessionStorage.removeItem(key)
    }
  } catch (error) {
    if (error instanceof SyntaxError) {
      lost++
      try {
        sessionStorage.removeItem(key)
      } catch {}
    }
  }
  return { list, lost }
}

export function savePreviews(next: Preview[], settled: () => void) {
  const active = new Set<Draft>()
  const unavailable = new Set<Preview>()
  const saved: { row: Preview; value: string }[] = []
  for (const row of next) {
    // Keep the last usable preview while a replacement is being prepared.
    // Only a matching durable job can take over after an interrupted handoff.
    const source = row.holding || row
    if (!source.draft || source.background) continue
    active.add(source.draft)
    const data = snapshot(source)
    let entry = files.get(source.draft)
    if (!entry && large(data)) {
      entry = { ref: Date.now() + '/' + uid(), state: 'saving' }
      files.set(source.draft, entry)
      void persist(data, entry, settled)
    }
    if (entry?.state === 'failed') {
      unavailable.add(row)
      continue
    }
    const handoff = row.background?.record.id
    const inline = entry
      ? { projectId: source.projectId, toolId: source.toolId, broken: source.broken, ref: entry.ref, handoff }
      : { ...data, handoff }
    saved.push({ row, value: JSON.stringify(inline) })
  }
  // Reserve room for the other projects when the tab quota is nearly full.
  saved.sort((a, b) => a.value.length - b.value.length)
  while (saved.length) {
    try {
      sessionStorage.setItem(key, '[' + saved.map((item) => item.value).join(',') + ']')
      break
    } catch {
      unavailable.add(saved.pop()!.row)
    }
  }
  if (!saved.length)
    try {
      sessionStorage.removeItem(key)
    } catch {}
  for (const [draft, entry] of files)
    if (!active.has(draft)) {
      files.delete(draft)
      if (entry.state === 'stored') void drop(entry.ref)
    }
  return next.map((row) => {
    if (row.background) return row
    const volatile = unavailable.has(row)
    const saving = !!row.draft && files.get(row.draft)?.state === 'saving'
    if (!!row.volatile === volatile && !!row.saving === saving) return row
    return { ...row, volatile, saving }
  })
}
