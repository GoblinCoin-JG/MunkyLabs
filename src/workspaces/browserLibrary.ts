import { readBrowser, updateBrowser } from './browserStorage'
import type { Project } from '../types'
import { uid } from '../model'
import { readEdit, releaseEdit, type PendingEdit } from './browserEdits'
import {
  addVersions,
  browserChanges,
  sameSnapshot,
  setHead,
  storageKey,
  withoutBrowserProject,
  type BrowserConflicts,
  type BrowserVersion,
} from './browserChanges'
import type { Studio } from './storage'
import type { Choices } from './merge'

const stale = 'Another tab changed this project. Refresh the comparison before saving.'
const missing =
  'Another tab removed this project. Keep this tab open to export it or save it to this browser again.'
const unavailable =
  'Browser storage unavailable. Free space or allow storage, then retry. Export a backup before leaving.'

function projectOf(s: Studio | undefined, id: string) {
  return s?.projects.find((p) => p.id === id)
}

export class BrowserLibrary {
  private last?: Studio
  ignored: Project[] = []
  conflicts: BrowserConflicts = new Map()
  private review?: { ticket: string; project: Project }

  start(studio: Studio) {
    this.last = studio
    this.conflicts = new Map(Object.entries(studio.browserConflicts || {}))
  }

  async save(
    tab: Studio,
    empty: Studio,
    protect: (review: Studio, ids: Set<string>) => Promise<unknown> | undefined,
  ) {
    const before = this.last || empty
    let conflicts: BrowserConflicts = new Map()
    let shared: Studio | undefined
    try {
      await updateBrowser<Studio>(storageKey, (existing) => {
        let saved = existing || empty
        for (const demo of this.ignored) {
          if (
            !saved.demoOpened &&
            !saved.versions?.some((v) => v.project.id === demo.id) &&
            sameSnapshot(projectOf(saved, demo.id), demo)
          )
            saved = withoutBrowserProject(saved, demo.id)
        }
        const result = browserChanges(before, tab, saved, this.conflicts)
        conflicts = result.conflicts
        shared = result.saved
        return shared
      })
    } catch {
      // Reading or committing failed. Keep the previous base so Retry
      // computes the entire pending change from the last successful write.
      throw Error(unavailable)
    }
    this.ignored = []
    this.conflicts = conflicts
    this.last = tab
    try {
      await protect(
        {
          ...tab,
          browserConflicts: Object.fromEntries(conflicts),
          // Named versions are already in shared storage, except when a
          // project has been deleted elsewhere.
          versions: tab.versions?.filter((v) => conflicts.get(v.project.id)?.removed),
          ancestors: shared?.ancestors,
          basedOn: shared?.basedOn,
        },
        new Set(conflicts.keys()),
      )
    } catch {
      throw Error(
        'The browser could not keep a recovery copy. Keep this tab open and download your edits before retrying.',
      )
    }
    const problem = conflicts.get(tab.id)
    if (problem)
      throw Error(
        problem.removed
          ? missing
          : 'Another tab saved changes to this project. Review both versions in Project files.',
      )
  }

  async inspect(id: string) {
    const conflict = this.conflicts.get(id)
    if (!conflict) throw Error('Retry saving the project first.')
    const current = projectOf(await readBrowser<Studio>(storageKey), id)
    if (!current) throw Error(missing)
    const ticket = uid()
    this.review = { ticket, project: current }
    return {
      base: conflict.base,
      disk: { project: current, workspace: { revision: ticket, updated: current.log[0]?.at ?? 0 } },
      browser: true,
    }
  }

  private accept(next: Project, versions: BrowserVersion[]) {
    this.conflicts.delete(next.id)
    this.review = undefined
    if (this.last)
      this.last = {
        ...this.last,
        projects: this.last.projects.map((p) => (p.id === next.id ? next : p)),
        versions,
      }
    return { project: next, versions }
  }

  async combine(tab: Project, ticket: string, choices: Choices, separate?: string[]) {
    const conflict = this.conflicts.get(tab.id)
    const review = this.review
    if (!conflict || review?.ticket !== ticket || review.project.id !== tab.id) throw Error(stale)
    const { projectMerge } = await import('./merge')
    const time = Date.now()
    const next = projectMerge(tab, review.project, conflict.base).assemble(choices, time, separate)
    let versions: BrowserVersion[] = []
    await updateBrowser<Studio>(storageKey, (stored) => {
      if (!stored || !sameSnapshot(projectOf(stored, tab.id), review.project)) throw Error(stale)
      versions = addVersions(stored.versions || [], [
        { label: 'This tab before combining', project: tab, time },
        { label: 'Browser before combining', project: review.project, time },
      ])
      return { ...setHead(stored, next), versions }
    })
    return this.accept(next, versions)
  }

  async restore(tab: Project, empty: Studio) {
    if (!this.conflicts.get(tab.id)?.removed) throw Error(stale)
    let versions: BrowserVersion[] = []
    await updateBrowser<Studio>(storageKey, (existing) => {
      if (projectOf(existing, tab.id))
        throw Error('This project returned in another tab. Close this dialog and retry the save.')
      versions = addVersions(
        existing?.versions || [],
        this.last?.versions?.filter((v) => v.project.id === tab.id) || [],
      )
      return { ...setHead(existing || empty, tab), id: tab.id, versions }
    })
    return this.accept(tab, versions)
  }

  async remove(project: Project, versions: BrowserVersion[]) {
    const id = project.id
    await updateBrowser<Studio>(storageKey, (stored) => {
      const current = projectOf(stored, id)
      if (!stored || !current) return stored
      const remote = stored.versions?.filter((v) => v.project.id === id) || []
      const here = versions.filter((v) => v.project.id === id)
      if (
        !sameSnapshot(project, current) ||
        remote.some(
          (v) =>
            !here.some(
              (entry) =>
                v.label === entry.label && v.time === entry.time && sameSnapshot(v.project, entry.project),
            ),
        )
      )
        throw Error('Another tab saved changes. This project was kept. Reload to review it before deleting.')
      return withoutBrowserProject(stored, id)
    })
  }

  async keep(current: Project, edit: PendingEdit) {
    if (this.conflicts.has(current.id) || edit.id !== current.id) throw Error('Finish saving this project first.')
    const { project, versions } = await readEdit(edit)
    const include = [...versions, { project, label: 'Recovered browser edits', time: edit.time }]
    let result: BrowserVersion[] = []
    await updateBrowser<Studio>(storageKey, (stored) => {
      if (!stored || !sameSnapshot(projectOf(stored, current.id), current))
        throw Error('A newer save is available. Reload and check the recovered edits again.')
      result = addVersions(stored.versions || [], include)
      return { ...stored, versions: result }
    })
    const check = (await readBrowser<Studio>(storageKey))?.versions
    if (
      !check ||
      include.some((item) => !check.some((v) => v.label === item.label && sameSnapshot(v.project, item.project)))
    )
      throw Error('Unable to verify the new versions. The local recovery is still available.')
    await releaseEdit(edit)
    if (this.last) this.last = { ...this.last, versions: result }
    return result
  }
}
