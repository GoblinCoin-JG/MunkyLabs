import { useState } from 'react'
import { Map, Shuffle, Route, FlaskConical } from 'lucide-react'
import { createPortal } from 'react-dom'
import type { PanelProps } from '../types'
import { Checks } from '../checks/Checks'
import type { Check } from '../checks/model'
import { type Tile, type GameSystem, reviseSystem } from '../engine/cartridge/systems'
import { withSystem, type Build } from './systems'
import { routeCheck } from './routeCheck'
import { Modal } from '../ui'
import { patterns, firstStudy, terrain, studyRoute, connectRoute, type Study, type Pattern } from './mapStudy'
import './map.css'

type Props = Pick<PanelProps, 'project' | 'update'> & {
  game: Build
  system: GameSystem
  rows: string[]
  tiles: Tile[]
  change: (rows: string[]) => void
}
export function MapPlanner({ rows, tiles, change, game, system, project, update }: Props) {
  const [test, play] = useState<{ draft: Build; check: Check }>()
  const [open, show] = useState(false)
  const [recent, remember] = useState<Study>()
  return (
    <>
      <button type="button" className="ml-btn" onClick={() => show(true)}>
        <Map />
        Plan a map
      </button>
      {open && (
        <Modal wide title="Plan a map" close={() => show(false)}>
          <Planner
            rows={rows}
            tiles={tiles}
            initial={recent || firstStudy(rows, tiles)}
            prepare={(newRows, check) =>
              play({ draft: withSystem(game, system, reviseSystem(system, newRows)), check })
            }
            close={() => show(false)}
            accept={(newRows, plan) => {
              remember({ ...plan, pattern: 'Current board' })
              change(newRows)
              show(false)
            }}
          />
        </Modal>
      )}
      {test &&
        createPortal(
          <Checks
            project={project}
            update={update}
            saved={game}
            game={test.draft}
            comparison="Planned map"
            connected={false}
            prepared={test.check}
            close={() => play(undefined)}
          />,
          document.querySelector('.studio') || document.body,
        )}
    </>
  )
}

type Options = Pick<Props, 'tiles' | 'rows'> & {
  prepare: (rows: string[], check: Check) => void
  initial: Study
  close: () => void
  accept: (rows: string[], plan: Study) => void
}
function Planner({ rows, tiles, initial, accept, close, prepare }: Options) {
  const [frames, time] = useState(1)
  const [hold, combine] = useState(false)
  const [error, fail] = useState('')
  const [plan, set] = useState(initial)
  const [marker, pick] = useState<'start' | 'end'>('start')
  const [join, bridge] = useState(false)
  const [cursor, focus] = useState(initial.start)
  const [inspecting, inspect] = useState(false)
  const width = rows[0].length,
    height = rows.length
  const name = (key: string) => tiles.find((t) => t.key === key)!.label
  const position = (i: number) => [(i % width) + 1, 1 + Math.floor(i / width)].join(', ')
  const generated = terrain(rows, plan)
  const before = studyRoute(generated, plan)
  const passage = !before.path.length ? connectRoute(generated, plan) : undefined
  const opened = join && passage
  const result = opened ? opened.rows : generated
  const summary = opened ? studyRoute(result, plan) : before
  const route = routeCheck(summary.path, width, frames, hold)
  const floor = name(plan.ground)
  const barrier = plan.barrier && name(plan.barrier)
  const extras = tiles.filter((t) => t.key !== plan.ground && t.key !== plan.barrier)
  const cells = [...result.join('')]
  const old = rows.join('')
  const count = cells.filter((tile, i) => tile !== old[i]).length
  const protectedCells = cells.filter((tile) => tile !== plan.ground && tile !== plan.barrier).length
  const points = summary.path.map((n) => (n % width) + 0.5 + ',' + (Math.floor(n / width) + 0.5)).join(' ')
  const status = summary.path.length
    ? summary.path.length === 1
      ? 'Same tile'
      : summary.path.length - 1 + ' steps'
    : !summary.passable[plan.start]
      ? 'Start blocked'
      : !summary.passable[plan.end]
        ? 'End blocked'
        : 'No route'
  function update(patch: Partial<Study>) {
    fail('')
    set({ ...plan, ...patch })
    bridge(false)
  }
  function choose(which: 'ground' | 'barrier', key: string) {
    const ground = which === 'ground' ? key : key === plan.ground ? plan.barrier : plan.ground
    const barrier = which === 'barrier' ? key : key === plan.barrier ? plan.ground : plan.barrier
    const walkable = [ground, ...plan.walkable.filter((k) => k !== barrier && k !== ground && k !== plan.ground)]
    update({ ground, barrier, walkable })
  }
  function place(i: number) {
    update({ [marker]: i })
    pick(marker === 'start' ? 'end' : 'start')
    focus(i)
  }
  function move(dx: number, dy: number) {
    const x = (cursor % width) + dx,
      y = Math.floor(cursor / width) + dy
    if (x >= 0 && y >= 0 && x < width && y < height) focus(y * width + x)
  }
  const showPatterns = !!plan.barrier
  const making = plan.pattern !== 'Current board'
  const cursorLabel = name(cells[cursor]) + ' · ' + position(cursor)
  return (
    <div className="mp-root">
      <div className="mp-preview">
        <div className="gs-actions mp-markers" role="group" aria-label="Choose a route marker">
          {(['start', 'end'] as const).map((which, i) => (
            <button
              key={which}
              type="button"
              aria-label={i ? 'Place end' : 'Place start'}
              aria-pressed={marker === which}
              className="ml-btn"
              onClick={() => {
                pick(which)
                focus(plan[which])
              }}
            >
              <b>{i ? 'B' : 'A'}</b>
              {position(plan[which])}
            </button>
          ))}
          <small>
            {width} × {height}
          </small>
        </div>
        <div className="mp-board">
          <button
            className="mp-grid"
            style={{ width: 'min(100%, ' + width * 64 + 'px, ' + (width / height) * 390 + 'px)' }}
            type="button"
            aria-label={'Place ' + marker + ' on ' + cursorLabel}
            onFocus={() => inspect(true)}
            onBlur={() => inspect(false)}
            onClick={(e) => {
              if (!e.detail) return place(cursor)
              const b = e.currentTarget.getBoundingClientRect()
              const x = Math.floor(((e.clientX - b.left) * width) / b.width),
                y = Math.floor(((e.clientY - b.top) * height) / b.height)
              if (x >= 0 && y >= 0 && x < width && y < height) place(x + y * width)
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowUp') move(0, -1)
              else if (e.key === 'ArrowDown') move(0, 1)
              else if (e.key === 'ArrowLeft') move(-1, 0)
              else if (e.key === 'ArrowRight') move(1, 0)
              else return
              e.preventDefault()
            }}
          >
            <svg viewBox={'0 0 ' + width + ' ' + height} aria-hidden>
              {cells.map((tile, i) => {
                const t = tiles.find((t) => t.key === tile)!
                const x = i % width,
                  y = Math.floor(i / width)
                const stranded = summary.passable[i] && !summary.reached.has(i)
                return (
                  <g key={i} transform={'translate(' + x + ' ' + y + ')'}>
                    <title>{t.label + ' · ' + position(i) + (stranded ? ' · isolated' : '')}</title>
                    <rect width="1.015" height="1.015" fill={t.color} />
                    <rect
                      x=".023"
                      y=".023"
                      width=".954"
                      height=".954"
                      rx=".12"
                      stroke="#11272f"
                      strokeOpacity=".18"
                      strokeWidth=".046"
                      fill="none"
                    />
                    {stranded && (
                      <path
                        d="M.31 .31L.69 .69M.31 .69L.69 .31"
                        stroke="#243142"
                        strokeOpacity=".62"
                        strokeWidth=".09"
                        strokeLinecap="round"
                      />
                    )}
                    {opened && opened.changes.has(i) && (
                      <rect
                        x=".08"
                        y=".08"
                        width=".84"
                        height=".84"
                        rx=".12"
                        fill="none"
                        stroke="#fff"
                        strokeWidth=".085"
                      />
                    )}
                  </g>
                )
              })}
              {points && (
                <g fill="none" strokeLinejoin="round" strokeLinecap="round">
                  <polyline points={points} stroke="#162634" strokeWidth=".19" />
                  <polyline points={points} stroke="#fff" strokeWidth=".085" />
                </g>
              )}
              {[plan.start, ...(plan.start !== plan.end ? [plan.end] : [])].map((i, j) => (
                <g
                  key={i}
                  transform={'translate(' + ((i % width) + 0.5) + ' ' + (Math.floor(i / width) + 0.5) + ')'}
                >
                  <circle r=".43" fill="#162634" stroke="#fff" strokeWidth=".06" />
                  <text
                    fontSize=".46"
                    fontWeight="800"
                    fontFamily="sans-serif"
                    textAnchor="middle"
                    y=".16"
                    fill="white"
                  >
                    {j ? 'B' : 'A'}
                  </text>
                </g>
              ))}
              {inspecting && (
                <rect
                  x={(cursor % width) + 0.05}
                  y={Math.floor(cursor / width) + 0.05}
                  width=".9"
                  height=".9"
                  fill="none"
                  stroke="#fff"
                  strokeWidth=".08"
                  strokeDasharray=".13 .07"
                />
              )}
            </svg>
          </button>
        </div>
        <small>
          {inspecting
            ? 'Cursor · ' + cursorLabel + ' · Use arrows and Space.'
            : 'Select a tile to place ' +
              (marker === 'start' ? 'A' : 'B') +
              '. Use the arrow keys and Space to place it with the keyboard.'}
        </small>
        <div className="mp-summary" role="status">
          <div>
            <span>A → B</span>
            <strong>{status}</strong>
          </div>
          <div>
            <span>Reachable</span>
            <strong>
              {summary.reached.size} / {summary.total}
            </strong>
          </div>
          <div>
            <span>Isolated ×</span>
            <strong>{summary.isolated}</strong>
          </div>
        </div>
        {passage ? (
          <div className="mp-repair">
            <span>
              {passage.changes.size} {passage.changes.size === 1 ? 'tile' : 'tiles'} · {barrier} → {floor} ·{' '}
              {opened ? 'Outlined in white' : 'Shortest connection with the fewest barriers removed'}
            </span>
            <button type="button" className="ml-btn" onClick={() => bridge(!join)}>
              <Route />
              {join ? 'Undo connection' : 'Connect route'}
            </button>
          </div>
        ) : !summary.path.length ? (
          <p>A protected tile is in the way. Try moving a marker or changing which tiles are walkable.</p>
        ) : null}
        {summary.path.length > 1 && (
          <details className="mp-replay">
            <summary>
              <FlaskConical size={16} />
              Try the route in the game
            </summary>
            <div>
              <small>
                For games that start at A and use arrow keys. The check starts with a win as the goal. Edit the
                actions or the goal before you run it.
              </small>
              <label>
                Frames per tile{' '}
                <input
                  aria-label="Frames per tile"
                  type="number"
                  min={1}
                  max={30}
                  value={frames || ''}
                  onChange={(e) => time(Number(e.target.value))}
                />
              </label>
              <label>
                <input type="checkbox" checked={hold} onChange={(e) => combine(e.target.checked)} />
                Hold keys along straight sections
              </label>
              {route.check && (
                <button
                  className="ml-btn"
                  type="button"
                  onClick={() => {
                    try {
                      prepare(result, route.check)
                    } catch (e) {
                      fail((e as Error).message)
                    }
                  }}
                >
                  Prepare playtest · {route.check.steps.length} actions
                </button>
              )}
              {(route.error || error) && <small role="alert">{route.error || error}</small>}
            </div>
          </details>
        )}
      </div>
      <div className="mp-controls">
        {showPatterns && (
          <>
            <label>
              Layout
              <select
                aria-label="Layout"
                value={plan.pattern}
                onChange={(e) => update({ pattern: e.target.value as Pattern })}
              >
                {patterns.map((p) => (
                  <option key={p} disabled={p === 'Maze' && (width < 5 || height < 5)}>
                    {p}
                  </option>
                ))}
              </select>
            </label>
            {making && (
              <>
                <div className="mp-seed">
                  <label>
                    Seed
                    <input
                      type="number"
                      min="0"
                      max="999999"
                      value={plan.seed}
                      onChange={(e) =>
                        update({ seed: Math.min(999999, Math.max(0, Math.floor(Number(e.target.value)))) })
                      }
                    />
                  </label>
                  <button
                    className="ml-btn"
                    type="button"
                    onClick={() => update({ seed: (plan.seed + 1) % 1000000 })}
                  >
                    <Shuffle />
                    Next variation
                  </button>
                </div>
                {plan.pattern === 'Maze' ? (
                  <label>
                    Extra passages · {plan.loops}%
                    <input
                      aria-label="Extra passages"
                      type="range"
                      min="0"
                      max="100"
                      value={plan.loops}
                      onChange={(e) => update({ loops: Number(e.target.value) })}
                    />
                  </label>
                ) : (
                  <label>
                    Ground coverage · {plan.coverage}%
                    <input
                      aria-label="Ground coverage"
                      type="range"
                      min="0"
                      max="100"
                      value={plan.coverage}
                      onChange={(e) => update({ coverage: Number(e.target.value) })}
                    />
                  </label>
                )}
              </>
            )}
          </>
        )}
        {(['ground', 'barrier'] as const)
          .filter((key) => key === 'ground' || showPatterns)
          .map((k) => (
            <label key={k}>
              {k === 'ground' ? 'Walkable ground' : 'Barrier'}
              <span className="mp-tile">
                <i style={{ background: tiles.find((t) => t.key === plan[k])!.color }} />
                <select
                  aria-label={k === 'ground' ? 'Walkable ground' : 'Barrier'}
                  value={plan[k]}
                  onChange={(e) => choose(k, e.target.value)}
                >
                  {tiles.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </span>
            </label>
          ))}
        {extras.length > 0 && (
          <fieldset>
            <legend>Also walkable</legend>
            {extras.map((tile) => (
              <label key={tile.key}>
                <input
                  type="checkbox"
                  checked={plan.walkable.includes(tile.key)}
                  onChange={(e) =>
                    update({
                      walkable: e.target.checked
                        ? [...plan.walkable, tile.key]
                        : plan.walkable.filter((k) => k !== tile.key),
                    })
                  }
                />
                <i style={{ background: tile.color }} />
                {tile.label}
              </label>
            ))}
          </fieldset>
        )}
        <label className="mp-diagonal">
          <input
            type="checkbox"
            checked={plan.diagonal}
            onChange={(e) => update({ diagonal: e.target.checked })}
          />
          Allow diagonal moves
        </label>
        <small>
          {showPatterns
            ? 'Only ' + floor + ' and ' + barrier + ' can change. ' + protectedCells + ' tiles protected. '
            : ''}
          Route checks use these movement choices. Diagonal moves need open corners. Test your actual rules in the
          game.
        </small>
      </div>
      <div className="mp-actions">
        <span>{count ? count + ' tile' + (count === 1 ? '' : 's') + ' will change' : 'No tile changes'}</span>
        <button type="button" className="ml-btn" onClick={close}>
          Cancel
        </button>
        <button type="button" disabled={!count} className="ml-btn primary" onClick={() => accept(result, plan)}>
          Update map draft
        </button>
      </div>
    </div>
  )
}
