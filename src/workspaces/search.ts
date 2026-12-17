import { levelNames } from '../engine/levels.ts'
import { levelId, designSummary } from '../workshop/levelDesign.ts'
import { toolConnections } from '../workshop/connections.ts'
import { paletteText } from '../art/palette.ts'
import { currentGame } from '../model.ts'
import { featureFor, status } from '../review/model.ts'
import { worldIndex } from '../book/world.ts'
import type { Project, View } from '../types.ts'

export type Link = {
  view:
    | View
    | 'visual'
    | 'game'
    | 'interview'
    | 'history'
    | 'progress'
    | 'settings'
    | 'files'
    | 'export'
    | 'organize'
    | 'fresh-tool'
    | 'player'
    | 'preview'
    | 'lab'
    | 'checks'
    | 'projects'
    | 'help'
    | 'connection'
    | 'world'
  tool?: string
  item?: string
}
export type Result = Link & {
  label: string
  group: string
  info: string
  body: string
  picture?: string
}
const clean = (v: string) => v.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

// Index human-authored text and playable data. Never stringify the project,
// generated source, encoded media, chat messages or workspace paths.
export function projectIndex(project: Project, preview?: { toolId?: string }) {
  const game = currentGame(project)
  const results: Result[] = []
  const add = (link: Link, label: string, group: string, info = '', body = '', picture?: string) => {
    results.push({ ...link, label, group, info, body, picture })
  }
  if (preview)
    add(
      { view: 'preview', tool: preview.toolId },
      'Review preview',
      'In progress',
      preview.toolId ? 'Custom tool' : 'Current game',
    )
  if (project.concept)
    add({ view: 'interview' }, 'Design interview', 'Start here', 'Shape your idea with four questions')
  add(
    { view: 'game' },
    project.concept ? 'Build game' : 'Current game',
    'Workspace',
    game?.title || project.name,
    project.description,
  )
  add({ view: 'canvas' }, 'Idea canvas', 'Workspace', project.cards.length + ' items')
  add({ view: 'overview' }, 'Overview', 'Workspace', 'Feature guide, feedback and Codex queue')
  const feature = featureFor(project)
  if (feature)
    add({ view: 'overview', item: 'guide' }, feature.title, 'Feature guide', feature.intent, feature.checks)
  for (const thread of project.feedback || []) {
    add(
      { view: 'overview', item: 'thread/' + thread.id },
      thread.body.slice(0, 100),
      'Feedback',
      thread.feature.title + ' · ' + status(thread),
      [thread.id, thread.body, ...thread.history.map((e) => [e.body, e.verify].join(' '))].join(' '),
    )
  }
  add({ view: 'doc' }, 'Design doc', 'Workspace', project.sections.length + ' sections')
  add(
    { view: 'doc', item: 'production/' },
    'Production plan',
    'Workspace',
    (project.tasks?.length || 0) + ' tasks',
    'tasks goals milestones progress',
  )
  for (const t of project.tasks || [])
    add(
      { view: 'doc', item: 'production/' + t.id },
      t.title,
      'Production task',
      t.phase,
      [t.details, t.goal, ...t.links.map((l) => l.label)].join(' '),
    )
  add(
    { view: 'world' },
    'World guide',
    'Workspace',
    'Characters, places, items and connections',
    'encyclopedia relationships',
  )
  if (project.world) {
    const guide = worldIndex(project)
    const relationships = new Map<string, string[]>()
    for (const e of guide.edges) {
      if (e.custom === undefined) continue
      const terms = [guide.items.get(e.from)?.title, e.label, guide.items.get(e.to)?.title].join(' ')
      for (const id of [e.from, e.to]) {
        let values = relationships.get(id)
        if (!values) relationships.set(id, (values = []))
        values.push(terms)
      }
    }
    for (const item of guide.all) {
      const links = relationships.get(item.id)?.join(' ')
      if (!item.note && !links) continue
      add(
        { view: 'world', item: item.id },
        item.title,
        'World guide',
        item.kind,
        [item.note?.body, links].join(' '),
        guide.covers.get(item.id) || item.picture,
      )
    }
  }
  add({ view: 'art' }, 'Art direction', 'Workspace', 'Compare references and choose a cover', project.artNotes)
  add(
    { view: 'art', item: 'palette/game' },
    'Game palette',
    'Art direction',
    'Set colors and test them in the game',
    project.gamePalette ? paletteText(project.gamePalette) : 'colors',
  )
  add({ view: 'storyboard' }, 'Storyboard', 'Workspace', project.beats.length + ' beats', 'mission sequence')
  add({ view: 'tools' }, 'Tool workshop', 'Workspace', 'Build and connect tools')
  if (
    game?.systems?.length ||
    project.experiments?.some((e) => e.gameId === game?.id) ||
    project.cartridges?.some((c) => c.kind === 'tool') ||
    (!game && !project.concept)
  )
    add({ view: 'organize' }, 'Arrange project tools', 'Workspace', 'Pin, reorder and hide tools in the sidebar')
  add(
    { view: 'tools', item: 'plan/' },
    'Plan an editor',
    'Workspace',
    'Design data before adding it to a game',
    'tool workshop layouts tables',
  )
  for (const plan of project.editorPlans || [])
    add(
      { view: 'tools', item: 'plan/' + plan.key },
      plan.title,
      'Editor plan',
      plan.description || 'Open in Tool workshop',
      plan.kind,
    )
  add({ view: 'fresh-tool' }, 'New custom tool', 'Workspace', 'Describe an editor for this project')
  if (game) {
    add(
      { view: 'checks' },
      'Playtest checks',
      'Workspace',
      'Replay inputs and inspect results',
      'test steps evidence verify',
    )
    add(
      { view: 'lab' },
      'Comparison lab',
      'Workspace',
      'Play two versions together',
      'compare prototypes tune controls',
    )
  }
  if (!project.concept) add({ view: 'play' }, 'Playtest', 'Workspace', 'Play the current game')
  for (const e of project.experiments || [])
    if (game?.id === e.gameId)
      add(
        { view: 'lab', item: e.id },
        e.title,
        'Balance experiment',
        e.description,
        'experiment balance saved tests',
      )
  for (const check of project.playtests || []) {
    if (check.gameId === game?.id)
      add(
        { view: 'play', item: check.id },
        check.name,
        'Playtest check',
        check.steps.length + ' actions',
        check.expect.kind === 'measurement'
          ? check.expect.name
          : check.expect.kind === 'state'
            ? check.expect.system + ' ' + check.expect.state
            : check.expect.kind,
      )
  }
  for (const s of game?.systems || []) {
    const link: Link = { view: 'tools', tool: 'system/' + s.key }
    add(
      link,
      s.title,
      'Game editor',
      s.kind,
      [s.key, s.description, ...(s.kind === 'grid' ? s.tiles : s.fields).map((f) => f.label)].join(' '),
    )
    if (
      s.kind === 'scene' ||
      s.kind === 'stage' ||
      s.kind === 'path' ||
      s.kind === 'table' ||
      s.kind === 'behavior'
    ) {
      s.value.forEach((row, i) => {
        const scene = s.kind === 'scene' || s.kind === 'stage' || s.kind === 'behavior'
        const label = String(
          row.label ||
            row.title ||
            row.name ||
            row.objective ||
            Object.values(row).find((v) => typeof v === 'string' && !String(v).startsWith('#')) ||
            'Row ' + (i + 1),
        )
        add(
          { ...link, item: scene ? String(row.id) : 'row/' + i },
          label,
          s.kind === 'behavior'
            ? 'Behavior state'
            : s.kind === 'stage'
              ? '2D object'
              : scene
                ? 'Scene object'
                : s.kind === 'path'
                  ? 'Waypoint'
                  : 'Table row',
          s.title + ' · ' + (scene ? row.id : 'Row ' + (i + 1)),
          Object.values(row).join(' '),
        )
      })
    }
  }
  for (const tool of project.cartridges || []) {
    if (tool.kind === 'tool') {
      const { state, access } = toolConnections(project, tool)
      add(
        { view: 'visual', tool: tool.id },
        tool.title,
        'Project tool',
        [state, ...access].join(' · '),
        tool.description,
      )
    }
  }
  if (!game && !project.concept) {
    const kind = project.game.kind
    add(
      { view: 'tools', tool: levelId(kind) },
      levelNames[kind],
      'Project tool',
      designSummary(project.game),
      kind === 'puzzle'
        ? 'board pattern lights solution'
        : kind === 'platformer'
          ? 'landing height width jump'
          : 'altitude course target route',
    )
    for (const tool of project.tools) add({ view: 'tools', tool: tool.id }, tool.title, 'Project tool')
  }
  for (const section of project.sections)
    add(
      { view: 'doc', item: section.id },
      section.title,
      'Design section',
      section.locked ? 'Locked · ' + section.status : section.status,
      section.body,
    )
  for (const beat of project.beats)
    add(
      { view: 'storyboard', item: beat.id },
      beat.title,
      'Storyboard',
      beat.objective?.goal || beat.subject?.object || 'Beat',
      [beat.notes, beat.subject?.object, ...Object.values(beat.objective || {})].join(' '),
      beat.image,
    )
  if (project.storyStart)
    for (const l of project.links) {
      if (!l.label?.trim() || l.skip) continue
      add(
        { view: 'canvas', item: l.from },
        l.label,
        'Canvas',
        'Choice',
        project.cards.find((c) => c.id === l.to)?.title,
      )
    }
  for (const card of project.cards)
    add(
      { view: 'canvas', item: card.id },
      card.title || 'Untitled item',
      'Canvas',
      card.kind,
      card.text,
      card.image,
    )
  add(
    { view: 'art', item: 'media/library' },
    'Model and sound library',
    'Workspace',
    'Import or reuse files',
    'art direction assets model audio clip',
  )
  for (const media of [...(project.mediaLibrary?.models ?? []), ...(project.mediaLibrary?.sounds ?? [])]) {
    add(
      { view: 'art', item: 'media/' + media.key },
      media.title,
      'geometry' in media ? 'Library model' : 'Library sound',
      'Model and sound library',
      media.key,
    )
  }
  for (const reference of project.references || [])
    add(
      { view: 'art', item: reference.id },
      reference.title,
      'Reference',
      'Art direction',
      reference.colors.join(' '),
      reference.image,
    )
  add({ view: 'settings' }, 'Studio settings', 'Project', 'Style, name and current game')
  add(
    { view: 'progress' },
    'Work in progress',
    'Project',
    'Preview and recover drafts',
    'unsent unfinished pending chat proposals staged files adjustments tool connections',
  )
  add({ view: 'history' }, 'Project history', 'Project', 'Save and restore versions')
  add({ view: 'files' }, 'Project files', 'Project', 'Source, assets and documentation')
  if (!project.concept) add({ view: 'interview' }, 'Design interview', 'Project', 'Explore your game concept')
  if (!project.concept)
    add(
      { view: 'player' },
      'Player setup',
      'Project',
      'Preview your export, start screen and touch controls',
      'title credit how to play score instructions',
    )
  add({ view: 'export' }, 'Export', 'Project', 'Playable game and project backup')
  add({ view: 'projects' }, 'Your projects', 'Project', 'Open the library', 'switch project import archive')
  add({ view: 'help' }, 'Help & shortcuts', 'Project', 'Studio guide', 'keyboard')
  add(
    { view: 'connection' },
    'Codex connection',
    'Project',
    'Check how the studio connects',
    'ChatGPT API local login',
  )
  return results.map((entry) => ({
    entry,
    title: clean(entry.label),
    meta: clean(entry.group + ' ' + entry.info),
    body: clean(entry.body),
  }))
}

export function findResults(index: ReturnType<typeof projectIndex>, raw: string) {
  const query = clean(raw)
  if (!query) return index.filter(({ entry }) => !entry.item).map(({ entry }) => entry)
  const terms = query.split(' ')
  return index
    .flatMap(({ entry, title, meta, body }) => {
      let score = title === query ? 50 : title.startsWith(query) ? 25 : 0
      for (const t of terms) {
        if (title.includes(t)) score += 8
        else if (meta.includes(t)) score += 3
        else if (body.includes(t)) score += 1
        else return []
      }
      return [{ entry, score }]
    })
    .sort((a, b) => b.score - a.score)
    .map((hit) => hit.entry)
}
