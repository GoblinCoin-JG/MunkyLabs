import { keys } from 'idb-keyval'
import { readBrowser, updateBrowser } from './browserStorage'
import type { Studio } from './storage'
import type { Project } from '../types'
import { parseProject } from '../ai/backup'

export const pendingKey = 'ml-tab-save-review-v1'
type RecordData = Studio & { reviewTicket?: string; reviewTime?: number }
export type PendingEdit = {
  key: string
  ticket: string
  id: string
  time: number
  name: string
  reason: string
  count: number
}

function ticket(data: RecordData) {
  return data.reviewTicket || JSON.stringify(data.projects.map((p) => [p.id, p.log[0]?.at, p.name]))
}
function active() {
  try {
    return sessionStorage.getItem(pendingKey)
  } catch {
    return null
  }
}

// Only read another tab's recovery when Project files is open. Don't keep
// its images, sounds and source in memory while browsing other projects.
export async function otherEdits(id: string) {
  const summaries: PendingEdit[] = []
  const own = active()
  for (const key of await keys()) {
    if (typeof key !== 'string' || key === own || !key.startsWith(pendingKey + '/')) continue
    const data = await readBrowser<RecordData>(key)
    const project = data?.projects?.find((p) => p.id === id)
    if (!data || !project) continue
    summaries.push({
      key,
      id,
      ticket: ticket(data),
      time: data.reviewTime || project.log[0]?.at || 0,
      name: project.name,
      reason: project.log[0]?.reason || 'Local changes',
      count: data.versions?.filter((v) => v.project.id === id).length || 0,
    })
  }
  return summaries.sort((a, b) => b.time - a.time)
}

export async function readEdit(edit: PendingEdit) {
  if (edit.key === active() || !edit.key.startsWith(pendingKey + '/'))
    throw Error('Review these edits in their original tab.')
  const data = await readBrowser<RecordData>(edit.key)
  const project = data?.projects.find((p) => p.id === edit.id)
  if (!data || !project || ticket(data) !== edit.ticket)
    throw Error('These edits changed or were saved elsewhere. Refresh the list.')
  const check = (value: Project) => parseProject(JSON.stringify(value))
  return {
    project: check(project),
    versions: (data.versions || [])
      .filter((v) => v.project.id === edit.id)
      .map((v) => ({ ...v, project: check(v.project) })),
  }
}

// A different tab might save again while a checkpoint is written. Compare
// and release the old snapshot in a single IndexedDB transaction. A newer
// record or other projects in this same tab must survive.
export async function releaseEdit(edit: PendingEdit) {
  await updateBrowser<RecordData>(edit.key, (data) => {
    if (!data || ticket(data) !== edit.ticket || edit.key === active()) return data
    const projects = data.projects.filter((p) => p.id !== edit.id)
    if (!projects.length) return undefined
    const { [edit.id]: removed, ...ancestors } = data.ancestors || {}
    const { [edit.id]: revision, ...basedOn } = data.basedOn || {}
    return {
      ...data,
      id: data.id === edit.id ? projects[0].id : data.id,
      projects,
      versions: data.versions?.filter((v) => v.project.id !== edit.id),
      ancestors,
      basedOn,
    }
  })
}
