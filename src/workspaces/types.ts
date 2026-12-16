import type { Project } from '../types'

export type WorkspaceFile = { path: string; size: number; title: string; aliases?: string[] }
export type Checkpoint = { id: string; label: string; time: number }
export type Workspace = {
  id: string
  name: string
  kind: Project['game']['kind']
  concept?: boolean
  custom?: boolean
  style?: Pick<Project, 'accent' | 'board' | 'backdrop' | 'coverFocus' | 'theme'>
  folder: string
  revision: string
  updated: number
  files: WorkspaceFile[]
  versions: Checkpoint[]
  archived?: boolean
}
export type Catalog = { projects: Workspace[]; unreadable: number }
export type FileIssue = {
  path: string
  title: string
  problem: 'missing' | 'changed' | 'unreadable'
  match?: 'Saved player' | 'Open project' | 'Project files' | 'Backup'
}
export type FileReport = {
  revision: string
  checked: number
  readable: boolean
  issues: FileIssue[]
  repaired: number
}
export type FileRequest = { id: string; revision: string; source?: Project; backup?: boolean } & (
  { action: 'checkFiles' } | { action: 'repairFiles'; paths: string[] }
)
export type Loaded = { project: Project; workspace: Workspace }
export type WorkspaceRequest =
  | FileRequest
  | { action: 'load'; id: string; version?: string }
  | {
      action: 'save'
      id: string
      revision: string | null
      project: Project
      checkpoint?: string
      /** Save the outgoing head as part of this same revision. */
      previous?: Pick<Checkpoint, 'label' | 'time'>
    }
  | {
      action: 'combine'
      id: string
      revision: string
      project: Project
      choices: import('./merge').Choices
      separate?: string[]
    }
  | { action: 'saveVersion'; id: string; revision: string; project: Project; time: number; label: string }
  | { action: 'restore'; id: string; revision: string; version: string }
  | { action: 'removeVersion'; id: string; revision: string; version: string }
  | { action: 'archive' | 'unarchive'; id: string; revision: string }
  | { action: 'preview'; id: string; revision: string; file: string }
