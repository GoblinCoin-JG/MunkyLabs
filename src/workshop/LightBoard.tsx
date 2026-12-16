import { useState } from 'react'
import { lightFixes, type LightFix } from './lightFix'
import { ArrowLeft, ArrowRight, Brush, Check, Lightbulb, MousePointer2, Shuffle, Sun } from 'lucide-react'
import {
  switchLights,
  lightCells,
  boardFromCells,
  shuffledBoard,
  solveLights,
  type PuzzleBoard,
} from '../engine/levels'

export function LightBoard({
  board,
  seed,
  change,
}: {
  board: PuzzleBoard
  seed: number
  change: (v: PuzzleBoard) => void
}) {
  const [mode, select] = useState<'paint' | 'move'>('paint')
  const [step, show] = useState<number>()
  const n = board.rows.length
  const [options, propose] = useState<LightFix[]>([])
  const [index, choose] = useState(0)
  const fix = options[index]
  const cells = lightCells(fix?.board.rows ?? board.rows)
  const solution = solveLights(board.rows)
  const running = step !== undefined && solution?.length
  const reviewing = !!running || !!fix
  const position = running ? Math.min(step!, solution!.length) : 0
  const next = running ? solution![position] : undefined
  if (running) for (const at of solution!.slice(0, position)) switchLights(cells, n, at % n, Math.floor(at / n))
  function edit(i: number) {
    if (mode === 'move') switchLights(cells, n, i % n, Math.floor(i / n))
    else cells[i] = !cells[i]
    change(boardFromCells(cells, n))
  }
  const count = cells.filter(Boolean).length
  const location = (i: number) => 'row ' + (Math.floor(i / n) + 1) + ', column ' + ((i % n) + 1)
  function shuffle() {
    const key = Math.round(Math.random() * 2147483647)
    for (let i = 0; i < 30; i++) {
      const candidate = shuffledBoard(n, key + i)
      if (candidate.rows.join('') !== board.rows.join('')) {
        change(candidate)
        return
      }
    }
  }
  return (
    <div className="ld-layout">
      <div className="ld-sheet">
        <div className="ld-toolbar">
          <div className="ld-group" role="group" aria-label="Board tool">
            <button
              aria-pressed={mode === 'paint' && !reviewing}
              onClick={() => {
                propose([])
                show(undefined)
                select('paint')
              }}
            >
              <Brush />
              Paint lights
            </button>
            <button
              aria-pressed={mode === 'move' && !reviewing}
              onClick={() => {
                propose([])
                show(undefined)
                select('move')
              }}
            >
              <MousePointer2 />
              Make moves
            </button>
          </div>
          <label>
            Board size
            <select
              aria-label="Board size"
              value={n}
              disabled={reviewing}
              onChange={(e) => change(shuffledBoard(Number(e.target.value), seed))}
            >
              {[2, 3, 4, 5].map((size) => (
                <option key={size} value={size}>
                  {size} × {size}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="ld-gridwell">
          <div
            className="ld-grid"
            style={{ gridTemplateColumns: 'repeat(' + n + ',1fr)' }}
            role="group"
            aria-label={fix ? 'Proposed starting lights' : 'Starting lights'}
          >
            {cells.map((lit, i) => (
              <button
                key={i}
                disabled={reviewing}
                aria-pressed={lit}
                aria-label={'Light ' + location(i)}
                className={fix?.changed.includes(i) ? 'ld-repaired' : next === i ? 'suggested' : ''}
                onClick={() => edit(i)}
                onKeyDown={(e) => {
                  const delta = (
                    { ArrowLeft: -1, ArrowUp: -n, ArrowDown: n, ArrowRight: 1 } as Record<string, number>
                  )[e.key]
                  if (!delta) return
                  e.preventDefault()
                  const dest = i + delta
                  if (
                    dest < 0 ||
                    dest >= cells.length ||
                    (Math.abs(delta) === 1 && Math.floor(i / n) !== Math.floor(dest / n))
                  )
                    return
                  ;(e.currentTarget.parentElement?.children[dest] as HTMLButtonElement)?.focus()
                }}
              >
                {next === i ? <span>{position + 1}</span> : lit ? <Sun /> : <i />}
              </button>
            ))}
          </div>
        </div>
        <p className="ld-note">
          {fix
            ? 'The outlines mark the proposed changes. Your draft is unchanged.'
            : running
              ? next === undefined
                ? 'Solution complete. Your original board is unchanged.'
                : 'The outlined tile shows the next move. Your original board stays in the editor.'
              : mode === 'paint'
                ? 'Turn individual lights on or off. Use the arrow keys to move between tiles.'
                : 'Each press switches that tile and its neighbors, just like the player.'}
        </p>
      </div>
      <aside className="ld-side">
        <div className="ld-report">
          <div>
            <Lightbulb />
            {count} of {n * n} lit
          </div>
          {fix ? (
            <>
              <b>{fix.changed.length === 1 ? 'One light changes' : 'Two lights change'}</b>
              <div className="ld-changes" role="status">
                <strong>
                  Fix {index + 1} of {options.length}
                </strong>
                {fix.changed.map((i) => (
                  <span key={i}>
                    {cells[i] ? 'Turn on ' : 'Turn off '}
                    {location(i)}.
                  </span>
                ))}
                <span>
                  {fix.moves} {fix.moves === 1 ? 'move' : 'moves'} minimum
                </span>
              </div>
              {options.length > 1 && (
                <div className="ld-row">
                  <button className="ws-btn" onClick={() => choose((index + options.length - 1) % options.length)}>
                    <ArrowLeft />
                    Previous
                  </button>
                  <button className="ws-btn" onClick={() => choose((index + 1) % options.length)}>
                    Next fix
                    <ArrowRight />
                  </button>
                </div>
              )}
              <button
                className="ws-btn ws-primary"
                onClick={() => {
                  change(fix.board)
                  propose([])
                }}
              >
                <Check /> Use in draft
              </button>
              <button className="ws-btn" onClick={() => propose([])}>
                Keep original
              </button>
            </>
          ) : (
            <>
              <b>
                {running
                  ? position === solution!.length
                    ? 'Board cleared'
                    : 'Move ' + (position + 1) + ' of ' + solution!.length
                  : !solution
                    ? 'No solution'
                    : !solution.length
                      ? 'All lights off'
                      : solution.length + ' move' + (solution.length === 1 ? '' : 's') + ' minimum'}
              </b>
              <p aria-live="polite">
                {running
                  ? next === undefined
                    ? 'All the lights are off. Return to the board to keep designing.'
                    : 'Press ' + location(next) + '.'
                  : !solution
                    ? 'This pattern can’t be cleared. Preview a playable board with the fewest lights changed.'
                    : !solution.length
                      ? 'Turn on a light or make a move to give the player a challenge.'
                      : 'The player can clear the board. See a shortest solution one move at a time.'}
              </p>
              {!solution && (
                <button
                  className="ws-btn"
                  onClick={() => {
                    choose(0)
                    propose(lightFixes(board))
                  }}
                >
                  Find a fix
                  <ArrowRight />
                </button>
              )}
              {running ? (
                <>
                  <div className="ld-row">
                    <button className="ws-btn" disabled={!position} onClick={() => show(position - 1)}>
                      <ArrowLeft />
                      Previous
                    </button>
                    <button
                      className="ws-btn"
                      disabled={position >= solution!.length}
                      onClick={() => show(position + 1)}
                    >
                      Next move
                      <ArrowRight />
                    </button>
                  </div>
                  <button className="ws-btn" onClick={() => show(undefined)}>
                    <Check />
                    Back to board
                  </button>
                </>
              ) : (
                !!solution?.length && (
                  <button className="ws-btn" onClick={() => show(0)}>
                    Show solution
                    <ArrowRight />
                  </button>
                )
              )}
            </>
          )}
        </div>
        {!reviewing && (
          <div className="ld-row">
            <button className="ws-btn" onClick={shuffle}>
              <Shuffle />
              Shuffle lights
            </button>
            <button
              className="ws-btn"
              disabled={!count}
              onClick={() => change(boardFromCells(cells.fill(false), n))}
            >
              Clear board
            </button>
          </div>
        )}
      </aside>
    </div>
  )
}
