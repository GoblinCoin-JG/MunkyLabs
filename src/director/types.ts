import type { GameConfig, GameStatus } from '../engine'
import type { PanelProps } from '../types'

export type Mark = {
  kind: 'pen' | 'arrow' | 'box' | 'circle'
  color: string
  /** Normalized x/y pairs, independent of the display scale. */
  points: number[]
}

export type Unlock = { mode: 'start' | 'all' | 'any'; after: string[] }

export type Beat = {
  id: string
  title: string
  notes: string
  image: string
  raw?: string
  marks?: Mark[]
  state?: GameStatus
  kind?: GameConfig['kind']
  seed?: number
  waypoint?: boolean
  subject?: {
    object: string
    layout?: string
    game: string
    screen?: { x: number; y: number; entry?: string; cell?: { row: number; column: number } }
  }
  objective?: { goal: string; trigger: string; outcome: string; target: string; unlock?: Unlock }
}

export type DirectorProps = PanelProps

export function sameWorld(beat: Beat, game: GameConfig) {
  return (
    !!beat.state &&
    (beat.kind == null || beat.kind === game.kind) &&
    (beat.seed == null || beat.seed === game.seed) &&
    game.kind !== 'puzzle'
  )
}

export function mission(beats: Beat[], game: GameConfig) {
  return beats
    .filter((b) => b.waypoint && sameWorld(b, game))
    .map((b) => ({
      x: b.state!.x,
      y: b.state!.y,
      z: b.state!.z,
      label: b.title,
    }))
}

export function describeBeat(b: Beat) {
  const where = b.state
    ? ' at (' + [b.state.x, b.state.y, b.state.z].map((n) => Math.round(n * 10) / 10).join(', ') + ')'
    : ''
  return (
    'For the storyboard beat “' +
    b.title +
    '”' +
    where +
    ', ' +
    (b.notes || 'suggest how this moment should play out.')
  )
}
