import type { Project } from '../types.ts'
import type { GameSystem, Row } from '../engine/cartridge/systems.ts'
import { systemSummary } from '../engine/cartridge/systems.ts'
import { stable } from '../engine/signature.ts'
import { mergeValues } from '../workshop/drafts.ts'
import { withProposal, displayValue, type Build } from '../workshop/systems.ts'
import type { Choices } from './merge.ts'

type Area = Partial<Project>
type Decide = <T>(
  key: string,
  title: string,
  a: T,
  b: T,
  base: T | undefined,
  describe: (value: T) => string,
) => (choices: Choices) => T
type Value = Row[string]
const same = (a: unknown, b: unknown) => a === b || stable(a) === stable(b)
function program(area: Area) {
  const game = area.cartridges?.find((c) => c.kind === 'game' && c.id === area.activeGameId)
  if (!game || area.concept) return
  const fixed = {
    ...game,
    controls: game.controls.map(({ value, ...schema }) => schema),
    systems: game.systems?.map(({ value, ...schema }) => schema),
  }
  return { game, shape: { ...area, cartridges: area.cartridges?.map((c) => (c === game ? fixed : c)) } }
}

// A three-way comparison can suggest choices, but the server has only the
// two heads. Build exactly the same keys on both sides without trusting a
// client's account of its ancestor or accepting arbitrary replacement data.
function editor(tab: GameSystem, disk: GameSystem, base: GameSystem | undefined, choice: Decide) {
  const id = 'data/' + disk.key
  if (same(tab, disk)) return () => disk
  const edits: { label: string; tab: Value; disk: Value }[] = []
  const complete = mergeValues(disk, disk, tab, (label, b, a) => {
    if (!same(a, b)) edits.push({ label, tab: a, disk: b })
    return a
  })
  // Unknown identities, reordered or added rows and large repaints are a
  // single decision. Never guess at a table entry based on its row number.
  if (!complete || !same(complete, tab.value) || !edits.length || edits.length > 32)
    return choice(id, disk.title + ' · Entire editor', tab, disk, base, systemSummary)
  const originals: Value[] = []
  const matched =
    base &&
    mergeValues(disk, base, tab, (_, b, a, old) => {
      if (!same(a, b)) originals.push(old)
      return old
    })
  const display = (value: Value) =>
    disk.kind === 'grid'
      ? disk.tiles.find((t) => t.key === value)?.label || displayValue(value)
      : displayValue(value)
  const picks = edits.map((e, i) =>
    choice(id + '/' + i, disk.title + ' · ' + e.label, e.tab, e.disk, matched ? originals[i] : undefined, display),
  )
  return (choices: Choices) => {
    let i = 0
    const value = mergeValues(disk, disk, tab, (_, b, a) => (same(a, b) ? b : picks[i++](choices)))
    if (!value || i !== picks.length) throw Error('Read both versions of ' + disk.title + ' again.')
    return { ...disk, value } as GameSystem
  }
}

export function gameDataChoices(tab: Area, disk: Area, base: Area | undefined, choice: Decide) {
  const a = program(tab),
    b = program(disk)
  if (!a || !b || !same(a.shape, b.shape)) return
  const before = base && program(base)
  const parent = before && same(before.shape, b.shape) ? before.game : undefined
  const controls = b.game.controls.map((c, i) =>
    choice('control/' + c.key, c.label, a.game.controls[i].value, c.value, parent?.controls[i].value, String),
  )
  const systems = (b.game.systems || []).map((s, i) => editor(a.game.systems![i], s, parent?.systems?.[i], choice))
  return (choices: Choices): Area => {
    const game = b.game
    const next = systems.map((collect) => collect(choices))
    let merged: Build = game
    if (next.length && !same(next, game.systems)) {
      const [system, ...inputs] = game.systems!
      merged = withProposal(
        game,
        { gameId: game.id, system, inputs, editableInputs: inputs.map((s) => s.key) },
        next[0],
        next.slice(1),
      )
    }
    merged = { ...merged, controls: game.controls.map((c, i) => ({ ...c, value: controls[i](choices) })) }
    return { ...disk, cartridges: disk.cartridges?.map((c) => (c === game ? merged : c)) }
  }
}
