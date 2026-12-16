import { taskTargets, inspectTask } from './production.ts'
import { resolveExperiment } from '../custom/savedExperiments.ts'
import { variableName, experimentValues, valueLabel } from '../custom/experiment.ts'
import { paletteText } from '../art/palette.ts'
import { requirement } from '../director/mission.ts'
import type { Card, Project, Section } from '../types'
import type { Cartridge } from '../engine/cartridge/guide'
import { currentGame, download, gameLabel } from '../model.ts'
import { activeLevel, solveLights, levelNames } from '../engine/levels.ts'
import { sameWorld, mission } from '../director/types.ts'
import { seconds } from '../engine/cartridge/media.ts'
import { follow } from './watch.ts'
import { worldIndex, worldDescription } from './world.ts'
import { checkLink, linkedChecks, recordedText } from './results.ts'
import { expected, testSummary } from '../checks/model.ts'
import { systemSummary, editableExtras, readOnlyExtras } from '../engine/cartridge/systems.ts'
import { displayValue, resolveBinding } from '../workshop/systems.ts'
import { accepts, withGameValues } from '../custom/bindings.ts'

export const coverFor = (p: Project) => p.cover || p.cards.find((c) => c.image)?.image
export const cardLabel = (card: Card) =>
  card.title.trim() ||
  { note: 'Note', text: 'Text', palette: 'Palette', image: 'Image', drawing: 'Sketch' }[card.kind]

export function linkedTitles(p: Project, card: Card) {
  return p.links
    .filter((link) => link.from === card.id || link.to === card.id)
    .map((link) => p.cards.find((c) => c.id === (link.from === card.id ? link.to : link.from)))
    .filter((c): c is Card => !!c)
    .map(cardLabel)
}

const factor = (n = 1) => String(Math.round(n * 100) / 100) + '×'
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

// A displayed slider name can change across revisions. New sections follow
// the control's stable key, while older documents retain their label links.
type Fact = { id: string; label: string; value: string }
export function gameFields(p: Project): Fact[] {
  if (p.concept) return []
  const source = currentGame(p)
  if (source) {
    const facts = [
      { id: 'Game', label: 'Game', value: source.title },
      { id: 'Player', label: 'Player', value: gameLabel(p) },
    ]
    for (const control of source.controls) {
      let label = control.label
      while (facts.some((f) => f.label === label)) label += ' (' + control.key + ')'
      facts.push({ id: 'control/' + source.id + '/' + control.key, label, value: String(control.value) })
    }
    for (const item of source.assets || [])
      facts.push({
        id: 'art/' + source.id + '/' + item.key,
        label: 'Art · ' + item.title,
        value:
          item.key +
          (item.sheet
            ? ' · ' +
              item.sheet.columns +
              ' × ' +
              item.sheet.rows +
              ' · ' +
              item.sheet.clips.map((c) => c.name).join(', ')
            : ' · Still image'),
      })
    for (const check of p.playtests ?? [])
      if (check.gameId === source.id)
        facts.push({
          id: checkLink(check),
          label: 'Check · ' + check.name,
          value:
            expected(check.expect) +
            ' · ' +
            check.steps.length +
            (check.steps.length === 1 ? ' action' : ' actions'),
        })
    for (const m of source.models || []) {
      facts.push({
        id: 'model/' + source.id + '/' + m.key,
        label: m.title,
        value:
          '3D model · ' +
          m.key +
          ' · ' +
          (m.geometry.match(/^f /gm)?.length || 0).toLocaleString('en-US') +
          ' triangles · ' +
          m.color,
      })
    }
    for (const s of source.sounds || []) {
      facts.push({
        id: 'sound/' + source.id + '/' + s.key,
        label: s.title,
        value:
          'Sound · ' +
          s.key +
          ' · ' +
          seconds(s.audio).toFixed(1) +
          ' s · ' +
          Math.round(s.gain * 100) +
          '% volume',
      })
    }
    for (const s of source.systems || []) {
      facts.push({ id: 'system/' + source.id + '/' + s.key, label: s.title, value: systemSummary(s) })
      if (s.kind === 'fields')
        for (const f of s.fields)
          facts.push({
            id: 'field/' + source.id + '/' + s.key + '/' + f.key,
            label: s.title + ' · ' + f.label,
            value: displayValue(s.value[f.key]),
          })
    }
    return facts
  }
  const g = p.game
  const fields: Record<string, string> = { Template: gameLabel(p) }
  const route = mission(p.beats, g)
  if (g.kind !== 'puzzle') {
    fields.Speed = factor(g.speed)
    fields.Gravity = factor(g.gravity)
    if (g.kind.startsWith('flight')) {
      fields.Turning = factor(g.turning)
      fields.Boost = factor(g.boost)
    }
    fields.Density = factor(g.density)
    if (route.length) fields.Waypoints = String(route.length)
    else fields.Goal = String(g.goal)
    fields.Collectible = capitalize(g.collectible || 'letter')
  } else {
    const size = Math.max(2, Math.floor(Math.sqrt(g.goal)))
    fields.Grid = size + ' × ' + size
  }
  if (g.level?.kind === g.kind) {
    const level = activeLevel(g)
    const moves = level?.kind === 'puzzle' ? solveLights(level.rows)?.length : undefined
    fields[levelNames[g.kind]] = !level
      ? 'Saved at a different size'
      : level.kind === 'puzzle'
        ? 'Painted board · ' + moves + (moves === 1 ? ' move' : ' moves') + ' minimum'
        : level.kind === 'platformer'
          ? level.points.length + (level.points.length === 1 ? ' custom platform' : ' custom platforms')
          : route.length
            ? 'Saved path · Storyboard route active'
            : level.points.length + (level.points.length === 1 ? ' custom target' : ' custom targets')
  }
  fields['Time of day'] = capitalize(g.timeOfDay || 'day')
  fields.Sky = g.sky
  fields.Accent = g.accent
  fields.Seed = String(g.seed)
  return Object.entries(fields).map(([label, value]) => ({ id: label, label, value }))
}

// Derive links and values from the current revision. An older tool can outlive
// the game, or a single control can disappear when its source is revised.
export function toolDetails(p: Project) {
  const game = currentGame(p)
  const tools = p.cartridges?.filter((c) => c.kind === 'tool') ?? []
  const links = new Map<string, NonNullable<Project['toolBindings']>>()
  for (const link of p.toolBindings ?? []) {
    const group = links.get(link.toolId) ?? []
    group.push(link)
    links.set(link.toolId, group)
  }
  return tools.map((tool) => {
    const connections = (links.get(tool.id) ?? []).map((link) => {
      const control = tool.controls.find((c) => c.key === link.control)
      const target = game?.id === link.gameId && game.controls.find((c) => c.key === link.setting)
      if (target && control && accepts(control, target.value)) {
        const label = control.label === target.label ? target.label : control.label + ' → ' + target.label
        return label + ' · ' + target.value + ' in ' + game.title
      }
      return (control?.label || link.control) + ' → ' + link.setting + ' · Inactive'
    })
    if (tool.editor) {
      const current = resolveBinding(p, tool.editor)
      const s = current?.system
      connections.push(
        s ? 'Edits ' + s.title + ' · ' + systemSummary(s) : tool.editor.system.title + ' · Inactive',
      )
      if (current && editableExtras(current).length)
        connections.push(
          'Also edits ' +
            editableExtras(current)
              .map((s) => s.title)
              .join(', '),
        )
      if (current && readOnlyExtras(current).length)
        connections.push(
          'Reads ' +
            readOnlyExtras(current)
              .map((s) => s.title)
              .join(', '),
        )
    }
    return { tool: withGameValues(p, tool), connections }
  })
}

export const referencesFor = (section: Section, p: Project) =>
  p.cards.filter((c) => section.cardIds?.includes(c.id))

export const linkedField = (keys: string[], field: Fact) => keys.includes(field.id) || keys.includes(field.label)

export const liveValues = (section: Section, fields: Fact[]) =>
  fields.filter((field) => section.factKeys && linkedField(section.factKeys, field))

export function intro(p: Project) {
  return p.description && !p.sections.some((s) => s.body === p.description) ? p.description : ''
}

export function sectionText(section: Section, p: Project) {
  const lead = intro(p)
  return lead && section.body.startsWith(lead + '\n\n')
    ? section.body.slice(lead.length).trimStart()
    : section.body
}

// Embed local artwork at the end so the downloaded document remains portable and readable.
async function embed(src: string) {
  if (/^data:image\/(jpeg|png|gif|webp|avif);base64,[a-z0-9+/=]+$/i.test(src)) return src
  try {
    const url = new URL(src, window.location.href)
    if (url.origin !== location.origin || !/\.(png|jpe?g|gif|avif|webp)$/i.test(url.pathname)) return
    const res = await fetch(url)
    if (!res.ok) return
    const blob = await res.blob()
    if (!/^image\/(jpeg|png|gif|webp|avif)$/i.test(blob.type)) return
    return await new Promise<string | undefined>((resolve) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => resolve(undefined)
      reader.readAsDataURL(blob)
    })
  } catch {
    return undefined
  }
}

function prose(text: string) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/[\\_*#[\]~`|]/g, '\\$&')
    .replace(/\r?\n/g, '  \n')
}

// Take readings before a workspace replaces embedded artwork with its file paths.
// This keeps document warnings and playtest status identical in both exports.
export function documentReadings(p: Project) {
  const values = gameFields(p)
  const watch = follow(p, values)
  const readings = new Map(
    p.sections.map((s) => {
      const { changed, missing } = watch(s)
      const checks = linkedChecks(p, s).map(({ check }) => ({ name: check.name, result: recordedText(p, check) }))
      return [s.id, { changed, missing, checks }] as const
    }),
  )
  return {
    values,
    readings,
    targets: p.tasks?.length ? taskTargets(p) : new Map<string, import('./production.ts').Target>(),
  }
}

export async function designMarkdown(
  p: Project,
  workspace = false,
  { values, readings, targets } = documentReadings(p),
) {
  const output = [
    '# ' + prose(p.name),
    (p.concept ? 'Concept brief' : 'Game design document') + ' · ' + new Date().toLocaleDateString(),
  ]
  const media = new Map<string, string>()
  let missing = 0

  async function image(src?: string) {
    if (!src) return
    let ref = media.get(src)
    if (!ref) {
      const data = workspace ? '../' + src : await embed(src)
      if (!data) {
        missing++
        return
      }
      ref = 'art-' + (media.size + 1)
      media.set(src, ref)
      references.push('[' + ref + ']: ' + data)
    }
    output.push('![Artwork][' + ref + ']')
  }

  async function artwork(assets: Cartridge['assets'], heading: string) {
    if (!assets?.length) return
    output.push(heading)
    for (const art of assets) {
      output.push('**' + prose(art.title) + '** · ' + art.key)
      await image(art.image)
    }
  }

  const references: string[] = []
  await image(coverFor(p))
  if (intro(p)) output.push(prose(intro(p)))
  for (const s of p.sections) {
    output.push(
      '## ' + prose(s.title),
      '**' + s.status + '**' + (s.locked ? ' · Locked' : ''),
      prose(sectionText(s, p)),
    )
    const { changed, missing, checks } = readings.get(s.id)!
    if (changed.length || missing.length)
      output.push('**Needs review**', [...changed, ...missing].map((text) => '- ' + prose(text)).join('\n'))
    const links = liveValues(s, values).map(({ label, value }) => '**' + prose(label) + '** ' + prose(value))
    if (links.length) output.push(links.join(' · '))
    for (const { name, result } of checks)
      output.push('Recorded playtest · ' + prose(name) + ' · ' + prose(result))
    const cards = referencesFor(s, p)
    if (cards.length) output.push('References — ' + cards.map((c) => prose(cardLabel(c))).join(', '))
  }

  if (p.editorPlans?.length) {
    output.push('## Editor plans')
    for (const plan of p.editorPlans) {
      output.push('### ' + prose(plan.title), systemSummary(plan))
      if (plan.description) output.push(prose(plan.description))
      if (plan.kind === 'grid') output.push('Tiles · ' + plan.tiles.map((t) => prose(t.label)).join(', '))
      else if (plan.kind === 'scene' || plan.kind === 'stage')
        output.push('Roles · ' + plan.roles.map(prose).join(', '))
      else if (plan.kind === 'behavior')
        output.push('States · ' + plan.value.map((v) => prose(v.label)).join(', '))
      else output.push('Fields · ' + plan.fields.map((f) => prose(f.label)).join(', '))
    }
  }
  if (p.tasks?.length) {
    output.push('## Production plan')
    for (const t of p.tasks) {
      const { before, links } = inspectTask(p.tasks, t, targets)
      output.push('### ' + prose(t.title), '**' + t.phase + '**')
      if (t.details) output.push(prose(t.details))
      output.push('Done when · ' + prose(t.goal))
      if (before.length)
        output.push('After · ' + before.map((v) => prose(v.title) + ' (' + v.phase + ')').join(', '))
      if (links.length)
        output.push(
          links
            .map(
              ({ target, saved }) =>
                '- ' +
                (target
                  ? prose(target.kind + ' · ' + target.label + ' · ' + target.detail)
                  : 'Missing · ' + prose(saved.label)),
            )
            .join('\n'),
        )
    }
  }
  const game = currentGame(p)
  if (p.world) {
    const index = worldIndex(p)
    const records = worldDescription(p, index)
    if (records.length) output.push('## World guide', records.map((line) => '- ' + prose(line)).join('\n'))
  }
  const libraryItems = [...(p.mediaLibrary?.models ?? []), ...(p.mediaLibrary?.sounds ?? [])]
  if (p.artNotes || p.gamePalette || libraryItems.length) {
    output.push('## Art direction')
    if (p.artNotes) output.push(prose(p.artNotes))
    if (libraryItems.length)
      output.push(
        '### Project library',
        libraryItems
          .map(
            (item) =>
              '- ' +
              prose(item.title) +
              ('geometry' in item
                ? ' · 3D model · ' + item.color
                : ' · Sound clip · ' + seconds(item.audio).toFixed(1) + ' s'),
          )
          .join('\n'),
      )
    if (p.gamePalette) output.push('**Game palette**  ' + paletteText(p.gamePalette))
  }
  if (!p.concept) {
    output.push('## Current game', prose(p.name))
    if (game) output.push(prose(game.description))
    else if (p.game.objective) output.push(prose(p.game.objective))
    output.push(values.map(({ label, value }) => '- **' + prose(label) + '**  ' + prose(value)).join('\n'))
    const checks = p.playtests?.filter((c) => c.gameId === game?.id)
    if (checks?.length)
      output.push('### Playtest checks', checks.map((c) => '- ' + prose(testSummary(c))).join('\n'))
    const setups = p.experiments?.filter((e) => e.gameId === game?.id)
    if (setups?.length) {
      output.push('### Balance experiments')
      for (const e of setups) {
        let text = e.description
        try {
          const {
            selection: { variable, at, range, picked },
            checks,
            notes,
          } = resolveExperiment(p, e)
          text = [
            variableName(variable, at),
            'Values · ' +
              experimentValues(variable, at, range, picked)
                .map((n) => valueLabel(variable, n))
                .join(', '),
            'Checks · ' + checks.map((c) => c.name).join(', '),
            ...notes,
          ].join(' · ')
        } catch {
          text += ' · Reconnect this setup in the Comparison lab.'
        }
        output.push('- **' + prose(e.title) + '** · ' + prose(text))
      }
    }
    for (const s of game?.systems || []) {
      output.push('### ' + prose(s.title))
      if (s.description) output.push(prose(s.description))
      if (s.kind === 'grid') {
        output.push(
          s.tiles.map((t) => prose(t.key) + ' · ' + prose(t.label) + ' · ' + t.color).join(' / '),
          '~~~text\n' + s.value.join('\n') + '\n~~~',
        )
      } else {
        const rows = s.kind === 'fields' ? [s.value] : s.value
        output.push(
          rows
            .map(
              (item, i) =>
                i +
                1 +
                '. ' +
                s.fields.map((f) => prose(f.label) + ' ' + prose(displayValue(item[f.key]))).join(' · '),
            )
            .join('\n'),
        )
      }
    }
    await artwork(game?.assets, '### Game artwork')
    if (!game && p.tools.length)
      output.push('### Tuning tools', p.tools.map((t) => '- ' + prose(t.title)).join('\n'))
  }
  const tools = toolDetails(p)
  if (tools.length) {
    output.push('## Custom tools')
    for (const { tool: c, connections } of tools) {
      output.push('### ' + prose(c.title), prose(c.description))
      output.push(...c.controls.map((c) => '- ' + prose(c.label) + ' · ' + c.value))
      if (connections.length)
        output.push('#### Linked controls', connections.map((text) => '- ' + prose(text)).join('\n'))
      for (const item of [...(c.models || []), ...(c.sounds || [])])
        output.push('**' + prose(item.title) + '** · ' + item.key)
      await artwork(c.assets, '#### Tool artwork')
    }
  }
  const sceneSteps = p.beats.filter((b) => b.objective)
  if (p.beats.length) output.push('## Storyboard')
  for (const [i, beat] of p.beats.entries()) {
    output.push('### ' + (i + 1) + '. ' + prose(beat.title))
    if (!p.concept && !game && beat.waypoint && sameWorld(beat, p.game)) output.push('Mission waypoint')
    if (beat.objective) {
      const step = beat.objective
      output.push('**Unlock** ' + prose(requirement(sceneSteps, sceneSteps.indexOf(beat))))
      output.push('**Objective** ' + prose(step.goal), '**Trigger** ' + prose(step.trigger))
      if (step.target) output.push('**Target object** ' + prose(step.target))
      if (step.outcome) output.push('**Outcome** ' + prose(step.outcome))
    }
    await image(beat.image)
    if (beat.notes) output.push(prose(beat.notes))
  }
  if (p.cards.length) output.push('## Canvas references')
  for (const card of p.cards) {
    output.push('### ' + prose(cardLabel(card)))
    await image(card.image)
    if (card.kind === 'drawing' && !workspace) {
      const data = document.createElement('canvas')
      const scale = Math.min(2, 1200 / Math.max(card.w, card.h))
      data.width = card.w * scale
      data.height = card.h * scale
      const g = data.getContext('2d')!
      g.lineJoin = 'round'
      g.lineCap = 'round'
      g.strokeStyle = card.color || '#333333'
      g.lineWidth = 3 * scale
      for (const coord of card.text?.split(' ') || []) {
        const [x, y] = coord.split(',').map(Number)
        g.lineTo((x * data.width) / 1000, (y * data.height) / 1000)
      }
      g.stroke()
      await image(data.toDataURL())
    } else if (card.kind !== 'drawing' && card.text) output.push(prose(card.text))
    if (card.colors) output.push(card.colors.map(prose).join(' · '))
    if (p.storyStart === card.id) output.push('Opening scene of the canvas path')
    if (p.storyStart)
      for (const edge of p.links.filter((l) => l.from === card.id && !l.skip)) {
        const to = p.cards.find((c) => c.id === edge.to)
        const required = p.cards.find((c) => c.id === edge.requires)
        if (to)
          output.push(
            'Choice · ' +
              prose(edge.label?.trim() || cardLabel(to)) +
              ' → ' +
              prose(cardLabel(to)) +
              (required ? ' (visit ' + prose(cardLabel(required)) + ' first)' : '') +
              (edge.pin ? ' · Marker at ' + edge.pin.x + '%, ' + edge.pin.y + '%' : ''),
          )
      }
    const linked = linkedTitles(p, card)
    if (linked.length) output.push('Linked to ' + linked.map(prose).join(', '))
  }
  if (p.log.length) {
    output.push(
      '## Project history',
      p.log
        .slice()
        .sort((a, b) => b.at - a.at)
        .map(
          (e) =>
            '- ' +
            new Date(e.at).toLocaleString() +
            ' — ' +
            prose(e.reason) +
            (e.details || []).map((item) => '\n  - ' + prose(item)).join(''),
        )
        .join('\n'),
    )
  }
  return { markdown: output.join('\n\n') + '\n\n' + references.join('\n') + '\n', missing }
}

export async function exportBook(p: Project) {
  const { markdown, missing } = await designMarkdown(p)
  const filename = (p.name.replace(/[^\p{L}\p{N} -]/gu, '').trim() || 'Project') + ' - Design.md'
  download(markdown, filename, 'text/markdown;charset=utf-8')
  return missing
}
