import type { Project } from '../types'

export type WorkspaceFile = { path: string; size: number; title: string }
export type Checkpoint = { id: string; label: string; time: number }
export type Workspace = {
  id: string
  name: string
  kind: Project['game']['kind']
  folder: string
  revision: string
  updated: number
  files: WorkspaceFile[]
  versions: Checkpoint[]
  archived?: boolean
}
export type Catalog = { projects: Workspace[]; unreadable: number }
export type Loaded = { project: Project; workspace: Workspace }
export type WorkspaceRequest =
  | { action: 'load'; id: string; version?: string }
  | { action: 'save'; id: string; revision: string | null; project: Project; checkpoint?: string }
  | { action: 'saveVersion'; id: string; revision: string; project: Project; time: number; label: string }
  | { action: 'restore'; id: string; revision: string; version: string }
  | { action: 'removeVersion'; id: string; revision: string; version: string }
  | { action: 'archive' | 'unarchive'; id: string; revision: string }
  | { action: 'preview'; id: string; revision: string; file: string }
