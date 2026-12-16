import type { Card, Project, Section } from '../types'
import { download, kinds } from '../model.ts'
import { sameWorld, mission } from '../director/types.ts'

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

// Keep the document and exported brief in sync with saved values, including changes from Codex.
export function gameFacts(p: Project) {
  const g = p.game
  const fields: Record<string, string> = { Template: kinds[g.kind] }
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
  fields['Time of day'] = capitalize(g.timeOfDay || 'day')
  fields.Sky = g.sky
  fields.Accent = g.accent
  fields.Seed = String(g.seed)
  return fields
}

export const referencesFor = (section: Section, p: Project) =>
  p.cards.filter((c) => section.cardIds?.includes(c.id))

export const liveValues = (section: Section, values: Record<string, string>) =>
  Object.entries(values).filter(([k]) => section.factKeys?.includes(k))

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

export async function designMarkdown(p: Project, workspace = false) {
  const output = ['# ' + prose(p.name), 'Game design document · ' + new Date().toLocaleDateString()]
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
  const references: string[] = []
  await image(coverFor(p))
  if (intro(p)) output.push(prose(intro(p)))
  const values = gameFacts(p)
  for (const s of p.sections) {
    output.push(
      '## ' + prose(s.title),
      '**' + s.status + '**' + (s.locked ? ' · Locked' : ''),
      prose(sectionText(s, p)),
    )
    const links = liveValues(s, values).map(([k, v]) => '**' + k + '** ' + prose(v))
    if (links.length) output.push(links.join(' · '))
    const cards = referencesFor(s, p)
    if (cards.length) output.push('References — ' + cards.map((c) => prose(cardLabel(c))).join(', '))
  }

  output.push('## Current game', prose(p.game.title))
  if (p.game.objective) output.push(prose(p.game.objective))
  output.push(
    Object.entries(values)
      .map(([k, v]) => '- **' + k + '**  ' + prose(v))
      .join('\n'),
  )
  if (p.tools.length) output.push('### Custom tools', p.tools.map((t) => '- ' + prose(t.title)).join('\n'))

  if (p.cartridges?.length) {
    output.push('## Codex builds')
    for (const c of p.cartridges) {
      output.push('### ' + prose(c.title), c.kind === 'game' ? 'Custom game' : 'Visual tool', prose(c.description))
      output.push(...c.controls.map((c) => '- ' + prose(c.label) + ' · ' + c.value))
    }
  }
  if (p.beats.length) output.push('## Storyboard')
  for (const [i, beat] of p.beats.entries()) {
    output.push('### ' + (i + 1) + '. ' + prose(beat.title))
    if (beat.waypoint && sameWorld(beat, p.game)) output.push('Mission waypoint')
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
    const linked = linkedTitles(p, card)
    if (linked.length) output.push('Linked to ' + linked.map(prose).join(', '))
  }
  if (p.log.length) {
    output.push(
      '## Project history',
      p.log
        .slice()
        .sort((a, b) => b.at - a.at)
        .map((e) => '- ' + new Date(e.at).toLocaleString() + ' — ' + prose(e.reason))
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
