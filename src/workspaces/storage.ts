import { get, set } from 'idb-keyval'
import { portableStudio } from '../ai'
import { uid, windward } from '../model'
import type { Project } from '../types'
import type { Catalog, Loaded, Workspace, WorkspaceRequest } from './types'

export type Studio = {
  projects: Project[]
  id: string
  profile: { name: string; initials: string }
  versions?: { project: Project; label: string; time: number }[]
  // Only clean cache entries can be replaced by a newer disk revision on startup.
  synced?: Record<string, string>
}

const storageKey = 'ml-studio-v1'
export function fresh(): Studio {
  return { projects: [windward()], id: 'windward', profile: { name: 'Studio director', initials: 'SD' } }
}

async function request<T>(input?: WorkspaceRequest): Promise<T> {
  const response = await fetch('/api/studio/workspaces', {
    method: input ? 'POST' : 'GET',
    headers: { 'X-MunkyLabs': 'studio', 'Content-Type': 'application/json' },
    body: input && JSON.stringify(input),
    cache: 'no-store',
    signal: AbortSignal.timeout(input ? 60000 : 8000),
  })
  const result = await response.json().catch(() => null)
  if (!input && (response.status === 403 || response.status === 404 || !result)) return { disabled: true } as T
  if (!response.ok || !result || (result.disabled && input))
    throw new Error(result?.error || 'The workspace server is unavailable.')
  return result
}

export function previewFile(workspace: Workspace, file: string) {
  return request<{ text: string; truncated: boolean }>({
    action: 'preview',
    id: workspace.id,
    revision: workspace.revision,
    file,
  })
}

export class StudioStorage {
  disk = false
  warning = ''
  library = new Map<string, Workspace>()
  private clean = new Map<string, Project>()
  private queue = Promise.resolve()
  private latest?: Studio
  private fallback?: Studio
  private cacheFailed = false

  async start() {
    let cached: Studio | undefined
    try {
      cached = await get<Studio>(storageKey)
      this.fallback = cached
    } catch {
      this.cacheFailed = true
    }
    if (portableStudio) return cached || fresh()
    let catalog
    try {
      catalog = await request<Catalog & { disabled?: boolean }>()
      if (catalog.disabled) return cached || fresh()
      this.disk = true
    } catch {
      this.warning = 'Disk unavailable. Working from this browser until you reload.'
      return cached || fresh()
    }
    const projects: Project[] = []
    let selected = cached?.id
    const versions = [...(cached?.versions || [])]
    let unreadable = catalog.unreadable
    for (const w of catalog.projects) this.library.set(w.id, w)
    // Load just the active game. Other workspace assets and versions stay on disk until opened.
    const active = catalog.projects.filter((w) => !w.archived)
    const requested = active.find((w) => w.id === selected) || active[0]
    if (requested) {
      try {
        const loaded = await request<Loaded>({ action: 'load', id: requested.id })
        projects.push(loaded.project)
        this.remember(loaded)
      } catch {
        unreadable++
      }
    }
    for (const original of cached?.projects || []) {
      const id = original.id
      const workspace = this.library.get(id)
      if (cached?.synced?.[id] && workspace && (id !== requested?.id || this.clean.has(id))) continue
      let project = original
      if (workspace || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)) {
        // Preserve unsynced browser edits as an independent project, never overwrite another session.
        const copyId = uid()
        const name = original.name + ' · Browser copy'
        project = { ...original, name, id: copyId, game: { ...original.game, title: name } }
        for (const v of versions) if (v.project.id === id) v.project = { ...v.project, id: copyId }
        if (selected === id) selected = copyId
        this.warning = 'Recovered browser changes as a separate project.'
      }
      projects.push(project)
    }
    if (unreadable) this.warning = 'Some workspaces could not be read. Their files were left intact.'
    if (!projects.length) {
      const sample = windward()
      if (this.library.has(sample.id) || unreadable) sample.id = uid()
      projects.push(sample)
    }
    return {
      projects,
      id: projects.some((p) => p.id === selected) ? selected! : projects[0].id,
      profile: cached?.profile || { name: 'Studio director', initials: 'SD' },
      versions,
    }
  }

  private remember(loaded: Loaded) {
    this.clean.set(loaded.project.id, loaded.project)
    this.library.set(loaded.workspace.id, loaded.workspace)
  }

  private async cache(studio: Studio) {
    if (this.cacheFailed) return
    const synced: Record<string, string> = {}
    for (const p of studio.projects) {
      if (this.clean.get(p.id) === p) synced[p.id] = this.library.get(p.id)!.revision
      else if (
        !this.disk &&
        this.fallback?.synced?.[p.id] &&
        this.fallback.projects.includes(p) &&
        this.fallback.versions === studio.versions
      )
        synced[p.id] = this.fallback.synced[p.id]
    }
    const versions = studio.versions?.filter((v) => !this.hasVersion(v.project.id, v.time))
    try {
      const projects = this.disk
        ? studio.projects.filter((p) => p.id === studio.id || !synced[p.id])
        : studio.projects
      await set(storageKey, { ...studio, projects, synced, versions })
    } catch {
      this.cacheFailed = true
    }
  }

  hasVersion(id: string, time: number) {
    return !!this.library.get(id)?.versions.some((v) => v.time === time)
  }

  private serial<T>(task: () => Promise<T>) {
    const pending = this.queue.then(task)
    this.queue = pending.then(
      () => {},
      () => {},
    )
    return pending
  }

  persist(studio: Studio) {
    this.latest = studio
    // Cache immediately, including any edits made while an earlier disk save is in flight.
    const cached = this.cache(studio)
    return this.serial(async () => {
      await cached
      if (this.latest !== studio) return
      if (!this.disk) {
        if (this.cacheFailed) throw Error('Browser storage unavailable. Export a backup before leaving.')
        return
      }
      let problem: Error | undefined
      for (const project of studio.projects) {
        try {
          const id = project.id
          if (this.clean.get(id) !== project) {
            const revision = this.library.get(id)?.revision ?? null
            const workspace = await request<Workspace>({ action: 'save', id, project, revision })
            this.remember({ project, workspace })
          }
          for (const v of studio.versions || []) {
            if (v.project.id !== id || this.hasVersion(id, v.time)) continue
            const workspace = await request<Workspace>({
              action: 'saveVersion',
              id,
              revision: this.library.get(id)!.revision,
              project: v.project,
              label: v.label,
              time: v.time,
            })
            this.library.set(id, workspace)
          }
        } catch (e) {
          const message = (e as Error).message
          if (project.id === studio.id) problem = new Error(message)
          else this.warning = 'Could not save ' + project.name + '. ' + message
        }
      }
      if (this.latest === studio) await this.cache(studio)
      if (problem) throw problem
      if (this.cacheFailed) this.warning = 'Saved on disk. Browser backup is unavailable.'
    })
  }

  restore(id: string, version: string) {
    return this.serial(async () => {
      const revision = this.library.get(id)!.revision
      const restored = await request<Loaded>({ action: 'restore', id, version, revision })
      this.remember(restored)
      return restored.project
    })
  }

  load(id: string, version?: string) {
    return this.serial(async () => {
      const loaded = await request<Loaded>({ action: 'load', id, version })
      if (!version) this.remember(loaded)
      return loaded.project
    })
  }

  manage(id: string, action: 'archive' | 'unarchive' | 'removeVersion', version?: string) {
    return this.serial(async () => {
      const revision = this.library.get(id)?.revision
      if (!revision) throw Error('Save the project first.')
      const workspace = await request<Workspace>(
        action === 'removeVersion' ? { action, id, revision, version: version! } : { action, id, revision },
      )
      this.library.set(id, workspace)
      if (action === 'archive') this.clean.delete(id)
    })
  }
}
