import { readCartridge } from '../ai/cartridge.ts'
import { validateInteractions } from '../workshop/interactions.ts'
import { validateStory } from '../canvas/storyData.ts'
import { reviseSystem, sameSchema, systemSummary, type GameSystem, type Row } from '../engine/cartridge/systems.ts'
import { displayValue, withSystem, type Build } from '../workshop/systems.ts'
import { mergeValues } from '../workshop/drafts.ts'
import { stable } from '../workspaces/recovery.ts'

export type Side = 'saved' | 'draft'
export type Choices = Record<string, Side>
export type Conflict = { id: string; name: string; saved: string; draft: string; before: string; hint?: string }
export type Combination = { conflicts: Conflict[]; candidate?: Build; issue?: string }
const equal = (a: unknown, b: unknown) => a === b || stable(a) === stable(b)
const sourceLabel = (value: string) =>
  value.split('\n').length + ' lines · ' + value.length.toLocaleString() + ' characters'
const removed = 'Removed'
const label = (v?: { title: string }) => v?.title || removed

export function originalVersion(snapshot: string, game: Build): Build | undefined {
  try {
    const raw = JSON.parse(snapshot)
    if (raw?.kind !== 'game' || raw?.id !== game.id || game.kind !== 'game') return
    const source = readCartridge(raw)
    if (source && !source.editor) return { ...source, kind: 'game' }
  } catch {
    /* A missing baseline must never give permission to overwrite. */
  }
}

// Slots and game data have stable keys. Preserve the ordering of a redesigned
// draft when possible, then retain additions saved while it was being prepared.
function keyed<T extends { key: string }>(
  base: T[] = [],
  saved: T[] = [],
  draft: T[] = [],
  choose: (key: string, old: T | undefined, now: T | undefined, proposed: T | undefined) => T | undefined,
) {
  const keys = (items: T[]) => items.map((v) => v.key)
  const order = equal(keys(base), keys(draft)) ? [saved, draft] : [draft, saved]
  const combined: T[] = []
  for (const key of new Set(keys(order.flat()))) {
    const lookup = (items: T[]) => items.find((v) => v.key === key)
    const value = choose(key, lookup(base), lookup(saved), lookup(draft))
    if (value) combined.push(value)
  }
  return combined.length ? combined : undefined
}

export function combineGames(base: Build, saved: Build, draft: Build, choices: Choices = {}): Combination {
  const conflicts: Conflict[] = []
  const fail = (issue: string) => ({ conflicts, issue })
  if ([base, saved, draft].some((g) => g.kind !== 'game' || g.id !== base.id || g.editor))
    return fail('Only versions of this same game can be combined.')
  function pick<T>(
    id: string,
    name: string,
    old: T,
    now: T,
    proposal: T,
    describe: (v: T) => string,
    hint?: string,
  ): T {
    if (equal(proposal, old) || equal(now, proposal)) return now
    if (equal(now, old)) return proposal
    conflicts.push({
      id,
      name,
      before: old === undefined ? 'New' : describe(old),
      saved: describe(now),
      draft: describe(proposal),
      hint,
    })
    return choices[id] === 'draft' ? proposal : now
  }
  function system(key: string, old?: GameSystem, now?: GameSystem, proposal?: GameSystem): GameSystem | undefined {
    const id = 'system/' + key,
      title = now?.title || proposal?.title || key
    const entire = () =>
      pick(
        id,
        title,
        old,
        now,
        proposal,
        (s) => (s ? s.title + ' · ' + systemSummary(s) : removed),
        'Choose the entire editor. The structure or item identities changed, or there are too many conflicting cells.',
      )
    if (!old || !now || !proposal || !sameSchema(old, now) || !sameSchema(old, proposal)) return entire()
    const header = ({ value, ...rest }: GameSystem) => rest
    const source = equal(header(proposal), header(old)) ? now : proposal
    if (!equal(header(now), header(old)) && !equal(header(now), header(source))) return entire()
    if (equal(now.value, old.value)) return reviseSystem(source, proposal.value)
    if (equal(proposal.value, old.value) || equal(now.value, proposal.value))
      return reviseSystem(source, now.value)
    const start = conflicts.length
    function decide(name: string, a: Row[string], b: Row[string], c: Row[string]) {
      const display = (value: Row[string]) =>
        now?.kind === 'grid'
          ? now.tiles.find((t) => t.key === value)?.label || displayValue(value)
          : displayValue(value)
      return pick(id + '/' + (conflicts.length - start), title + ' · ' + name, a, c, b, display)
    }
    let value = mergeValues(old, now, proposal, decide)
    if (!value) {
      conflicts.length = start
      value = mergeValues(old, proposal, now, (name, a, b, c) => decide(name, a, c, b))
    }
    // A dense painted map is easier to review as one board than hundreds of
    // separate prompts. Invalid combinations (e.g. a deleted state) stay whole.
    if (value && conflicts.length - start <= 32) {
      try {
        return reviseSystem(source, value)
      } catch {
        if (conflicts.length > start)
          throw Error('Those choices leave an invalid link or value in ' + title + '. Try the other values.')
      }
    }
    conflicts.length = start
    return entire()
  }
  try {
    const title = pick('title', 'Game title', base.title, saved.title, draft.title, String)
    const description = pick(
      'description',
      'Description',
      base.description,
      saved.description,
      draft.description,
      String,
    )
    const controls =
      keyed(base.controls, saved.controls, draft.controls, (key, a, b, c) =>
        pick('control/' + key, b?.label || c?.label || key, a, b, c, (v) =>
          v ? v.label + ' · ' + v.value + ' (' + v.min + ' to ' + v.max + ')' : removed,
        ),
      ) || []
    const systems = keyed(base.systems, saved.systems, draft.systems, system)
    const assets = keyed(base.assets, saved.assets, draft.assets, (key, a, b, c) =>
      pick('art/' + key, 'Artwork · ' + key, a, b, c, label),
    )
    const models = keyed(base.models, saved.models, draft.models, (key, a, b, c) =>
      pick('model/' + key, 'Model · ' + key, a, b, c, label),
    )
    const sounds = keyed(base.sounds, saved.sounds, draft.sounds, (key, a, b, c) =>
      pick('sound/' + key, 'Sound · ' + key, a, b, c, label),
    )
    const code = pick(
      'code',
      'Main game logic',
      base.code,
      saved.code,
      draft.code,
      sourceLabel,
      'Both versions edited main.js. Choose one complete file and test it with the combined data.',
    )
    const names = (g: Build) => (g.modules || []).map((v) => v.name)
    const modules =
      equal(names(base), names(saved)) && equal(names(base), names(draft))
        ? saved.modules?.map(({ name, code }, i) => ({
            name,
            code: pick(
              'module/' + name,
              name,
              base.modules![i].code,
              code,
              draft.modules![i].code,
              sourceLabel,
              'Choose the complete file to keep.',
            ),
          }))
        : pick(
            'modules',
            'Supporting game files',
            base.modules,
            saved.modules,
            draft.modules,
            (v) => v?.map((m) => m.name).join(', ') || 'No supporting files',
            'The file list or load order changed. Keep these files together.',
          )
    if (conflicts.some((c) => !['saved', 'draft'].includes(choices[c.id]))) return { conflicts }
    const checked = readCartridge({
      id: saved.id,
      title,
      description,
      controls,
      systems,
      assets,
      models,
      sounds,
      code,
      modules,
    })
    if (!checked)
      return fail(
        'This combination has missing media or exceeds a game limit. Try another selection or keep the versions separate.',
      )
    const game: Build = { ...checked, kind: 'game' }
    for (const s of game.systems || []) if (s.kind === 'scene' || s.kind === 'stage') withSystem(game, s, s)
    validateStory(game)
    validateInteractions(game)
    return { conflicts, candidate: game }
  } catch (e) {
    return fail(e instanceof Error ? e.message : 'This combination cannot be previewed.')
  }
}
