import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ArrowDown, ArrowUp, ArrowRight, FlaskConical, LockKeyhole, MapPin, Trash2 } from 'lucide-react'
import type { PanelProps } from '../types'
import type { GameSystem, Row } from '../engine/cartridge/systems'
import { Editor, Records } from '../workshop/RecordEditor'
import { withSystem, type Build } from '../workshop/systems'
import { Checks } from '../checks/Checks'
import type { Check } from '../checks/model'
import { Icon } from '../ui'
import { Panel } from './Picture'
import { caption, cardTitle, maxExits, maxChoices } from './paths'
import { pathCheck } from './game'
import { shiftChoice, storyGraph, storyProblem, storyTables } from './storyData'
import './storyEditor.css'

type Props = Pick<PanelProps, 'project' | 'update' | 'jump'> & {
  game: Build
  system: Extract<GameSystem, { kind: 'table' | 'path' }>
  change: (rows: Row[]) => void
  dirty: boolean
}

export function StoryEditor({ game, project, update, system, change, jump, dirty }: Props) {
  const saved = game.systems!.find((s) => s.key === system.key)!
  const tables = useMemo(() => storyTables(game, system)!, [game, system])
  const problem = useMemo(() => storyProblem(game, tables), [game, tables])
  const { map, cards, links, notes } = useMemo(() => storyGraph(game, tables), [game, tables])
  const scenes = system.key === 'storyScenes'
  const picture = useRef<HTMLDivElement>(null)
  const [all, raw] = useState(!!jump?.id.startsWith('row/'))
  const [focus, pick] = useState('')
  const [index, select] = useState(-1)
  const [mark, place] = useState('')
  const [test, show] = useState<{ check: Check; build: Build }>()
  const [error, warn] = useState('')
  const here = map.byId.get(focus) ?? cards[0]
  const position = cards.indexOf(here)
  const exits = map.choices(here.id)
  const choice = exits.find((e) => links.indexOf(e) === index) ?? exits[0]
  const rowIndex = scenes ? position : links.indexOf(choice)
  const row = system.value[rowIndex]
  const placing = !scenes && choice && mark === choice.id ? mark : undefined
  const number = exits.indexOf(choice)
  const tableMode = all || !!problem
  const detached = project.storyBuild?.gameId === game.id
  useEffect(() => {
    if (jump?.id.startsWith('row/')) raw(true)
  }, [jump])
  useEffect(() => {
    warn('')
    place('')
  }, [system])
  function scene(id: string) {
    pick(id)
    select(-1)
    place('')
  }
  function replace(patch: Row) {
    if (row) change(system.value.map((item, i) => (i === rowIndex ? { ...item, ...patch } : item)))
  }
  function move(delta: number) {
    const target = links.indexOf(exits[number + delta])
    if (target < 0) return
    change(shiftChoice(system.value, rowIndex, target))
    select(target)
  }
  function connect(id: string) {
    const base = {
      ...system.value[0],
      from: here.id,
      to: id,
      label: cardTitle(map.byId.get(id)!).slice(0, 80),
      requires: 'None',
      mark: false,
      x: 50,
      y: 50,
    }
    change([...system.value, base])
    select(system.value.length)
  }
  function edit(key: string) {
    const field = system.fields.find((f) => f.key === key)!
    return (
      <div className="gs-field" key={key}>
        <span>{field.label}</span>
        {key === 'text' ? (
          <textarea
            aria-label={field.label}
            value={String(row[key])}
            maxLength={180}
            rows={4}
            onChange={(e) => replace({ [key]: e.target.value })}
          />
        ) : (
          <Editor field={field} value={row[key]} set={(k, v) => replace({ [k]: v })} />
        )}
      </div>
    )
  }
  function checkRoute(check: Check) {
    try {
      show({ check, build: dirty ? withSystem(game, saved, system) : game })
    } catch (e) {
      warn((e as Error).message)
    }
  }
  const unreachable = !map.limited ? cards.length - map.reached.size : undefined
  const blocked = !!problem || !!map.issue
  return (
    <div className="se-tool">
      <header className="se-switch">
        <div role="group" aria-label="Story editor view">
          <button aria-pressed={!tableMode} disabled={!!problem} onClick={() => raw(false)}>
            Scene view
          </button>
          <button aria-pressed={tableMode} onClick={() => raw(true)}>
            All rows
          </button>
        </div>
        <span>
          {map.routes.size} reachable {map.routes.size === 1 ? 'ending' : 'endings'}
          {unreachable ? ' · ' + unreachable + ' unreachable ' + (unreachable === 1 ? 'scene' : 'scenes') : ''}
        </span>
      </header>
      {detached && (
        <small>
          Edits here stay in the game. To keep updating from your original cards, make changes in Canvas paths
          instead.
        </small>
      )}
      {tableMode ? (
        <Records
          saved={saved.kind === 'table' ? saved.value : undefined}
          jump={jump}
          rows={system.value}
          path={false}
          fields={system.fields}
          change={change}
        />
      ) : (
        <>
          <div className="se-select">
            <label>
              Selected scene
              <select aria-label="Selected scene" value={here.id} onChange={(e) => scene(e.target.value)}>
                {cards.map((c, i) => (
                  <option key={c.id} value={c.id}>
                    {i + 1} · {cardTitle(c)}
                    {!i ? ' (opening)' : !map.choices(c.id).length ? ' (ending)' : ''}
                  </option>
                ))}
              </select>
            </label>
            {scenes && !!position && !!exits.length && (
              <button
                className="ml-btn"
                onClick={() => {
                  pick(here.id)
                  change([row, ...system.value.filter((r) => r !== row)])
                }}
              >
                Make opening scene
              </button>
            )}
          </div>
          <div className="se-body">
            <div className="se-illustration" ref={picture}>
              <Panel
                c={here}
                project={project}
                map={{ ...map, scenes: cards }}
                images
                placing={placing}
                key={here.id + here.image?.length}
                go={(l) => (scenes ? scene(l.to) : select(links.indexOf(l)))}
                place={(x, y) => {
                  if (placing) replace({ x, y, mark: true })
                  place('')
                }}
              />
              {placing ? (
                <small role="status">Tap the illustration to position this choice.</small>
              ) : (
                <small>
                  {position === 0 ? 'Opening scene' : !exits.length ? 'Ending' : 'Scene ' + (position + 1)} ·{' '}
                  {map.reached.has(here.id) ? 'Reachable' : map.limited ? 'Route unknown' : 'No route here'}
                </small>
              )}
              {!scenes && (
                <>
                  <strong>{cardTitle(here)}</strong>
                  <p>{here.text}</p>
                </>
              )}
            </div>
            <section>
              {scenes ? (
                <div className="se-form">
                  {edit('title')}
                  {edit('text')}
                  <div className="se-pair">
                    {edit('tint')}
                    {edit('art')}
                  </div>
                </div>
              ) : null}
              <div className="se-options">
                <strong>{exits.length ? 'Choices · ' + exits.length : 'Ending · No choices'}</strong>
                {exits.map((l, i) => {
                  const target = map.byId.get(l.to)!
                  const name = caption(l, target)
                  return (
                    <div key={l.id}>
                      <button
                        className="se-option"
                        aria-label={scenes ? 'Follow ' + name : 'Edit choice ' + (i + 1) + ' · ' + name}
                        aria-pressed={scenes ? undefined : l === choice}
                        onClick={() => {
                          place('')
                          if (scenes) scene(l.to)
                          else select(links.indexOf(l))
                        }}
                      >
                        <span>{i + 1}</span>
                        <span>
                          {name}
                          <small>To {cardTitle(target)}</small>
                        </span>
                        {l.requires && <LockKeyhole size={14} />}
                        {l.pin && <MapPin size={15} />}
                        {scenes && <ArrowRight size={14} />}
                      </button>
                      {!scenes && (
                        <Icon title={'Go to ' + cardTitle(target)} onClick={() => scene(l.to)}>
                          <ArrowRight />
                        </Icon>
                      )}
                    </div>
                  )
                })}
                {!scenes && (
                  <select
                    aria-label="Add choice to scene"
                    disabled={exits.length >= maxExits || links.length >= maxChoices}
                    value=""
                    onChange={(e) => connect(e.target.value)}
                  >
                    <option value="">Add choice to…</option>
                    {cards
                      .filter((c) => c.id !== here.id)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {cardTitle(c)}
                        </option>
                      ))}
                  </select>
                )}
              </div>
            </section>
          </div>
          {!scenes && row && (
            <section className="se-detail">
              <header className="se-switch">
                <strong>Choice {number + 1}</strong>
                <div className="se-controls">
                  <Icon title="Move choice up" disabled={number < 1} onClick={() => move(-1)}>
                    <ArrowUp />
                  </Icon>
                  <Icon title="Move choice down" disabled={number === exits.length - 1} onClick={() => move(1)}>
                    <ArrowDown />
                  </Icon>
                  <Icon
                    title="Remove choice"
                    disabled={links.length < 2}
                    onClick={() => {
                      change(system.value.filter((_, i) => i !== rowIndex))
                      select(-1)
                    }}
                  >
                    <Trash2 />
                  </Icon>
                </div>
              </header>
              {edit('label')}
              <div className="se-pair">
                {edit('to')}
                {edit('requires')}
              </div>
              <div className="se-mark">
                {edit('mark')}
                <button
                  className="ml-btn"
                  aria-pressed={!!placing}
                  onClick={() => {
                    place(placing ? '' : choice.id)
                    if (!placing) picture.current?.scrollIntoView({ block: 'center' })
                  }}
                >
                  <MapPin />
                  {placing ? 'Cancel placement' : row.mark ? 'Move marker' : 'Place marker'}
                </button>
                {!!row.mark && (
                  <>
                    {edit('x')}
                    {edit('y')}
                  </>
                )}
              </div>
            </section>
          )}
          {!!notes.length && (
            <aside className="se-notes">
              <strong>Review these routes</strong>
              {notes.map((note, i) => (
                <p key={i}>{note}</p>
              ))}
            </aside>
          )}
          {!!map.routes.size && !blocked && (
            <div className="se-endings">
              <strong>Shortest routes to endings</strong>
              {[...map.routes.entries()].map(([id, path]) => {
                const prepared = pathCheck(map, id)
                const name = cardTitle(map.byId.get(id)!)
                return (
                  <div key={id}>
                    <div>
                      <b>{name}</b>
                      <small>{path.map((e) => caption(e, map.byId.get(e.to))).join(' → ')}</small>
                    </div>
                    {prepared ? (
                      <button
                        className="ml-btn"
                        aria-label={'Test route to ' + name}
                        onClick={() => checkRoute(prepared)}
                      >
                        <FlaskConical />
                        Test route
                      </button>
                    ) : (
                      <small>More than 40 choices</small>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {test &&
        createPortal(
          <Checks
            project={project}
            update={update}
            game={test.build}
            saved={game}
            comparison={dirty ? 'Proposed route' : undefined}
            prepared={test.check}
            connected={false}
            close={() => show(undefined)}
          />,
          document.querySelector('.studio') || document.body,
        )}
    </div>
  )
}
