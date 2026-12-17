import type { StudioRequest } from './types.ts'
import type { Project, Message, View, Card } from '../types.ts'
import type { GameSystem } from '../engine/cartridge/systems.ts'
import { currentGame } from '../model.ts'
import { paletteText } from '../art/palette.ts'
import { sourceContext } from '../custom/context.ts'
import { readExclusions, type Category } from './sharing.ts'

export function chatRequest(
  p: Project,
  {
    space,
    q,
    keep,
    retry,
    connected,
    current,
    editing,
    exclude = readExclusions(p.id),
  }: {
    space: View
    q: Pick<Message, 'text' | 'image'>
    keep: boolean
    retry: boolean
    connected: boolean
    current?: Card | null
    editing?: GameSystem
    exclude?: Category[]
  },
): StudioRequest {
  const game = currentGame(p)
  return {
    project: p.name,
    game: p.game,
    concept: p.concept,
    currentGame:
      game &&
      [p.name, game.title, game.description, ...game.controls.map((c) => c.label + ' ' + c.value)].join(' · '),
    message: q.text,
    mode: p.mode,
    space: space === 'overview' ? undefined : space,
    focus:
      current && !keep
        ? [current.kind, current.title, current.text, current.colors?.join(' ')].join(' ')
        : editing
          ? 'Open game editor · ' + editing.title + ' (' + editing.key + ')'
          : undefined,
    context: connected
      ? sourceContext(retry ? { ...p, messages: p.messages.slice(0, -1) } : p, q.text, exclude)
      : [
          p.description,
          p.artNotes || '',
          p.gamePalette ? 'Game palette · ' + paletteText(p.gamePalette) : '',
          ...p.sections.map((s) => s.title + ' (' + s.status + (s.locked ? ', locked' : '') + ') ' + s.body),
          'Board: ' + p.cards.map((c) => c.title + ' ' + (c.text?.slice(0, 280) || '')).join(' | '),
          'Storyboard: ' + p.beats.map((b) => b.title + ' ' + b.notes).join(' | '),
          'Custom tools: ' +
            (p.cartridges || [])
              .filter((c) => c.kind === 'tool')
              .map((c) => c.title)
              .join(', '),
          game ? '' : 'Tools: ' + p.tools.map((t) => t.title + ' ' + t.keys.join(', ')).join(' | '),
        ].join('\n'),
    history:
      connected && exclude.includes('discussion')
        ? []
        : (retry ? p.messages.slice(0, -1) : p.messages).slice(-10).map(({ role, text }) => ({ role, text })),
    image: q.image,
  }
}
