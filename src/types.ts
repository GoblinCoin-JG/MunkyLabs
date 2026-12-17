import type { Action, Mode, Space, ToolPlan } from './ai/types'
import type { GameConfig } from './engine'
import type { Beat } from './director/types'
export type View = Space | 'overview'
export type StudioTool = ToolPlan & { id: string }
export type WatchedValue = { key: string; label: string; value: string; signature: string }
export type Section = {
  interviewKey?: 'feel' | 'pillars' | 'style' | 'rules'
  factKeys?: string[]
  cardIds?: string[]
  id: string
  title: string
  body: string
  status: 'Proposed' | 'Approved' | 'Implemented' | 'Verified'
  locked?: boolean
}
export type Card = {
  toolIdea?: { game: string; system?: string; inputs?: string[] }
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
export type Link = {
  id: string
  from: string
  to: string
  label?: string
  requires?: string
  skip?: boolean
  pin?: { x: number; y: number }
}
export type Message = {
  id: string
  role: 'user' | 'assistant'
  text: string
  image?: string
  source?: 'codex' | 'local' | 'guide'
  actions?: Action[]
  target?: import('./ai/data').Target
  planGame?: string
  kept?: number[]
  applied?: boolean
  dismissed?: boolean
  context?: string
}
export type ToolBinding = { toolId: string; control: string; gameId: string; setting: string }
export type Project = {
  reviewFeature?: import('./review/model').Feature
  feedback?: import('./review/model').Thread[]
  tasks?: import('./book/tasks').Task[]
  players?: import('./engine/presentation').PlayerLook[]
  world?: import('./book/world').World
  readings?: { id: string; values: WatchedValue[] }[]
  editorPlans?: import('./engine/cartridge/systems').GameSystem[]
  experiments?: import('./custom/savedExperiments').SavedExperiment[]
  checkResults?: import('./book/results').RecordedCheck[]
  playtests?: import('./checks/model').StoredCheck[]
  // A concept retains inert template defaults for compatibility, without a playable game.
  concept?: boolean
  toolBindings?: ToolBinding[]
  toolLayout?: import('./workshop/sidebar').Layout
  // Absent for built-in games and older backups. Only a game can be the active source.
  activeGameId?: string
  cartridges?: (import('./engine/cartridge/guide').Cartridge & { kind: 'game' | 'tool' })[]
  theme?: string
  backdrop?: import('./art/scenes').Scenery
  coverFocus?: import('./engine/presentation').FocusPoint
  gamePalette?: import('./art/palette').GamePalette
  artNotes?: string
  // Assets collected before or alongside a game. Builders copy selected files by value.
  mediaLibrary?: import('./engine/cartridge/media').Media
  references?: { id: string; image: string; title: string; colors: string[] }[]
  id: string
  name: string
  description: string
  cover: string
  game: GameConfig
  cards: Card[]
  links: Link[]
  storyStart?: string
  storyBuild?: import('./canvas/connection').StoryBuild
  sections: Section[]
  beats: Beat[]
  tools: StudioTool[]
  log: { at: number; reason: string; details?: string[] }[]
  accent: string
  board: string
  font: string
  mode: Mode
  messages: Message[]
}
export type PanelProps = {
  jump?: { id: string }
  project: Project
  update: (patch: Partial<Project>, reason: string, checkpoint?: string) => void
  navigate: (view: View, toolId?: string, objectId?: string) => void
  ask: (prompt: string, image?: string) => void
}
