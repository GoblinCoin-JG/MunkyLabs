export interface Place {
  x: number
  y: number
  z: number
  yaw?: number
}
export interface GameConfig {
  title: string
  kind: 'flight3d' | 'flight2d' | 'platformer' | 'puzzle'
  speed: number
  gravity: number
  goal: number
  seed: number
  accent: string
  sky: string
  level?: import('./levels.ts').TemplateLevel
  waypoints?: (Place & { label: string })[]
  turning?: number
  boost?: number
  density?: number
  timeOfDay?: 'day' | 'sunset' | 'night'
  objective?: string
  collectible?: 'letter' | 'star' | 'gem'
}
export interface GameStatus extends Place {
  score: number
  goal: number
  won: boolean
  paused: boolean
  hint: string
  target: string
  yaw: number
}
export interface Controller {
  destroy(): void
  pause(paused: boolean): void
  reset(): void
  snapshot(): GameStatus
  input(key: string, down: boolean): void
  teleport(place: Place): void
  configure(partial: Partial<Omit<GameConfig, 'kind'>>): void
}

export interface World {
  step(dt: number, keys: Set<string>): void
  key?(code: string): void
  pointer?(x: number, y: number): void
  reset(): void
  resize(w: number, h: number): void
  teleport(place: Place): void
  draw(): void
  destroy?(): void
}
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(v, min))
export function seeded(seed: number) {
  let x = Math.round(seed) | 0
  return () => {
    x = (Math.imul(x, 1664525) + 1013904223) | 0
    return (x >>> 0) / 4294967296
  }
}
export const targetName = (c: GameConfig, s: GameStatus) =>
  s.won
    ? 'Route complete'
    : c.waypoints?.[s.score]?.label ||
      c.objective ||
      'Collect the ' + { letter: 'letters', star: 'stars', gem: 'gems' }[c.collectible || 'letter']
