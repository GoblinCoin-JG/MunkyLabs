import type { Action, Mode, Space, ToolPlan } from './ai/types'
import type { GameConfig } from './engine'
import type { Beat } from './director/types'
export type View = Space
export type StudioTool = ToolPlan & { id: string }
export type Section = {
  factKeys?: string[]
  cardIds?: string[]
  id: string
  title: string
  body: string
  status: 'Proposed' | 'Approved' | 'Implemented' | 'Verified'
  locked?: boolean
}
export type Card = {
  id: string
  kind: 'note' | 'image' | 'palette' | 'drawing' | 'text'
  x: number
  y: number
  w: number
  h: number
  title: string
  text?: string
  image?: string
  colors?: string[]
  color?: string
  rotate?: number
  locked?: boolean
}
export type Link = { id: string; from: string; to: string }
export type Message = {
  id: string
  role: 'user' | 'assistant'
  text: string
  image?: string
  source?: 'codex' | 'local' | 'guide'
  actions?: Action[]
  applied?: boolean
  dismissed?: boolean
  context?: string
}
export type Project = {
  cartridges?: (import('./engine/cartridge/guide').Cartridge & { kind: 'game' | 'tool' })[]
  theme?: string
  artNotes?: string
  references?: { id: string; image: string; title: string; colors: string[] }[]
  id: string
  name: string
  description: string
  cover: string
  game: GameConfig
  cards: Card[]
  links: Link[]
  sections: Section[]
  beats: Beat[]
  tools: StudioTool[]
  log: { at: number; reason: string }[]
  accent: string
  board: string
  font: string
  mode: Mode
  messages: Message[]
}
export type PanelProps = {
  project: Project
  update: (patch: Partial<Project>, reason: string) => void
  navigate: (view: View) => void
  ask: (prompt: string, image?: string) => void
}
