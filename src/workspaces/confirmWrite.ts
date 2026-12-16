import type { Project } from '../types'
import type { Loaded, Workspace, WorkspaceRequest } from './types'
import { sameProject } from './recovery.ts'

type Save = Extract<WorkspaceRequest, { action: 'save' | 'saveVersion' }>
export type Unconfirmed = { sent: Save; before?: Project }

// A response can be lost after a successful publish. Accept it only when
// the current game, entire previous history and any new checkpoint match
// that one write. A more recent edit must still go through normal review.
export async function confirmWrite(
  { sent, before }: Unconfirmed,
  prior: Workspace | undefined,
  read: (version?: string) => Promise<Loaded>,
): Promise<Loaded | undefined> {
  if ((prior?.revision ?? null) !== sent.revision || prior?.archived) return
  const head = sent.action === 'save' ? sent.project : before
  if (!head || head.id !== sent.id || ('checkpoint' in sent && sent.checkpoint !== undefined)) return
  const extra =
    sent.action === 'saveVersion'
      ? sent
      : sent.previous && before
        ? { ...sent.previous, project: before }
        : undefined
  if (sent.action === 'save' && sent.previous && !extra) return
  const { workspace, project } = await read()
  if (workspace.id !== sent.id || workspace.archived || workspace.revision === sent.revision) return
  const saved = workspace.versions
  const existing = new Map(prior?.versions.map((v) => [v.id, v]))
  if (saved.length !== existing.size + (extra ? 1 : 0)) return
  const added = saved.filter((v) => !existing.has(v.id))
  if (added.length !== (extra ? 1 : 0)) return
  for (const version of saved) {
    if (version === added[0]) continue
    const known = existing.get(version.id)
    if (!known || known.time !== version.time || known.label !== version.label) return
    existing.delete(version.id)
  }
  if (existing.size || !(await sameProject(head, project))) return
  if (extra) {
    const v = added[0]
    if (v.label !== extra.label.trim() || v.time !== extra.time) return
    const check = await read(v.id)
    if (
      check.workspace.id !== sent.id ||
      check.workspace.revision !== workspace.revision ||
      !(await sameProject(extra.project, check.project))
    )
      return
  }
  // Reuse the object that was sent. A newer tab edit stays dirty.
  return { project: head, workspace }
}
