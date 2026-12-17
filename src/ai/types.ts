/** Only these declarative changes can cross the model / studio boundary. */
export type Mode = 'Executor' | 'Collaborator' | 'Autonomous'
export type Space = 'canvas' | 'doc' | 'play' | 'tools' | 'storyboard' | 'art'
export type GameKind = 'flight3d' | 'flight2d' | 'platformer' | 'puzzle'
export type GameSettings = {
  title: string
  kind: GameKind
  speed: number
  gravity: number
  goal: number
  seed: number
  accent: string
  sky: string
  turning?: number
  boost?: number
  density?: number
  timeOfDay?: 'day' | 'sunset' | 'night'
  objective?: string
  collectible?: 'letter' | 'star' | 'gem'
}
export type ToolKey = Exclude<keyof GameSettings, 'title' | 'kind' | 'objective'>
export type ToolPlan = {
  title: string
  keys: ToolKey[]
  presets: { label: string; settings: Partial<GameSettings> }[]
}
export type Action =
  | import('../book/tasks.ts').PlanAction
  | import('./data.ts').DataAction
  | import('./data.ts').ToolAction
  | { type: 'editGame' }
  | { type: 'game'; settings: Partial<GameSettings> }
  | { type: 'theme'; accent?: string; board?: string; backdrop?: import('../art/scenes').Scenery }
  | { type: 'note'; title: string; text: string; color?: string }
  | { type: 'doc'; title: string; text: string }
  | { type: 'beat'; title: string; text: string }
  | { type: 'tool'; tool: ToolPlan }
  | { type: 'navigate'; space: Space }

export type StudioRequest = {
  concept?: boolean
  currentGame?: string
  message: string
  mode: Mode
  project: string
  game: GameSettings
  history?: { role: 'user' | 'assistant'; text: string }[]
  space?: Space
  focus?: string
  context?: string
  image?: string
}
export type StudioResult = { reply: string; actions: Action[]; source: 'local' | 'codex' }
export type AIStatus = {
  catalog?: import('./codexModels').CodexCatalog
  choice?: import('./codexModels').CodexPreference
  background?: boolean
  available: boolean
  checking?: boolean
  provider?: 'codex' | 'api' | 'local'
  images?: boolean
  model?: string
  reason?: string
}
