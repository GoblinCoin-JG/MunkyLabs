import { boardFromCells, lightCells, readLevel, solveLights, type PuzzleBoard } from '../engine/levels.ts'

export type LightFix = { board: PuzzleBoard; changed: number[]; moves: number }

// A design change flips a single starting light. It is separate from a
// player move, which also flips the neighbors. For our four board sizes
// every impossible pattern is within two design changes of a nonempty,
// playable board. The tests check that bound for every parity class.
export function lightFixes(board: PuzzleBoard): LightFix[] {
  if (!readLevel(board, true) || solveLights(board.rows)) return []
  const cells = lightCells(board.rows)
  const choices: LightFix[] = []
  function consider(changed: number[]) {
    const trial = [...cells]
    for (const i of changed) trial[i] = !trial[i]
    const candidate = boardFromCells(trial, board.rows.length)
    const moves = solveLights(candidate.rows)?.length
    if (moves) choices.push({ board: candidate, changed, moves })
  }
  for (let i = 0; i < cells.length; i++) consider([i])
  if (!choices.length)
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) consider([i, j])

  // With equally small edits, prefer retaining lights the creator painted.
  const removed = (fix: LightFix) => fix.changed.filter((i) => cells[i]).length
  return choices.sort((a, b) => removed(a) - removed(b) || a.moves - b.moves)
}
