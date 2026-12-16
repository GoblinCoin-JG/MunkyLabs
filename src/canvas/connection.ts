import { systemVersion } from '../book/watch.ts'
import { maxChecks, type Check } from '../checks/model.ts'
import { currentGame, uid } from '../model.ts'
import type { Project } from '../types.ts'
import type { Cartridge } from '../engine/cartridge/guide.ts'
import { journey, picture, classicPicture, previousPicture, previousStory, runStory } from './source.ts'
import { walkStory } from './paths.ts'

export type StorySnapshot = { version: string; illustrations: boolean }
export type StoryBuild = StorySnapshot & {
  gameId: string
  source: string
  checks: { id: string; version: string }[]
}

// The visual layout of the board is immaterial to a scene. Only include
// reachable cards and their active connections when detecting stale drafts.
export function canvasVersion(p: Project) {
  const map = walkStory(p)
  return systemVersion({
    name: p.name,
    accent: p.accent,
    tint: p.gamePalette?.highlight,
    first: map.first,
    cards: map.scenes.map(({ id, title, kind, text, image, colors, color }) => ({
      id,
      title,
      kind,
      text,
      image,
      colors,
      color,
    })),
    links: map.edges,
  })
}

export function isCanvasGame(game: Cartridge) {
  return (
    (game.code === runStory || game.code === previousStory) &&
    game.modules?.length === 2 &&
    game.modules[0].code === journey &&
    (game.modules[1].code === picture ||
      game.modules[1].code === classicPicture ||
      game.modules[1].code === previousPicture)
  )
}
export function canvasConnection(p: Project) {
  const game = currentGame(p)
  const record = p.storyBuild
  if (!game || !record || game.id !== record.gameId) return
  const current = isCanvasGame(game) && record.source === systemVersion(game)
  return { game, current, illustrations: record.illustrations, changed: record.version !== canvasVersion(p) }
}

// Check ownership and content. A renamed, manually edited or unrelated check
// is never counted as one of the generated routes to refresh.
export function planPaths(p: Project, paths: Check[]) {
  const recorded = p.storyBuild?.gameId === p.activeGameId ? p.storyBuild?.checks : undefined
  const prior = p.playtests ?? []
  const retained = prior.filter(
    (check) =>
      check.gameId !== p.activeGameId ||
      !recorded?.some((c) => c.id === check.id && c.version === systemVersion(check)),
  )
  return {
    retained,
    replaced: prior.length - retained.length,
    adding: paths.slice(0, Math.max(0, maxChecks - retained.length)),
  }
}

export function pathPatch(
  p: Project,
  game: NonNullable<Project['cartridges']>[number],
  snapshot: StorySnapshot,
  paths: Check[],
  withChecks: boolean,
): Partial<Project> {
  const { retained, adding } = planPaths(p, paths)
  const replace = withChecks && !!adding.length
  const unchanged = (p.playtests || []).filter((c) => !retained.includes(c))
  const created = replace
    ? adding.map((c) => {
        const prior = unchanged.find(
          (old) =>
            old.name === c.name &&
            old.expect.kind === 'hint' &&
            c.expect.kind === 'hint' &&
            old.expect.text === c.expect.text,
        )
        return { ...c, id: prior?.id || uid(), gameId: game.id }
      })
    : []
  const before = p.storyBuild?.gameId === game.id ? p.storyBuild.checks : []
  return {
    storyBuild: {
      ...snapshot,
      gameId: game.id,
      source: systemVersion(game),
      checks: replace ? created.map((c) => ({ id: c.id, version: systemVersion(c) })) : before,
    },
    ...(replace ? { playtests: [...retained, ...created] } : {}),
  }
}
