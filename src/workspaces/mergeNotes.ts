import type { Card } from '../types'

// Two tabs can independently pick the same free slot. Only move a note
// unique to the editing tab, never an existing layer or its drawing.
export function spreadNotes(cards: Card[], tab: Card[], saved: Card[], eligible: Set<string>) {
  const here = new Set(tab.map((c) => c.id))
  const there = new Set(saved.map((c) => c.id))
  const isNote = (c: Card) => c.kind === 'note' || c.kind === 'text'
  const overlap = (a: Card, b: Card, gap = 0) =>
    a.x < b.x + b.w + gap && a.x + a.w + gap > b.x && a.y < b.y + b.h + gap && a.y + a.h + gap > b.y
  const moves: { note: Card; anchor: Card; to: Card }[] = []
  const result = [...cards]
  // Keep work bounded even for a very large imported board.
  for (let i = 0; i < cards.length; i++) {
    const note = cards[i]
    if (
      !eligible.has(note.id) ||
      !isNote(note) ||
      note.locked ||
      note.rotate ||
      !here.has(note.id) ||
      there.has(note.id)
    )
      continue
    const anchor = cards.find(
      (c) =>
        eligible.has(c.id) && !here.has(c.id) && there.has(c.id) && isNote(c) && c.x === note.x && c.y === note.y,
    )
    if (!anchor || tab.some((c) => c.id !== note.id && overlap(note, c))) continue
    const width = Math.max(note.w, anchor.w) + 40
    const height = Math.max(note.h, anchor.h) + 40
    for (const [dx, dy] of [
      [1, 0],
      [0, 1],
      [-1, 0],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
      [2, 0],
      [0, 2],
      [-2, 0],
      [0, -2],
    ]) {
      const to = { ...note, x: note.x + width * dx, y: note.y + height * dy }
      if (
        Math.max(Math.abs(to.x), Math.abs(to.y)) > 100000 ||
        result.some((c) => c.id !== note.id && overlap(to, c, 26))
      )
        continue
      result[i] = to
      moves.push({ note, anchor, to })
      break
    }
  }
  return { cards: result, moves }
}
