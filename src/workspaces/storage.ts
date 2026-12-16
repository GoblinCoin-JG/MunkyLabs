import { removeBrowser, readBrowser, writeBrowser } from './browserStorage'
import { confirmWrite, type Unconfirmed } from './confirmWrite'
import { BrowserLibrary } from './browserLibrary'
import { storageKey, type BrowserConflict, type BrowserVersion } from './browserChanges'
import { pendingKey, readEdit, releaseEdit, type PendingEdit } from './browserEdits'
import { portableStudio } from '../ai'
import { uid } from '../model'
import { copyName, isDemo, originalName, sameProject, sameRecovery, untouchedDemo } from './recovery'
import type { Project } from '../types'
import type { Catalog, FileReport, Loaded, Workspace, WorkspaceRequest } from './types'

export type HistoryWrite = { name: string; done: number; total: number }

export type Studio = {
  projects: Project[]
  id: string
  profile: { name: string; initials: string }
  versions?: { project: Project; label: string; time: number }[]
  // Only clean cache entries can be replaced by a newer disk revision on startup.
  synced?: Record<string, string>
  // Disk revision from which a pending edit was made.
  basedOn?: Record<string, string>
  // A pending save can be reconciled after a reload only with its real base.
  ancestors?: Record<string, Project>
  demoOpened?: boolean
  // Present only in a tab's private recovery record.
  browserConflicts?: Record<string, BrowserConflict>
}

const diskWarning = 'Some workspaces could not be read. Their files were left intact.'
const conflictNotice = 'This workspace changed on disk. Review both versions in Project files.'
class SaveError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function unreadable(error: unknown) {
  return error instanceof SaveError && error.status === 422
}

// A second tab can replace the shared recent-project cache. A tab in conflict
// also holds a private recovery record until its edits have been resolved.
async function recoverTab(shared?: Studio) {
  let key: string | null
  try {
    key = sessionStorage.getItem(pendingKey)
  } catch {
    return shared
  }
  if (!key?.startsWith(pendingKey + '/')) return shared
  const local = await readBrowser<Studio>(key)
  if (!local?.projects.length) return shared
  const ids = new Set(local.projects.map((p) => p.id))
  return {
    ...shared,
    ...local,
    projects: [...local.projects, ...(shared?.projects || []).filter((p) => !ids.has(p.id))],
    versions: [
      ...(local.versions || []),
      ...(shared?.versions || []).filter((v) =>
        local.browserConflicts ? !local.browserConflicts[v.project.id]?.removed : !ids.has(v.project.id),
      ),
    ],
    synced: Object.fromEntries(Object.entries(shared?.synced || {}).filter(([id]) => !ids.has(id))),
    ancestors: { ...shared?.ancestors, ...local.ancestors },
    basedOn: { ...shared?.basedOn, ...local.basedOn },
  }
}
function protectTab(studio: Studio, ids: Set<string>) {
  let key: string | null
  try {
    key = sessionStorage.getItem(pendingKey)
    if (key && !key.startsWith(pendingKey + '/')) key = null
    if (!ids.size) {
      if (!key) return
      sessionStorage.removeItem(pendingKey)
      return removeBrowser(key)
    }
    if (!key) {
      key = pendingKey + '/' + uid()
      sessionStorage.setItem(pendingKey, key)
    }
  } catch (error) {
    if (ids.size) throw error
    return
  }
  const projects = studio.projects.filter((p) => ids.has(p.id))
  return writeBrowser(key, {
    ...studio,
    reviewTicket: uid(),
    reviewTime: Date.now(),
    id: projects.some((p) => p.id === studio.id) ? studio.id : projects[0]?.id,
    projects,
    versions: studio.versions?.filter((v) => ids.has(v.project.id)),
    synced: {},
    ancestors: Object.fromEntries(Object.entries(studio.ancestors || {}).filter(([id]) => ids.has(id))),
    basedOn: Object.fromEntries(Object.entries(studio.basedOn || {}).filter(([id]) => ids.has(id))),
  })
}
export function fresh(): Studio {
  return { projects: [], id: '', profile: { name: 'Studio director', initials: 'SD' } }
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
    throw new SaveError(response.status, result?.error || 'The workspace server is unavailable.')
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
  private blocked = new Set<string>()
  private unconfirmed = new Map<string, Unconfirmed>()
  private broken = new Set<string>()
  private clean = new Map<string, Project>()
  private conflicts = new Map<string, { base: Project; revision: string }>()
  private queue = Promise.resolve()
  private latest?: Studio
  private fallback?: Studio
  private cacheFailed = false
  private readFailed = false
  private browser = new BrowserLibrary()

  async start() {
    let cached: Studio | undefined
    try {
      cached = await readBrowser<Studio>(storageKey)
      cached = await recoverTab(cached)
      this.fallback = cached
    } catch {
      this.readFailed = this.cacheFailed = true
      this.warning = 'Could not read browser storage. Keep a backup of any changes.'
    }
    if (cached && !cached.demoOpened) {
      const projects: Project[] = []
      for (const p of cached.projects) {
        if (cached.versions?.some((v) => v.project.id === p.id) || !(await untouchedDemo(p))) projects.push(p)
        else this.browser.ignored.push(p)
      }
      cached = {
        ...cached,
        projects,
        id: projects.some((p) => p.id === cached!.id) ? cached.id : projects[0]?.id || '',
      }
    }
    if (cached) this.browser.start(cached)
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
    const projects = new Map<string, Project>()
    let selected = cached?.id
    if (catalog.unreadable) this.broken.add('')
    for (const w of catalog.projects) this.library.set(w.id, w)
    // A tab may have closed after publishing a checkpoint but before clearing
    // it from IndexedDB. Only unsaved versions belong to a recovered copy.
    const versions = (cached?.versions || []).filter((v) => !this.hasVersion(v.project.id, v.time, v.label))
    // A demo opened in another browser must never become this one's default.
    const canResume = (w: Workspace) => !w.archived && (!isDemo(w) || (cached?.demoOpened && cached.id === w.id))
    const active = catalog.projects.filter(canResume)
    const requested = active.find((w) => w.id === selected) || active[0]
    const read = async (w: Workspace) => {
      const known = this.clean.get(w.id)
      if (known) return known
      const loaded = await request<Loaded>({ action: 'load', id: w.id })
      this.remember(loaded)
      return loaded.project
    }
    if (requested) {
      try {
        projects.set(requested.id, await read(requested))
      } catch {
        this.broken.add(requested.id)
      }
    }
    for (const original of cached?.projects || []) {
      const id = original.id
      const workspace = this.library.get(id)
      const pending = versions.some((v) => v.project.id === id && !this.hasVersion(id, v.time, v.label))
      if (workspace && !pending && cached?.synced?.[id] && (id !== requested?.id || projects.has(id))) continue
      // A missing sync marker can also mean the disk write finished just before
      // the browser closed. Compare the actual saved project before branching.
      if (workspace) {
        let disk
        try {
          disk = await read(workspace)
        } catch {
          // A read failure isn't evidence of a conflict. Leave both copies intact.
          this.broken.add(id)
          this.blocked.add(id)
          projects.set(id, original)
          continue
        }
        if (cached?.synced?.[id] || (await sameProject(original, disk))) {
          if (canResume(workspace) || (pending && !workspace.archived)) projects.set(id, disk)
          if (!workspace.archived || !pending) continue
        } else if (!workspace.archived && cached?.basedOn?.[id] === this.library.get(id)?.revision) {
          projects.set(id, original)
          continue
        } else if (!workspace.archived && cached?.basedOn?.[id] && cached?.ancestors?.[id]?.id === id) {
          this.conflicts.set(id, { base: cached.ancestors[id], revision: cached.basedOn[id] })
          projects.set(id, original)
          continue
        }
      }
      if (!pending) {
        // Old recovery copies may have been consolidated or archived since
        // this browser was last open. Never infer equality from a title alone.
        const name = originalName(original.name)
        let match: Project | undefined
        for (const other of [...projects.values(), ...catalog.projects]) {
          if (
            other.id === id ||
            originalName(other.name) !== name ||
            (other.name === name && original.name === name)
          )
            continue
          try {
            const candidate = 'game' in other ? other : await read(other)
            if (await sameRecovery(original, candidate)) {
              match = candidate
              break
            }
          } catch {
            this.broken.add(other.id)
          }
        }
        if (match) {
          const known = this.library.get(match.id)
          if (!known || canResume(known)) {
            projects.set(match.id, match)
            if (selected === id) selected = match.id
          }
          continue
        }
      }
      let project = original
      if (workspace || !/^[a-z0-9][a-z0-9-]{0,79}$/.test(id)) {
        const copyId = uid()
        const name = copyName(original.name)
        project = { ...original, name, id: copyId, game: { ...original.game, title: name } }
        for (const v of versions) if (v.project.id === id) v.project = { ...v.project, id: copyId }
        if (selected === id) selected = copyId
        this.warning = 'Recovered browser changes as a separate project.'
      }
      projects.set(project.id, project)
    }
    if (this.broken.size) this.warning = diskWarning
    const list = [...projects.values()]
    return {
      projects: list,
      id: selected && projects.has(selected) ? selected : list[0]?.id || '',
      profile: cached?.profile || fresh().profile,
      versions,
      demoOpened: cached?.demoOpened,
    }
  }

  private remember(loaded: Loaded) {
    if (this.broken.delete(loaded.project.id) && !this.broken.size)
      this.warning = this.warning.replace(diskWarning, '').trim()
    this.blocked.delete(loaded.project.id)
    this.conflicts.delete(loaded.project.id)
    this.unconfirmed.delete(loaded.project.id)
    this.clean.set(loaded.project.id, loaded.project)
    this.library.set(loaded.workspace.id, loaded.workspace)
  }

  private async publish(sent: Unconfirmed['sent']) {
    try {
      return await request<Workspace>(sent)
    } catch (error) {
      // A network failure, abort, unusable reply or server error gives
      // no evidence about whether the atomic rename already happened.
      if (!(error instanceof SaveError) || error.status < 400 || error.status === 408 || error.status >= 500)
        this.unconfirmed.set(sent.id, { sent, before: this.clean.get(sent.id) })
      throw error
    }
  }

  private async checkPublish(id: string) {
    const attempt = this.unconfirmed.get(id)
    if (!attempt) return
    const prior = this.library.get(id)
    try {
      const loaded = await confirmWrite(attempt, prior, (version) =>
        request<Loaded>({ action: 'load', id, version }),
      )
      if (loaded) this.remember(loaded)
    } catch (error) {
      // A first write may not have created a folder. The server will
      // still require a missing manifest when we try that create again.
      if (prior || !(error instanceof SaveError && (error.status === 404 || error.status === 422))) throw error
    }
    this.unconfirmed.delete(id)
  }

  private async cache(studio: Studio) {
    // A failed initial read may conceal a whole library. Never replace it
    // with the new disk cache. Write failures alone are safe to retry.
    if (this.readFailed) return
    const synced: Record<string, string> = {}
    const basedOn: Record<string, string> = {}
    const ancestors: Record<string, Project> = {}
    for (const p of studio.projects) {
      if (this.clean.get(p.id) === p) synced[p.id] = this.library.get(p.id)!.revision
    }
    for (const p of studio.projects) {
      if (synced[p.id]) continue
      const diskReady = !this.blocked.has(p.id)
      const conflicting = this.conflicts.get(p.id)
      const revision = diskReady
        ? conflicting?.revision || this.library.get(p.id)?.revision
        : this.fallback?.basedOn?.[p.id] || this.fallback?.synced?.[p.id]
      if (revision) {
        basedOn[p.id] = revision
        const base = diskReady
          ? conflicting?.base || this.clean.get(p.id)
          : this.fallback?.ancestors?.[p.id] ||
            this.fallback?.projects.find((q) => q.id === p.id && this.fallback?.synced?.[q.id])
        if (base) ancestors[p.id] = base
      }
    }
    const versions = studio.versions?.filter((v) => !this.hasVersion(v.project.id, v.time, v.label))
    try {
      // Switching projects during a pending named save must keep its clean
      // parent available for startup migration, even if the head didn't change.
      const pending = new Set(versions?.map((v) => v.project.id))
      const projects = studio.projects.filter((p) => p.id === studio.id || !synced[p.id] || pending.has(p.id))
      const recovery = { ...studio, projects, synced, basedOn, versions, ancestors }
      const saved = writeBrowser(storageKey, recovery)
      await Promise.all([saved, protectTab(recovery, new Set(this.conflicts.keys()))])
      this.cacheFailed = false
    } catch {
      this.cacheFailed = true
    }
  }

  openProject() {
    const state = this.latest || this.fallback
    return state?.projects.find((project) => project.id === state.id)
  }

  hasVersion(id: string, time: number, label?: string) {
    return !!this.library
      .get(id)
      ?.versions.some((v) => v.time === time && (label === undefined || v.label === label.trim()))
  }

  private serial<T>(task: () => Promise<T>) {
    const pending = this.queue.then(task)
    this.queue = pending.then(
      () => {},
      () => {},
    )
    return pending
  }

  persist(studio: Studio, progress?: (write?: HistoryWrite) => void) {
    this.latest = studio
    if (!this.disk)
      return this.serial(async () => {
        if (this.latest !== studio) return
        await this.browser.save(studio, fresh(), protectTab)
      })
    // Cache immediately, including any edits made while an earlier disk save is in flight.
    const cached = this.cache(studio)
    return this.serial(async () => {
      await cached
      if (this.latest !== studio) return
      let problem: Error | undefined
      for (const project of studio.projects) {
        let total = 0
        try {
          const id = project.id
          if (this.conflicts.has(id)) throw new Error(conflictNotice)
          if (this.blocked.has(id))
            throw Error('Could not read the disk copy. Check project files or export your browser backup.')
          await this.checkPublish(id)
          // A new or recovered project needs an initial head before it can
          // store independent snapshots from its browser history.
          if (!this.library.has(id)) {
            const workspace = await this.publish({ action: 'save', id, project, revision: null })
            this.remember({ project, workspace })
          }
          const clean = this.clean.get(id)
          const pending = (studio.versions || []).filter(
            (v) => v.project.id === id && !this.hasVersion(id, v.time, v.label),
          )
          // Count only published versions. If a transfer resumes, the
          // versions already on disk count toward the same total.
          if (pending.length > 1 && progress) {
            const done = this.library.get(id)!.versions.length
            total = done + pending.length
            progress({ name: project.name, done, total })
          }
          // Common edits checkpoint the exact object last loaded or saved.
          // After an interrupted session the cache may hold an equivalent clone.
          let previous = clean && clean !== project ? pending.find((v) => v.project === clean) : undefined
          if (
            !previous &&
            clean &&
            clean !== project &&
            pending.length === 1 &&
            (await sameProject(clean, pending[0].project))
          )
            previous = pending[0]
          for (const v of pending) {
            if (v === previous || this.hasVersion(id, v.time, v.label)) continue
            const workspace = await this.publish({
              action: 'saveVersion',
              id,
              revision: this.library.get(id)!.revision,
              project: v.project,
              label: v.label,
              time: v.time,
            })
            this.library.set(id, workspace)
            if (total) progress?.({ name: project.name, done: workspace.versions.length, total })
          }
          if (clean !== project) {
            const revision = this.library.get(id)!.revision
            const workspace = await this.publish({
              action: 'save',
              id,
              project,
              revision,
              previous: previous && { label: previous.label, time: previous.time },
            })
            this.remember({ project, workspace })
          }
        } catch (e) {
          let message = (e as Error).message
          if (e instanceof SaveError && e.status === 409) {
            const base = this.clean.get(project.id)
            const revision = this.library.get(project.id)?.revision
            if (base && revision) {
              try {
                const { workspace } = await request<Loaded>({ action: 'load', id: project.id })
                if (!workspace.archived && workspace.revision !== revision) {
                  this.conflicts.set(project.id, { base, revision })
                  message = conflictNotice
                }
              } catch {
                /* Keep the original error and both existing states. */
              }
            }
          }
          if (project.id === studio.id) problem = new Error(message)
          else this.warning = 'Could not save ' + project.name + '. ' + message
        } finally {
          if (total) progress?.()
        }
      }
      // A newer edit may already be queued. Give its browser backup the
      // revision we just published, never an older base or a stale project.
      await this.cache(this.latest ?? studio)
      if (problem) throw problem
      const warning = 'Saved on disk. Browser backup is unavailable.'
      if (this.cacheFailed) this.warning = warning
      else if (this.warning === warning) this.warning = ''
    })
  }

  keepEdit(current: Project, edit: PendingEdit) {
    return this.serial(async () => {
      if (!this.disk) return this.browser.keep(current, edit)
      const id = current.id
      const ready = () =>
        this.disk &&
        this.clean.get(id) === current &&
        !this.conflicts.has(id) &&
        !this.blocked.has(id) &&
        this.latest?.projects.find((p) => p.id === id) === current
      if (edit.id !== id || !ready()) throw Error('Finish saving the open project first.')
      await this.checkPublish(id)
      const backup = await readEdit(edit)
      const snapshots = [
        ...backup.versions,
        { project: backup.project, label: 'Recovered browser edits', time: edit.time },
      ]
      for (const v of snapshots) {
        if (!ready()) throw Error('The open project changed. Save it and check the recovered edits again.')
        const workspace = this.library.get(id)!
        const label = v.label.trim()
        let time = v.time
        // Retrying a partial transfer should not duplicate a checkpoint.
        let exists = false
        while (this.hasVersion(id, time, label)) {
          const version = workspace.versions.find((w) => w.time === time && w.label === label)!
          const match = await request<Loaded>({ action: 'load', id, version: version.id })
          if (await sameProject(v.project, match.project)) {
            exists = true
            break
          }
          time++
        }
        if (exists) continue
        const saved = await this.publish({
          action: 'saveVersion',
          id,
          revision: workspace.revision,
          label,
          time,
          project: v.project,
        })
        this.library.set(id, saved)
        const added = saved.versions.find((w) => w.time === time && w.label === label)
        if (!added) throw Error('The checkpoint was not found. The local recovery is still available.')
        const checked = await request<Loaded>({ action: 'load', id, version: added.id })
        if (!(await sameProject(v.project, checked.project)))
          throw Error('Could not verify the saved version. The local recovery is still available.')
      }
      await releaseEdit(edit)
    })
  }

  checkFiles(workspace: Workspace, source?: Project, backup?: boolean, paths?: string[]) {
    return this.serial(async () => {
      const { id, revision } = workspace
      const common = { id, revision, source, backup }
      const result = await request<FileReport>(
        paths ? { action: 'repairFiles', ...common, paths } : { action: 'checkFiles', ...common },
      )
      if (result.readable && this.blocked.has(id)) {
        const local = this.latest?.projects.find((p) => p.id === id)
        const loaded = await request<Loaded>({ action: 'load', id })
        if (local && loaded.workspace.revision === revision && !loaded.workspace.archived) {
          // A recovered cache can contain further edits. Never mark them
          // clean or use a newer disk revision as their starting point.
          if (await sameProject(local, loaded.project))
            this.remember({ workspace: loaded.workspace, project: local })
          else if ((this.fallback?.basedOn?.[id] || this.fallback?.synced?.[id]) === revision)
            this.remember(loaded)
          else if (this.fallback?.ancestors?.[id] && this.fallback.basedOn?.[id]) {
            this.blocked.delete(id)
            this.conflicts.set(id, { base: this.fallback.ancestors[id], revision: this.fallback.basedOn[id] })
          }
        }
      }
      return result
    })
  }
  isBlocked(id: string) {
    return this.blocked.has(id)
  }
  needsReview(id: string) {
    return this.disk ? this.conflicts.has(id) : this.browser.conflicts.has(id)
  }
  removedElsewhere(id: string) {
    return !this.disk && this.browser.conflicts.get(id)?.removed
  }
  restoreBrowser(current: Project) {
    return this.serial(() => this.browser.restore(current, fresh()))
  }
  removeBrowser(current: Project, versions: BrowserVersion[]) {
    return this.serial(() => this.browser.remove(current, versions))
  }

  inspectConflict(id: string) {
    return this.serial(async () => {
      if (!this.disk) return this.browser.inspect(id)
      const entry = this.conflicts.get(id)
      if (!entry) throw Error('Retry saving the project first.')
      const disk = await request<Loaded>({ action: 'load', id })
      if (disk.workspace.archived) throw Error('This project was archived. Restore it before combining edits.')
      return { base: entry.base, disk }
    })
  }

  combine(project: Project, revision: string, choices: import('./merge').Choices, separate?: string[]) {
    return this.serial(async () => {
      if (!this.needsReview(project.id) || this.latest?.projects.find((p) => p.id === project.id) !== project)
        throw Error('This tab changed. Review the latest edits first.')
      if (!this.disk) return this.browser.combine(project, revision, choices, separate)
      const loaded = await request<Loaded>({
        action: 'combine',
        id: project.id,
        project,
        revision,
        choices,
        separate,
      })
      this.remember(loaded)
      return { project: loaded.project, versions: undefined }
    })
  }
  restore(id: string, version: string) {
    if (this.conflicts.has(id)) return Promise.reject(Error(conflictNotice))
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
    if (this.conflicts.has(id)) return Promise.reject(Error(conflictNotice))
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
