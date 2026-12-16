import type { Project } from '../types.ts'
import { worldIndex } from './world.ts'
import { currentGame } from '../model.ts'
import { gameFields, liveValues } from './model.ts'
import { resolveEditor, systemDiff } from '../workshop/systems.ts'
import { brokenLink, resolveLinks } from '../custom/bindings.ts'
import { resolveExperiment } from '../custom/savedExperiments.ts'
import { linkedChecks } from './results.ts'
import { systemVersion } from './watch.ts'
import { sameSchema } from '../engine/cartridge/systems.ts'

type Build = NonNullable<Project['cartridges']>[number]
export function changes(before: Build, after: Build, detail = false) {
  const result: string[] = []
  if (before.title !== after.title) result.push('Renamed ' + before.title + ' to ' + after.title)
  if (before.description !== after.description) result.push('Updated the description')
  for (const c of before.controls) {
    const next = after.controls.find((n) => n.key === c.key)
    if (!next) {
      result.push('Removed control · ' + c.label)
      continue
    }
    if (c.label !== next.label) result.push('Renamed ' + c.label + ' to ' + next.label)
    if (c.value !== next.value) result.push(next.label + ' · ' + c.value + ' → ' + next.value)
    if (c.min !== next.min || c.max !== next.max || c.step !== next.step)
      result.push(next.label + ' now ranges from ' + next.min + ' to ' + next.max + ' in steps of ' + next.step)
  }
  for (const c of after.controls)
    if (!before.controls.some((n) => c.key === n.key)) result.push('Added control · ' + c.label + ' at ' + c.value)
  for (const art of before.assets || []) {
    const next = after.assets?.find((n) => n.key === art.key)
    if (!next) result.push('Removed artwork · ' + art.title)
    else if (JSON.stringify(next.sheet) !== JSON.stringify(art.sheet))
      result.push('Changed animation · ' + next.title)
    else if (next.image !== art.image || next.title !== art.title) result.push('Updated artwork · ' + next.title)
  }
  for (const a of after.assets || [])
    if (!before.assets?.some((n) => n.key === a.key)) result.push('Added artwork · ' + a.title)
  for (const type of ['models', 'sounds'] as const) {
    const label = type === 'models' ? 'model' : 'sound'
    for (const asset of before[type] || []) {
      const next = after[type]?.find((n) => n.key === asset.key)
      if (!next) result.push('Removed ' + label + ' · ' + asset.title)
      else if (JSON.stringify(next) !== JSON.stringify(asset)) result.push('Updated ' + label + ' · ' + next.title)
    }
    for (const asset of after[type] || [])
      if (!before[type]?.some((n) => n.key === asset.key)) result.push('Added ' + label + ' · ' + asset.title)
  }
  for (const s of before.systems || []) {
    const updated = after.systems?.find((t) => t.key === s.key)
    if (!updated) result.push('Removed editor · ' + s.title)
    else if (JSON.stringify(s) !== JSON.stringify(updated)) {
      const diff = systemDiff(s, updated)
      if (detail && diff.length) result.push(...diff.slice(0, 5).map((d) => s.title + ' · ' + d))
      else
        result.push(
          'Updated ' +
            s.title +
            (diff.length ? ' · ' + diff.length + (diff.length === 1 ? ' change' : ' changes') : ''),
        )
    }
  }
  for (const s of after.systems || [])
    if (!before.systems?.some((t) => s.key === t.key)) result.push('Added editor · ' + s.title)
  const oldFiles = new Map((before.modules || []).map((f) => [f.name, f.code]))
  const newFiles = new Map((after.modules || []).map((f) => [f.name, f.code]))
  if (before.code !== after.code) result.push('Edited main.js')
  for (const [name, code] of newFiles) {
    if (!oldFiles.has(name)) result.push('Added ' + name)
    else if (code !== oldFiles.get(name)) result.push('Edited ' + name)
  }
  for (const name of oldFiles.keys()) if (!newFiles.has(name)) result.push('Removed ' + name)
  if (
    [...oldFiles.keys()].filter((k) => newFiles.has(k)).join() !==
    [...newFiles.keys()].filter((k) => oldFiles.has(k)).join()
  )
    result.push('Changed source file order')
  return result
}

export type Impact = {
  kind: 'Locked decision' | 'Document link' | 'Tool connection' | 'Game editor' | 'World guide' | 'Playtest check'
  name: string
  detail: string
}
function dependencies(before: Project, after: Project) {
  const a = currentGame(before),
    b = currentGame(after)
  const result: Impact[] = []
  const byId = new Map(after.cartridges?.map((c) => [c.id, c]))
  if (a)
    for (const system of a.systems || []) {
      const target = b?.systems?.find((v) => v.key === system.key)
      if (!target || !sameSchema(system, target))
        result.push({
          kind: 'Game editor',
          name: system.title,
          detail: target ? 'The fields or layout will change.' : 'This editor will leave Project tools.',
        })
    }
  if (a && a !== b) {
    for (const test of before.playtests || []) {
      const { expect } = test
      if (test.gameId !== a.id || expect.kind !== 'state') continue
      const stillExpected = after.playtests?.some(
        (other) =>
          other.id === test.id &&
          other.gameId === a.id &&
          other.expect.kind === 'state' &&
          other.expect.system === expect.system &&
          other.expect.state === expect.state,
      )
      if (!stillExpected) continue
      const system = a.systems?.find((s) => s.key === expect.system)
      if (system?.kind !== 'behavior') continue
      const previous = system.value.find((s) => s.id === expect.state)
      const changed = b?.systems?.find((s) => s.key === expect.system)
      if (
        !previous ||
        (b?.id === a.id && changed?.kind === 'behavior' && changed.value.some((s) => s.id === expect.state))
      )
        continue
      result.push({
        kind: 'Playtest check',
        name: test.name,
        detail:
          'This check expects “' +
          previous.label +
          '” in ' +
          system.title +
          '. Choose a new final state in Playtest checks after applying.',
      })
    }
  }
  if (a !== b)
    for (const preset of before.experiments || []) {
      if (preset.gameId !== a?.id) continue
      try {
        resolveExperiment(before, preset)
      } catch {
        continue
      }
      try {
        resolveExperiment(after, preset)
      } catch {
        result.push({
          kind: 'Tool connection',
          name: preset.title,
          detail: 'This saved experiment will need to be reconnected in the Comparison lab.',
        })
      }
    }
  for (const tool of before.cartridges || []) {
    if (tool.kind !== 'tool') continue
    const next = byId.get(tool.id)
    if (!next) continue
    const linked = resolveEditor(before, tool.editor)
    if (linked && !resolveEditor(after, next.editor)) {
      result.push({
        kind: 'Tool connection',
        name: tool.title,
        detail: tool.editor?.inputs?.length
          ? 'This tool depends on ' +
            [linked.title, ...tool.editor.inputs.map((s) => s.title)].join(', ') +
            '. Reconnect it to edit the game again.'
          : 'This tool will lose its connection to ' + linked.title + '.',
      })
    }
    const links = resolveLinks(after, next)
    for (const prev of resolveLinks(before, tool)) {
      if (brokenLink(prev)) continue
      const future = links.find(
        (other) => other.link.control === prev.link.control && other.link.setting === prev.link.setting,
      )
      if (!future || brokenLink(future))
        result.push({
          kind: 'Tool connection',
          name: tool.title,
          detail: 'This tool will no longer control ' + prev.to!.label + '.',
        })
    }
  }
  return result
}

// Compare linked facts and declared schemas. Free-form design text is shown
// to the director and the model, never treated as a machine-checked rule.
export function impact(before: Project, after: Project) {
  const warnings = dependencies(before, after)
  const facts = gameFields(before),
    next = gameFields(after)
  const a = currentGame(before),
    b = currentGame(after)
  for (const section of before.sections) {
    if (!section.factKeys?.length) continue
    if (
      section.locked &&
      section.factKeys.some((k) => k.startsWith('check/')) &&
      a &&
      b &&
      a !== b &&
      systemVersion(a) !== systemVersion(b)
    ) {
      const checks = linkedChecks(before, section)
      if (checks.length)
        warnings.push({
          kind: 'Locked decision',
          name: section.title,
          detail:
            'Test the change against ' +
            checks
              .slice(0, 3)
              .map((row) => row.check.name)
              .join(', ') +
            (checks.length > 3 ? ' and ' + (checks.length - 3) + ' more' : '') +
            '.',
        })
    }
    const remaining = new Map(liveValues(section, next).map((f) => [f.id, f]))
    for (const field of liveValues(section, facts)) {
      const target = remaining.get(field.id)
      if (!target) {
        warnings.push({
          kind: section.locked ? 'Locked decision' : 'Document link',
          name: section.title,
          detail: field.label + ' will no longer have a live value.',
        })
        continue
      }
      if (!section.locked) continue
      const system = a?.systems?.find((s) => 'system/' + a.id + '/' + s.key === field.id)
      const newer = b?.systems?.find((s) => s.key === system?.key)
      const data = system && newer ? systemDiff(system, newer) : []
      const media =
        a?.models?.find((s) => 'model/' + a.id + '/' + s.key === field.id) ??
        a?.sounds?.find((s) => 'sound/' + a.id + '/' + s.key === field.id)
      const updated =
        media && (b?.models?.find((s) => s.key === media.key) ?? b?.sounds?.find((s) => s.key === media.key))
      const replaced =
        media &&
        updated &&
        ('geometry' in media && 'geometry' in updated
          ? media.geometry !== updated.geometry
          : 'audio' in media && 'audio' in updated && media.audio !== updated.audio)
      const art = a?.assets?.find((s) => 'art/' + a.id + '/' + s.key === field.id)
      const nextArt = art && b?.assets?.find((s) => s.key === art.key)
      const detail =
        art && nextArt && systemVersion(art) !== systemVersion(nextArt)
          ? 'The linked artwork or animation will change.'
          : data.length
            ? data[0] + (data.length > 1 ? ' (+' + (data.length - 1) + ' more)' : '')
            : replaced
              ? 'The linked file will be replaced.'
              : field.value !== target.value
                ? field.value + ' → ' + target.value
                : ''
      if (detail)
        warnings.push({ kind: 'Locked decision', name: section.title, detail: field.label + ' · ' + detail })
    }
  }
  if (before.world && after.world) {
    const old = worldIndex(before)
    for (const item of worldIndex(after).missing) {
      const previous = old.items.get(item.id)
      if (previous && !previous.missing)
        warnings.push({
          kind: 'World guide',
          name: previous.title,
          detail: 'Its world notes or relationships will need to be reconnected.',
        })
    }
  }
  return warnings
}
function short(text: string) {
  return text.length <= 240 ? text : text.slice(0, 239) + '…'
}
export function describeChange(before: Project, next: Project) {
  const prior = currentGame(before),
    game = currentGame(next)
  const details: string[] = []
  if (prior !== game || next.game !== before.game || next.concept !== before.concept) {
    if (game && game.id === prior?.id) details.push(...changes(prior, game, true))
    else if (game) {
      details.push('Playable game · ' + game.title, game.description)
      if (game.systems?.length) details.push('Project tools · ' + game.systems.map((s) => s.title).join(', '))
    } else {
      const old = new Map(gameFields(before).map((f) => [f.id, f]))
      for (const field of gameFields(next)) {
        const value = old.get(field.id)?.value
        if (value !== field.value) details.push(field.label + ' · ' + (value ? value + ' → ' : '') + field.value)
      }
    }
  }
  if (before.cartridges !== next.cartridges) {
    const old = new Map(before.cartridges?.map((c) => [c.id, c]))
    for (const tool of next.cartridges || []) {
      if (tool.kind !== 'tool') continue
      const previous = old.get(tool.id)
      if (tool === previous) continue
      if (!previous) details.push(tool.description)
      else details.push(...changes(previous, tool, true))
      if (
        tool.editor &&
        (tool.editor.gameId !== previous?.editor?.gameId || tool.editor.system.key !== previous.editor.system.key)
      )
        details.push('Edits ' + tool.editor.system.title)
      if ((tool.editor?.editableInputs ?? []).join() !== (previous?.editor?.editableInputs ?? []).join()) {
        const enabled = tool.editor?.inputs?.filter((s) => tool.editor?.editableInputs?.includes(s.key))
        details.push(
          enabled?.length
            ? 'Also edits ' + enabled.map((s) => s.title).join(', ')
            : 'Removed additional editing access',
        )
      }
      if (
        (tool.editor?.inputs || []).map((s) => s.key).join() !==
        (previous?.editor?.inputs || []).map((s) => s.key).join()
      )
        details.push(
          tool.editor?.inputs?.length
            ? 'Reads ' + tool.editor.inputs.map((s) => s.title).join(', ')
            : 'Removed additional game data',
        )
    }
  }
  if (before.sections !== next.sections) {
    const prior = new Map(before.sections.map((s) => [s.id, s]))
    for (const s of next.sections) {
      const old = prior.get(s.id)
      if (!old) details.push('New section · ' + s.title)
      else if (old.body !== s.body || old.title !== s.title) details.push('Updated section · ' + s.title)
      else if (old.locked !== s.locked) details.push((s.locked ? 'Locked · ' : 'Unlocked · ') + s.title)
      else if (old.status !== s.status) details.push(s.title + ' · ' + old.status + ' → ' + s.status)
      prior.delete(s.id)
    }
    for (const s of prior.values()) details.push('Removed section · ' + s.title)
  }
  if (before.world !== next.world && JSON.stringify(before.world) !== JSON.stringify(next.world)) {
    details.push(
      'World guide · ' +
        (next.world?.notes.length || 0) +
        ' notes · ' +
        (next.world?.links.length || 0) +
        ' relationships',
    )
  }
  if (next.checkResults && next.checkResults !== before.checkResults)
    for (const row of next.checkResults) {
      const c = next.playtests?.find((c) => c.id === row.id)
      if (c && !before.checkResults?.includes(row))
        details.push(c.name + ' · ' + (row.passed ? 'Passed' : 'Failed') + ' · ' + row.detail)
    }
  if (!details.length) return
  const items = details.slice(0, 10).map(short)
  if (details.length > 10) items.push('And ' + (details.length - 10) + ' other changes')
  return items
}
export function linkedBrief(section: Project['sections'][number], facts: ReturnType<typeof gameFields>) {
  if (!section.factKeys?.length) return
  return liveValues(section, facts)
    .map((f) => short(f.label + ' = ' + f.value))
    .slice(0, 6)
}
