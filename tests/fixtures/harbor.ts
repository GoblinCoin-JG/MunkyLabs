import { createConcept, note } from '../../src/model.ts'
import type { Link } from '../../src/types.ts'
export function harbor() {
  const p = createConcept('Last ferry', 'Find a safe way to cross the inlet.')
  const entries = [
    ['pier', 'Pier', 'The last boat is waiting. Decide how to leave the village.'],
    ['shop', 'Ticket office', 'You pick up a ferry ticket.'],
    ['island', 'Island', 'Your ticket opens the gate. You reached the night market.'],
    ['home', 'Home', 'The village lights come on as you walk home.'],
    ['extra', 'Unrelated', 'This card should not appear in the playable data.'],
  ]
  p.cards = entries.map(([id, title, body], i) => ({ ...note(title, body, i * 360, i === 2 ? 260 : 0), id }))
  const l = (id: string, from: string, to: string, label: string, requires?: string): Link => ({
    id,
    from,
    to,
    label,
    ...(requires ? { requires } : {}),
  })
  p.links = [
    l('a', 'pier', 'shop', 'Get a ticket'),
    l('b', 'shop', 'pier', 'Back to the pier'),
    l('c', 'pier', 'island', 'Take the ferry', 'shop'),
    l('d', 'pier', 'home', 'Walk home'),
  ]
  p.storyStart = 'pier'
  return p
}
