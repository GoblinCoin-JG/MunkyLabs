import { useMemo, useState } from 'react'
import { ArrowDownUp, ArrowRight, Check, Play, RotateCcw, Save } from 'lucide-react'
import { currentGame } from '../model'
import type { PanelProps } from '../types'
import { Modal, CodexLogo } from '../ui'
import type { GameSystem } from '../engine/cartridge/systems'
import { SystemReview } from '../workshop/SystemReview'
import { Preview } from '../workshop/Preview'
import { ratio } from './identity'
import {
  roles,
  names,
  isColor,
  samePalette,
  colorCells,
  recolor,
  suggestPalette,
  colorRequest,
  starterColors,
  type Role,
  type GamePalette,
  type Assignment,
  type ColorCell,
} from './palette'
import '../workshop/workshop.css'
import './palette.css'

export function Swatches({ palette }: { palette: GamePalette }) {
  return (
    <span className="gp-swatches">
      {roles.map((r) => (
        <i title={names[r] + ' ' + palette[r]} key={r} style={{ background: palette[r] }} />
      ))}
    </span>
  )
}

function Study({ palette: p }: { palette: GamePalette }) {
  const contrast = Math.min(ratio(p.surface, p.ink), ratio(p.background, p.ink))
  return (
    <div className="gp-study">
      <svg role="img" aria-label="Sample scene using the five palette colors" viewBox="0 0 320 222">
        <rect width="320" height="222" fill={p.background} />
        <g fill={p.ink}>
          <circle cx="58" cy="94" r="1.5" />
          <circle cx="120" cy="54" r="1" />
          <circle cx="159" cy="87" r="1.5" />
          <path d="M85 67l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" />
          <text x="18" y="30" fontSize="12" fontWeight="650" letterSpacing="2">
            HIGH PASS
          </text>
        </g>
        <circle cx="244" cy="96" r="45" fill={p.accent} opacity=".2" />
        <circle cx="244" cy="96" r="33" fill={p.highlight} />
        <path fill={p.surface} d="M0 93l36 30 60-27 36 17 62-61 56 72 42-33 28 20v111H0Z" />
        <path fill={p.accent} opacity=".72" d="M85 159l109-107-19 57-18 4-10 17zm120 1 87-69-14 41-18-2Z" />
        <path fill={p.ink} d="M166 80l28-28 24 31-22-10-8 12-4-10Z" />
        <path fill={p.background} d="M0 107l58 33 97 19 86-9 79-46v118H0Z" />
        <path fill={p.surface} d="M0 139h81l14 9h46v9h21v65H0zm230 7h43l17-13h30v89h-90Z" />
        <path fill="none" stroke={p.accent} strokeWidth="4" d="M0 139h81l14 9h46m89-2h43l17-13h30" />
        <g fill={p.highlight}>
          {[0, 1, 2].map((j) => (
            <path
              key={j}
              transform={'translate(' + (157 + 30 * j) + ' ' + (j === 1 ? 104 : 114) + ')'}
              d="M0-8L6 0 0 8-6 0Z"
            />
          ))}
        </g>
        <g transform="translate(116 129)">
          <path fill={p.accent} d="M-10 2l-22 7 9-8-10-6 23 1z" />
          <rect x="-10" y="-11" width="21" height="27" rx="7" fill={p.ink} />
          <rect x="-4" y="-6" width="17" height="11" rx="5" fill={p.background} />
          <circle cx="7" cy="-1" r="2" fill={p.highlight} />
        </g>
        <text x="18" y="200" fontWeight="650" fontSize="14" fill={p.ink}>
          02 / 05
        </text>
        <rect x="230" y="13" width="74" height="26" rx="13" fill={p.surface} />
        <path d="M246 20l5 6-5 6-5-6Z" fill={p.highlight} />
        <text x="260" y="30.5" fontWeight="650" fontSize="13" fill={p.ink}>
          1240
        </text>
      </svg>
      <div className={contrast < 4.5 ? 'gp-warning' : ''} role="status">
        {contrast < 4.5 ? 'Low text contrast' : 'Text contrast'} · {contrast.toFixed(2)}∶1
        <small>
          {contrast < 4.5 ? 'Try a lighter or darker text color.' : 'Lowest across background and surface'}
        </small>
      </div>
    </div>
  )
}

type Props = Pick<PanelProps, 'project' | 'update'> & {
  prepare: (prompt: string) => void
  hasPreview: boolean
  initial: string[]
  close: () => void
}

const noAssignment: Assignment = {}
function groupCells(cells: ColorCell[], split: boolean) {
  const groups = new Map<string, ColorCell[]>()
  for (const c of cells) {
    const key = split ? c.id : c.color
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(c)
  }
  return Array.from(groups.values())
}
function StarterReview({
  project,
  update,
  proposed,
  done,
}: Pick<PanelProps, 'project' | 'update'> & { proposed: GameSystem; done: () => void }) {
  const [testing, test] = useState(false)
  if (proposed.kind !== 'fields') return null
  const { sky, accent } = proposed.value
  const before = project.game
  const next = { ...before, sky: String(sky), accent: String(accent) }
  const changed = before.sky !== sky || before.accent !== accent
  return (
    <>
      <button className="ml-btn primary" onClick={() => test(true)}>
        <Play />
        Test in game
      </button>
      {testing && (
        <Modal wide title={'Test in ' + project.name} close={() => test(false)}>
          <div className="ml-stack gp-starter">
            <Preview game={next} prompt="" busy={false} />
            <p>
              Sky · {before.sky} → {next.sky}
              <br />
              Accent · {before.accent} → {next.accent}
            </p>
            <div className="ml-actions">
              <button className="ml-btn" onClick={() => test(false)}>
                Back to palette
              </button>
              <button
                className="ml-btn primary"
                disabled={!changed}
                onClick={() => {
                  if (!changed) return
                  update({ game: next }, 'Updated starter colors', 'Before starter colors')
                  test(false)
                  done()
                }}
              >
                <Check />
                Apply to game
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}

function MapColors({
  project,
  update,
  system,
  palette,
  assignment,
  set,
}: Pick<PanelProps, 'project' | 'update'> & {
  system: GameSystem
  palette: GamePalette
  assignment: Assignment
  set: (mapping: Assignment) => void
}) {
  const game = currentGame(project)
  const [split, separate] = useState(false)
  const [applied, confirm] = useState(false)
  const cells = useMemo(() => colorCells(system), [system])
  const groups = groupCells(cells, split)
  const match = cells.filter((c): c is ColorCell & { field: Role } => roles.some((r) => r === c.field))
  const proposed = useMemo(() => recolor(system, palette, assignment), [system, palette, assignment])
  function assign(next: Assignment) {
    confirm(false)
    set(next)
  }
  function done() {
    set({})
    confirm(true)
  }
  return (
    <>
      <div className="gp-map-settings">
        {cells.length > new Set(cells.map((c) => c.color)).size && (
          <label>
            <input type="checkbox" checked={split} onChange={(e) => separate(e.target.checked)} /> Edit matches
            individually
          </label>
        )}
        {match.length > 0 && (
          <button
            className="ml-link"
            onClick={() => assign({ ...assignment, ...Object.fromEntries(match.map((c) => [c.id, c.field])) })}
          >
            Match by field name
          </button>
        )}
        {Object.values(assignment).some(Boolean) && (
          <button className="ml-link" onClick={() => assign({})}>
            Reset assignments
          </button>
        )}
      </div>
      <div className="gp-maps">
        {groups.map((group) => {
          const first = group[0],
            picked = assignment[first.id]
          const mixed = group.some((c) => assignment[c.id] !== picked)
          const labels = group.map((c) => c.label).join(', ')
          const header = first.label + (group.length > 1 ? ' + ' + (group.length - 1) + ' more' : '')
          return (
            <div key={first.id} className="gp-map">
              <i style={{ background: first.color }} />
              <div>
                {group.length === 1 ? (
                  <strong>{header}</strong>
                ) : (
                  <details>
                    <summary>{header}</summary>
                    {labels}
                  </details>
                )}
                <small>{first.color}</small>
              </div>
              <ArrowRight size={15} />
              <select
                value={mixed ? 'mixed' : picked || ''}
                aria-label={'Replace ' + header}
                onChange={(e) => {
                  const next = { ...assignment }
                  for (const c of group) next[c.id] = (e.target.value as Role) || undefined
                  assign(next)
                }}
              >
                {mixed && (
                  <option disabled value="mixed">
                    Mixed
                  </option>
                )}
                <option value="">Keep current</option>
                {roles.map((r) => (
                  <option key={r} value={r}>
                    {names[r]}
                  </option>
                ))}
              </select>
              <i
                title={mixed ? 'Mixed' : picked ? palette[picked] : first.color}
                style={{
                  background: mixed
                    ? 'linear-gradient(45deg,#333 50%,white 50%)'
                    : picked
                      ? palette[picked]
                      : first.color,
                }}
              />
            </div>
          )
        })}
      </div>
      {applied && (
        <p className="gp-applied" role="status">
          Colors applied to {system.title}. A version was saved before the change.
        </p>
      )}
      <div className="ml-actions">
        {game ? (
          <SystemReview
            project={project}
            update={update}
            editor={{ gameId: game.id, system }}
            proposed={proposed}
            onApply={done}
          />
        ) : (
          <StarterReview project={project} update={update} proposed={proposed} done={done} />
        )}
      </div>
    </>
  )
}
export function GamePaletteDialog({ project: p, update, initial, close, prepare, hasPreview }: Props) {
  const game = currentGame(p)
  const targets = useMemo(
    () =>
      game ? (game.systems || []).filter((s) => colorCells(s).length) : p.concept ? [] : [starterColors(p.game)],
    [game, p.game, p.concept],
  )
  const colors = targets.flatMap((system) => colorCells(system).map((c) => c.color))
  const [key, choose] = useState(targets[0]?.key)
  const target = targets.find((s) => s.key === key) || targets[0]
  const [maps, assign] = useState<Map<string, Assignment>>(new Map())
  const sources = [
    ...(initial.length ? [{ label: 'Sampled colors', colors: initial }] : []),
    ...(colors.length ? [{ label: 'Current game colors', colors }] : []),
    ...p.cards
      .filter((c) => c.kind === 'palette' && c.colors?.length)
      .map((c) => ({ label: c.title || 'Canvas palette', colors: c.colors! })),
  ]
  const base = p.gamePalette || suggestPalette(colors, p.accent)
  const [draft, edit] = useState(() => (initial.length ? suggestPalette(initial, p.accent) : base))
  const [swap, chooseSwap] = useState<Role>()
  const [map, showMapping] = useState(false)
  const [notice, say] = useState('')
  const valid = roles.every((r) => isColor(draft[r]))
  const palette = useMemo(
    () =>
      Object.fromEntries(
        roles.map((r) => [r, isColor(draft[r]) ? draft[r].toLowerCase() : base[r]]),
      ) as GamePalette,
    [draft, p.gamePalette, game, p.game],
  )
  const saved = samePalette(palette, p.gamePalette) && valid
  const [original, remember] = useState(draft)
  const dirty = !valid || (!samePalette(palette, original) && !saved)
  function leave() {
    if (
      !dirty ||
      confirm('Close without saving these palette edits? Changes already applied to the game will stay.')
    )
      close()
  }
  function change(next: GamePalette) {
    say('')
    edit(next)
    chooseSwap(undefined)
  }
  function save() {
    if (!valid || saved) return
    update({ gamePalette: palette }, 'Saved the game palette', 'Before game palette')
    remember(palette)
    say('Palette saved for the design doc and future briefs.')
  }
  return (
    <Modal title="Game palette" wide close={leave}>
      <div className="gp">
        <div className="gp-tabs">
          <button aria-pressed={!map} onClick={() => showMapping(false)}>
            Choose colors
          </button>
          <button aria-pressed={map} disabled={!valid} onClick={() => showMapping(true)}>
            Map to game
          </button>
        </div>
        {!map ? (
          <>
            <div className="gp-source">
              {sources.length > 0 && (
                <select
                  aria-label="Use colors from"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) change(suggestPalette(sources[Number(e.target.value)].colors, p.accent))
                  }}
                >
                  <option value="" disabled>
                    Use colors from…
                  </option>
                  {sources.map((s, i) => (
                    <option key={i} value={i}>
                      {s.label}
                    </option>
                  ))}
                </select>
              )}
              <button className="ml-btn" disabled={samePalette(draft, base)} onClick={() => change(base)}>
                <RotateCcw /> Reset
              </button>
            </div>
            <div className="gp-layout">
              <Study palette={palette} />
              <div className="gp-fields">
                {roles.map((role) => (
                  <div key={role}>
                    <input
                      type="color"
                      aria-label={names[role] + ' color'}
                      value={palette[role]}
                      onChange={(e) => change({ ...draft, [role]: e.target.value })}
                    />
                    <label>
                      {names[role]}
                      <input
                        aria-label={names[role] + ' hex'}
                        value={draft[role]}
                        spellCheck={false}
                        autoComplete="off"
                        maxLength={7}
                        aria-invalid={!isColor(draft[role])}
                        onChange={(e) =>
                          change({ ...draft, [role]: e.target.value.replace(/^([0-9a-f])/i, '#$1') })
                        }
                      />
                    </label>
                    <button
                      aria-pressed={swap === role}
                      title={'Swap ' + names[role] + ' with another color'}
                      aria-label={'Swap ' + names[role]}
                      onClick={() =>
                        swap && swap !== role
                          ? change({ ...draft, [swap]: draft[role], [role]: draft[swap] })
                          : chooseSwap(swap ? undefined : role)
                      }
                    >
                      <ArrowDownUp size={16} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            {!valid ? (
              <p role="alert">Use six hex digits for each color, such as #dca726.</p>
            ) : swap ? (
              <p role="status">Select a second swap button to trade colors with {names[swap]}.</p>
            ) : (
              <p role="status">
                {notice ||
                  'Save these colors as art direction for future briefs. To try them in the current game, choose Map to game.'}
              </p>
            )}
            <div className="ml-actions">
              {p.gamePalette && (
                <button
                  className="ml-link"
                  onClick={() => {
                    if (
                      !confirm(
                        'Remove the palette from the design doc and future briefs? The game colors will stay.',
                      )
                    )
                      return
                    update({ gamePalette: undefined }, 'Removed the game palette', 'Before removing palette')
                    close()
                  }}
                >
                  Remove saved palette
                </button>
              )}
              <button className="ml-btn primary" disabled={saved || !valid} onClick={save}>
                {saved ? <Check /> : <Save />}
                {saved ? 'Palette saved' : 'Save game palette'}
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="gp-source">
              <Swatches palette={palette} />
              {!saved && (
                <button className="ml-btn" onClick={save}>
                  <Save /> Save game palette
                </button>
              )}
            </div>
            {target ? (
              <>
                <p>Choose which colors to replace. Applying changes affects only the selected game data.</p>
                <select
                  aria-label="Game colors to edit"
                  value={target.key}
                  onChange={(e) => choose(e.target.value)}
                >
                  {targets.map((s) => (
                    <option key={s.key} value={s.key}>
                      {s.title} · {colorCells(s).length === 1 ? '1 color' : colorCells(s).length + ' colors'}
                    </option>
                  ))}
                </select>
                <MapColors
                  key={target.key}
                  project={p}
                  update={update}
                  system={target}
                  palette={palette}
                  assignment={maps.get(target.key) || noAssignment}
                  set={(next) => assign((prev) => new Map(prev).set(target.key, next))}
                />
              </>
            ) : (
              <p>
                {p.concept
                  ? 'Save the palette for your first game or start a game brief with these colors.'
                  : 'This game has no editable color fields yet. Prepare a request for Codex to add them.'}
              </p>
            )}
            <div className="gp-request">
              <p>
                {hasPreview
                  ? 'Finish or discard the current preview before preparing another request.'
                  : 'Include these colors in an editable game brief. You choose when to generate.'}
              </p>
              <button
                className="ml-btn"
                disabled={hasPreview}
                onClick={() => prepare(colorRequest(palette, !!p.concept))}
              >
                <CodexLogo /> Prepare palette request
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  )
}
