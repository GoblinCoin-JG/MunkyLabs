import { stable } from '../engine/signature.ts'
import type { Project } from '../types'
import type { Studio } from './storage'

export type BrowserVersion = NonNullable<Studio['versions']>[number]
export type BrowserConflict = { base?: Project; removed: boolean }
export type BrowserConflicts = Map<string, BrowserConflict>
export const storageKey = 'ml-studio-v1'

export function sameSnapshot(a?: Project, b?: Project) {
  return a === b || (!!a && !!b && stable(a) === stable(b))
}

function sameKey(a: BrowserVersion, b: BrowserVersion) {
  return a.time === b.time && a.project.id === b.project.id && a.label === b.label
}
function hasVersion(versions: BrowserVersion[], entry: BrowserVersion) {
  return versions.some((v) => v === entry || (sameKey(v, entry) && sameSnapshot(v.project, entry.project)))
}
export function addVersions(versions: BrowserVersion[], entries: BrowserVersion[]) {
  const result = [...versions]
  for (const entry of entries) {
    let candidate = entry
    while (true) {
      const previous = result.find((v) => sameKey(v, candidate))
      if (!previous) {
        result.push(candidate)
        break
      }
      if (sameSnapshot(previous.project, entry.project)) break
      if (!Number.isSafeInteger(candidate.time)) throw Error('Invalid version time.')
      candidate = { ...candidate, time: candidate.time >= 8640000000000000 ? 0 : candidate.time + 1 }
    }
  }
  return result.sort((a, b) => b.time - a.time)
}

// The server edition can temporarily fall back to this browser. Retain the
// original disk revision for a later three-way review when it reconnects.
export function setHead(studio: Studio, next: Project) {
  const id = next.id
  const previous = studio.projects.find((p) => p.id === id)
  const synced = { ...studio.synced }
  const basedOn = { ...studio.basedOn }
  const ancestors = { ...studio.ancestors }
  if (previous && synced[id]) {
    basedOn[id] = synced[id]
    ancestors[id] = previous
  }
  delete synced[id]
  return {
    ...studio,
    synced,
    basedOn,
    ancestors,
    projects: previous ? studio.projects.map((p) => (p.id === id ? next : p)) : [...studio.projects, next],
  }
}

export function withoutBrowserProject(studio: Studio, id: string): Studio {
  const { [id]: sync, ...synced } = studio.synced || {}
  const { [id]: base, ...basedOn } = studio.basedOn || {}
  const { [id]: prior, ...ancestors } = studio.ancestors || {}
  const projects = studio.projects.filter((p) => p.id !== id)
  return {
    ...studio,
    projects,
    synced,
    basedOn,
    ancestors,
    id: studio.id === id ? projects[0]?.id || '' : studio.id,
    versions: studio.versions?.filter((v) => v.project.id !== id),
  }
}

// Run synchronously inside one read/write transaction. Only this tab's
// changes are instructions. An absent project in a stale window is not a
// deletion. Explicit deletion is a separate checked operation.
export function browserChanges(before: Studio, tab: Studio, shared: Studio, held: BrowserConflicts) {
  const conflicts: BrowserConflicts = new Map()
  let saved: Studio = {
    ...shared,
    demoOpened: shared.demoOpened || tab.demoOpened,
    profile: before.profile === tab.profile ? shared.profile : tab.profile,
  }
  const old = before.versions || []
  const local = tab.versions || []
  const added = old === local ? [] : local.filter((v) => !hasVersion(old, v))
  const previous = new Map(before.projects.map((p) => [p.id, p]))
  const current = new Map(shared.projects.map((p) => [p.id, p]))
  for (const project of tab.projects) {
    const id = project.id
    const base = held.has(id) ? held.get(id)?.base : previous.get(id)
    const existing = current.get(id)
    if (base === project && !held.has(id) && (existing || !added.some((v) => v.project.id === id))) continue
    if (sameSnapshot(existing, project)) continue
    if (!sameSnapshot(base, existing)) {
      // A collision on first creation has no shared ancestor.
      conflicts.set(id, { base, removed: !existing })
      continue
    }
    saved = setHead(saved, project)
  }
  if (old !== local && (old.length || local.length)) {
    const remove = old.filter((v) => !hasVersion(local, v))
    const add = added.filter((v) => saved.projects.some((p) => p.id === v.project.id))
    saved.versions = addVersions(
      (shared.versions || []).filter((v) => !hasVersion(remove, v)),
      add,
    )
  }
  if (saved.projects.some((p) => p.id === tab.id)) saved.id = tab.id
  return { saved, conflicts }
}
