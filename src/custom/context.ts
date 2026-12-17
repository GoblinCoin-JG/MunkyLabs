import { readExclusions, type Category } from '../ai/sharing.ts'
import { requirement } from '../director/mission.ts'
import { linkedChecks, recordedText } from '../book/results.ts'
import { follow } from '../book/watch.ts'
import { worldDescription } from '../book/world.ts'
import { gameFields } from '../book/model.ts'
import { linkedBrief } from '../book/continuity.ts'
import { systemSummary } from '../engine/cartridge/systems.ts'
import type { Project } from '../types'
import { currentGame } from '../model.ts'
import { testSummary } from '../checks/model.ts'
import { contextLimit } from '../ai/cartridge.ts'
import { editableValues } from '../ai/data.ts'

export type GameEdit = {
  id: string
  task?: import('../book/taskTicket').TaskTicket
  mission?: boolean
  plans?: string[]
}

// The server sees a bounded working brief, never a dump of stored images or
// unrelated code. Keep each entry whole so the JSON is valid even for large projects.
export function sourceContext(project: Project, query?: string, exclude: Category[] = readExclusions(project.id)) {
  const share = (name: Category) => !exclude.includes(name)
  const game = currentGame(project)
  const omitted: Record<string, number> = {}
  function clip(value: string, max: number) {
    // Bound the serialized length, including quotes, newlines and other escapes.
    let text = value.slice(0, max)
    while (JSON.stringify(text).length > max + 2) text = text.slice(0, Math.floor(text.length * 0.8))
    return text.length === value.length ? text : text.trimEnd() + '…'
  }
  const { waypoints, level, ...settings } = project.game
  const summary = {
    project: clip(project.name, 120),
    concept: !!project.concept,
    premise: share('project') ? clip(project.description, 1800) : undefined,
    direction: share('project') && project.artNotes ? clip(project.artNotes, 800) : undefined,
    gamePalette: share('project') ? project.gamePalette : undefined,
    studioTheme: share('project')
      ? {
          accent: project.accent,
          board: project.board,
          font: clip(project.font, 80),
          backdrop: project.backdrop,
          cover:
            project.theme === 'plain'
              ? 'hidden'
              : project.cover && project.theme !== 'scene'
                ? 'project'
                : 'scenery',
        }
      : undefined,
    currentGame: game
      ? {
          title: clip(game.title, 120),
          description: clip(game.description, 700),
          playtests: (share('checks') ? project.playtests : undefined)
            ?.filter((c) => c.gameId === game.id)
            .slice(0, 4)
            .map((c) => clip(testSummary(c), 310)),
          controls: game.controls.map((c) => ({ ...c, label: clip(c.label, 70) })),
          systems: game.systems?.map((s) => ({
            key: s.key,
            kind: s.kind,
            title: clip(s.title, 64),
            summary: systemSummary(s),
            sample: share('samples') ? clip(JSON.stringify(s.value), 250) : undefined,
          })),
          modules: game.modules?.map((m) => m.name),
          models: game.models?.map(({ key, title }) => ({ key, title: clip(title, 100) })),
          sounds: game.sounds?.map(({ key, title }) => ({ key, title: clip(title, 100) })),
          sprites: game.assets?.map(({ key, title, sheet }) => ({
            key,
            title: clip(title, 100),
            clips: sheet?.clips.map((c) => c.name),
          })),
        }
      : project.concept
        ? null
        : {
            ...settings,
            title: clip(settings.title, 120),
            objective: settings.objective && clip(settings.objective, 250),
            waypointCount: waypoints?.length,
            level: share('samples') && level?.kind === settings.kind ? level : undefined,
          },
  }

  // Reserve space for omitted counts and collection names. Protect a share of the
  // budget for each kind of evidence so a long document cannot erase recent edits.
  if (
    JSON.stringify(summary).length > contextLimit * 0.55 &&
    summary.currentGame &&
    'systems' in summary.currentGame
  ) {
    for (const item of summary.currentGame.systems || []) if (item.sample) item.sample = clip(item.sample, 50)
    summary.currentGame.playtests = summary.currentGame.playtests?.slice(0, 1)
  }
  let available = contextLimit - JSON.stringify(summary).length - 512
  function include<T, R>(key: string, entries: T[], share: number, describe: (entry: T) => R) {
    const selected: R[] = []
    let remaining = Math.floor(available * share)
    for (const entry of entries) {
      const detail = describe(entry)
      const size = JSON.stringify(detail).length + 1
      if (size > remaining) break
      selected.push(detail)
      remaining -= size
      available -= size
    }
    if (selected.length < entries.length) omitted[key] = entries.length - selected.length
    return selected
  }
  const editable =
    share('samples') && query && game?.systems?.length
      ? editableValues(game.systems, query, Math.min(4000, Math.floor(available * 0.32)))
      : undefined
  if (editable) available -= JSON.stringify(editable).length
  const priority = (s: Project['sections'][number]) => (s.locked ? 0 : s.status === 'Proposed' ? 2 : 1)
  const sections = share('design') ? [...project.sections].sort((a, b) => priority(a) - priority(b)) : []
  const includeFact = (id: string) =>
    (share('checks') || !id.startsWith('check/')) && (share('samples') || !id.startsWith('field/'))
  const facts = sections.length ? gameFields(project).filter((f) => includeFact(f.id)) : []
  const read = follow(project, facts)
  const protect = sections.filter((s) => s.locked).length
  const excerpt = Math.max(200, Math.min(1800, Math.floor((available * 0.48) / Math.max(1, protect)) - 330))
  const design = include('design', sections, 0.48, (section) => {
    const { title, body, status, locked } = section
    const shared = {
      ...section,
      cardIds: share('cards') ? section.cardIds : undefined,
      factKeys: section.factKeys?.filter(includeFact),
    }
    const { changed, missing } = read(shared)
    const issues = [...changed, ...missing]
    const recordedChecks =
      share('checks') && project.checkResults?.length
        ? linkedChecks(project, section)
            .filter(({ check }) =>
              project.checkResults?.some((r) => r.id === check.id && r.gameId === check.gameId),
            )
            .slice(0, 3)
            .map(({ check }) => clip(check.name + ' · ' + recordedText(project, check), 220))
        : []
    return {
      title: clip(title, 120),
      body: clip(body, locked ? excerpt : 850),
      review: issues.length ? issues.slice(0, 2).map((s) => clip(s, 120)) : undefined,
      status,
      locked,
      linkedValues: linkedBrief(shared, facts)?.map((s) => clip(s, 130)),
      ...(recordedChecks.length ? { recordedChecks } : {}),
    }
  })
  const locked = sections.filter((s) => s.locked).length
  if (locked > design.length) omitted.lockedDecisions = locked - design.length
  const world =
    share('world') && project.world
      ? include('world', worldDescription(project), 0.18, (entry) => clip(entry, 320))
      : undefined
  const taskRank = { 'In progress': 0, 'In review': 1, Planned: 2, Done: 3 }
  const plan =
    share('tasks') && project.tasks?.length
      ? include(
          'production',
          [...project.tasks].sort((a, b) => taskRank[a.phase] - taskRank[b.phase]),
          0.24,
          (task) => ({
            title: clip(task.title, 100),
            stage: task.phase,
            goal: clip(task.goal, 210),
            details: task.phase === 'In progress' ? clip(task.details, 350) : undefined,
            waitingFor: task.after
              .map((id) => project.tasks!.find((t) => t.id === id))
              .filter((t) => t && t.phase !== 'Done')
              .slice(0, 3)
              .map((t) => clip(t!.title, 95)),
          }),
        )
      : undefined
  const history = include('history', share('history') ? project.log : [], 0.16, ({ at, reason, details }) => ({
    at,
    reason: clip(reason, 160),
    changes: details?.slice(0, 4).map((d) => clip(d, 150)),
  }))
  const discussion = include(
    'discussion',
    share('discussion') ? [...project.messages].reverse() : [],
    0.32,
    ({ role, text, applied, dismissed }) => ({
      role,
      text: clip(text, 500),
      applied,
      dismissed,
    }),
  ).reverse()
  const tools = share('tools') ? (project.cartridges || []).filter((c) => c.kind === 'tool') : []
  const bindings = (project.toolBindings || []).filter((b) => b.gameId === game?.id)
  const linked = new Set(bindings.map((b) => b.toolId))
  tools.sort((a, b) => Number(linked.has(b.id)) - Number(linked.has(a.id)))
  const toolSummary = include('tools', tools, 0.3, (tool) => ({
    title: clip(tool.title, 120),
    controls: tool.controls.map((c) => c.key),
    reads: tool.editor && tool.editor.gameId === game?.id ? tool.editor.inputs?.map((s) => s.key) : undefined,
    editableInputs: tool.editor && tool.editor.gameId === game?.id ? tool.editor.editableInputs : undefined,
    edits: tool.editor?.gameId === game?.id ? tool.editor?.system.key : undefined,
    linkedSettings: bindings.filter((b) => b.toolId === tool.id).map((b) => [b.control, b.setting]),
  }))
  const tuning =
    share('tools') && !game && !project.concept
      ? include('tuning', project.tools, 0.2, (tool) => ({
          title: clip(tool.title, 120),
          settings: tool.keys,
        }))
      : undefined
  const steps = project.beats.filter((b) => b.objective)
  const storyboard = include('storyboard', share('storyboard') ? [...project.beats].reverse() : [], 0.55, (b) => ({
    title: clip(b.title, 120),
    notes: clip(b.notes, 400),
    waypoint: b.waypoint,
    subject: b.subject && {
      object: clip(b.subject.object, 80),
      layout: b.subject.layout,
      pixel: b.subject.screen ? [b.subject.screen.x, b.subject.screen.y] : undefined,
    },
    objective: b.objective && {
      goal: clip(b.objective.goal, 140),
      unlock: clip(requirement(steps, steps.indexOf(b)), 240),
      trigger: clip(b.objective.trigger, 120),
      outcome: clip(b.objective.outcome, 120),
      target: clip(b.objective.target, 80),
    },
    location: b.state && { x: b.state.x, y: b.state.y, z: b.state.z, yaw: b.state.yaw },
  })).reverse()
  const gallery = include(
    'gallery',
    share('cards') ? [...(project.references || [])].reverse() : [],
    0.4,
    (ref) => ({
      title: clip(ref.title, 120),
      colors: ref.colors.slice(0, 8),
    }),
  )
  const references = include('references', share('cards') ? [...project.cards].reverse() : [], 1, (c) => ({
    title: clip(c.title, 120),
    text: c.text && clip(c.text, 300),
    colors: c.colors?.slice(0, 8),
  })).reverse()
  return JSON.stringify({
    ...summary,
    editable,
    design,
    production: plan,
    world,
    history,
    discussion,
    tools: toolSummary,
    tuning,
    storyboard,
    gallery,
    references,
    omitted,
  })
}
