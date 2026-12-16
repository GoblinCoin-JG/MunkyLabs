import { useMemo, useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  Flag,
  LockKeyhole,
  MapPin,
  Plus,
  Play,
  RotateCcw,
  Route,
  Trash2,
} from 'lucide-react'
import { Modal, Icon } from '../ui'
import type { Card, Link, PanelProps } from '../types'
import { note, spaceFor, uid } from '../model'
import { canvasConnection } from './connection'
import { Panel } from './Picture'
import { buildStory } from './game'
import { storyImages } from './art'
import { caption, cardTitle, sceneText, pathBrief, suggestedStart, walkStory, type StoryBoard } from './paths'
import { runCheck } from '../checks/run'
import { offerCanvas } from '../custom/previews'
import './paths.css'

type Props = Pick<PanelProps, 'project' | 'update'> & {
  initial: string
  pending: boolean
  close: () => void
  prepare: (request: string) => void
}

function CardList({ cards, except }: { cards: Card[]; except?: string }) {
  return (
    <>
      {cards.map(
        (card, n) =>
          card.id !== except && (
            <option key={card.id} value={card.id}>
              {n + 1} · {cardTitle(card).slice(0, 90)}
            </option>
          ),
      )}
    </>
  )
}

export function Paths({ project: p, initial, update, close, prepare, pending }: Props) {
  const [data, set] = useState<StoryBoard>(() => ({
    cards: p.cards,
    links: p.links,
    storyStart: suggestedStart(p, initial),
  }))
  const [active, select] = useState(initial || data.storyStart || '')
  const [trail, travel] = useState<string[]>()
  const [placing, point] = useState<string>()
  const [typing, hasText] = useState(false)
  const [adding, newScene] = useState(!p.cards.length)
  const [ask, confirm] = useState(false)
  const [expanded, view] = useState('')
  const connection = useMemo(() => canvasConnection(p), [p])
  const [images, include] = useState(connection?.illustrations ?? true)
  const canBuild = p.concept || connection?.current
  const changed = connection?.changed || connection?.illustrations !== images
  const [busy, report] = useState('')
  const [problem, warn] = useState('')
  const [saved, tell] = useState('')
  const request = useRef<AbortController | undefined>(undefined)
  const implicit = useRef(data.storyStart)
  const latest = useRef(p)
  latest.current = p
  useEffect(() => () => request.current?.abort(), [])
  const map = useMemo(() => walkStory(data), [data])
  const { first, byId, scenes, edges, choices } = map
  const playing = !!trail
  const current = byId.get(trail?.at(-1) || active) || byId.get(first)
  const path = trail ? new Set(trail) : undefined
  const routes = current ? choices(current.id) : []
  const all = data.links.filter((l) => l.from === current?.id)
  const choice = all.find((l) => l.id === expanded)
  const plain = p.storyStart === data.storyStart && p.links === data.links && p.cards === data.cards
  const dirty = !plain && !!data.storyStart
  const missing = map.endings.filter((c) => !map.routes.has(c.id))
  const discarded = !playing && ask
  const marked = data.links.filter((l) => l.from === current?.id && l.pin && !l.skip)
  const hardStop = !!trail && !!routes.length && routes.every((l) => l.requires && !path?.has(l.requires))
  const issues = map.unusable.length || missing.length || map.blocked.size
  const edits = useRef({ links: p.links, cards: p.cards, storyStart: p.storyStart })
  const stale =
    edits.current.links !== p.links || edits.current.cards !== p.cards || edits.current.storyStart !== p.storyStart
  function adjust(patch: Partial<StoryBoard>) {
    set({ ...data, ...patch })
    confirm(false)
    warn('')
    tell('')
  }
  function pickCard(id: string) {
    select(id)
    point(undefined)
    view('')
    newScene(false)
    hasText(false)
    warn('')
    tell('')
  }
  function change(link: Link, patch: Partial<Link>) {
    adjust({ links: data.links.map((l) => (l === link ? { ...l, ...patch } : l)) })
  }
  function attach(to: string) {
    if (!current || !to) return
    const l = { id: uid(), from: current.id, to }
    adjust({ links: [...data.links, l] })
    point(undefined)
    view(l.id)
  }
  function save() {
    if (stale || !data.storyStart || !dirty || busy) return
    edits.current = { cards: data.cards, links: data.links, storyStart: data.storyStart }
    update(data, 'Saved canvas path', 'Before canvas path')
    point(undefined)
    tell('Path saved')
    confirm(false)
  }
  function exit() {
    if (busy) {
      request.current?.abort()
      report('')
      return
    }
    if (playing) {
      travel(undefined)
      return
    }
    if (
      typing ||
      (dirty &&
        !stale &&
        (!!p.storyStart ||
          data.storyStart !== implicit.current ||
          data.cards !== p.cards ||
          data.links !== p.links))
    ) {
      confirm(true)
      return
    }
    close()
  }
  function play() {
    point(undefined)
    confirm(false)
    newScene(false)
    travel([first])
    tell('')
  }
  function follow(l: Link) {
    if (!trail) {
      view(l.id)
      return
    }
    if (l.requires && !path?.has(l.requires)) return
    if (trail.length >= 500) {
      warn('Restart the path to explore more choices.')
      return
    }
    travel([...trail, l.to])
  }
  function placement(x: number, y: number) {
    const l = all.find((l) => l.id === placing)
    if (!l) return
    change(l, { pin: { x: Math.min(96, Math.max(4, x)), y: Math.min(96, Math.max(4, y)) } })
    point(undefined)
  }
  async function prototype() {
    if (dirty || busy || pending || stale || map.issue) return
    const runner = new AbortController()
    const signal = runner.signal
    request.current = runner
    warn('')
    report('Preparing scenes…')
    try {
      const pictures = images ? await storyImages(scenes, signal) : new Map<string, string>()
      const { game, checks } = buildStory(p, map, pictures)
      for (const [i, check] of checks.entries()) {
        signal.throwIfAborted()
        report('Testing route ' + (i + 1) + ' of ' + checks.length + '…')
        const result = await runCheck(document.createElement('canvas'), game, check, signal)
        if (!result.pass)
          throw Error(
            result.error ||
              'The player could not complete “' + check.name + '”. Review the choices on this route.',
          )
      }
      signal.throwIfAborted()
      if (latest.current !== p) throw Error('The project changed. Reopen the path to preview it.')
      offerCanvas(p, game, pathBrief(map, false), checks, images)
      prepare('')
    } catch (e) {
      if (!signal.aborted) warn((e as Error).message)
    } finally {
      if (!signal.aborted) report('')
    }
  }
  return (
    <Modal title="Canvas paths" wide close={exit}>
      <div className="cp-root">
        {stale && <p role="alert">The canvas changed elsewhere. Reopen paths to see the current cards.</p>}
        <div className="cp-content" inert={!!busy}>
          {current && (
            <header inert={adding}>
              {playing ? (
                <>
                  <button
                    className="ml-link"
                    disabled={trail!.length <= 1}
                    onClick={() => travel(trail!.slice(0, -1))}
                  >
                    <ArrowLeft size={16} /> Back one
                  </button>
                  <span>
                    {path?.size} of {scenes.length} visited
                  </span>
                  <button className="ml-link" onClick={play}>
                    <RotateCcw size={16} /> Restart
                  </button>
                  <button
                    className="ml-btn"
                    onClick={() => {
                      pickCard(current.id)
                      travel(undefined)
                    }}
                  >
                    Edit path
                  </button>
                </>
              ) : (
                <>
                  <label>
                    Editing scene
                    <select
                      aria-label="Editing scene"
                      value={current.id}
                      onChange={(e) => pickCard(e.target.value)}
                    >
                      <CardList cards={data.cards} />
                    </select>
                  </label>
                  <label>
                    Opening scene
                    <select
                      aria-label="Opening scene"
                      value={first}
                      onChange={(e) => {
                        adjust({ storyStart: e.target.value })
                        pickCard(e.target.value)
                      }}
                    >
                      <CardList cards={data.cards} />
                    </select>
                  </label>
                  <button className="ml-btn" onClick={play}>
                    <Play />
                    Play path
                  </button>
                </>
              )}
            </header>
          )}
          {current && (
            <section inert={adding} className={'cp-layout' + (playing ? ' cp-live' : '')}>
              <div className="cp-side">
                <Panel
                  key={current.id}
                  c={current}
                  map={map}
                  project={p}
                  visited={path}
                  placing={placing}
                  go={follow}
                  place={placement}
                  images={images}
                />
                {!playing && (
                  <small>
                    {placing
                      ? 'Click the picture to place the marker.'
                      : current.id === first
                        ? 'Opening scene'
                        : map.included.has(current.id)
                          ? 'Scene ' + (scenes.indexOf(current) + 1)
                          : 'Outside the opening path'}
                  </small>
                )}
              </div>
              <div className="cp-main">
                <strong aria-live="polite">{cardTitle(current)}</strong>
                {sceneText(current) && <p>{sceneText(current)}</p>}
                {playing ? (
                  <>
                    {routes.map((l, i) => {
                      const locked = !!l.requires && !path?.has(l.requires)
                      return (
                        <button className="cp-go" disabled={locked} key={l.id} onClick={() => follow(l)}>
                          <span>{i + 1}</span>
                          <span>
                            {caption(l, byId.get(l.to))}
                            {locked && (
                              <small>
                                <LockKeyhole size={13} /> Visit {cardTitle(byId.get(l.requires!)!)} first
                              </small>
                            )}
                          </span>
                          <ChevronRight />
                        </button>
                      )
                    })}
                    {!routes.length && (
                      <div className="cp-end">
                        <Flag /> End of this path
                      </div>
                    )}
                    {hardStop && (
                      <div className="cp-end">All choices are locked. Go back or change a required visit.</div>
                    )}
                  </>
                ) : (
                  <>
                    <b>Choices</b>
                    {!all.length && (
                      <small>
                        {data.cards.length > 1
                          ? 'An ending has no choices. Connect to another card to continue.'
                          : 'Add a scene to give the player a choice.'}
                      </small>
                    )}
                    <div className="cp-scroll">
                      {all.map((l) => (
                        <button
                          className="cp-row"
                          key={l.id}
                          aria-expanded={l === choice}
                          onClick={() => {
                            view(l === choice ? '' : l.id)
                            point(undefined)
                          }}
                        >
                          <span>{l.skip ? '–' : routes.indexOf(l) + 1}</span>
                          <span>
                            {caption(l, byId.get(l.to))}
                            <small>{l.skip ? 'Canvas only' : 'To ' + cardTitle(byId.get(l.to)!)}</small>
                          </span>
                          {l.requires && <LockKeyhole size={15} />}
                          {l.pin && <MapPin size={15} />}
                          <ChevronRight size={16} />
                        </button>
                      ))}
                    </div>
                    {data.links.length < 8000 && (
                      <div className="cp-connect">
                        <select
                          aria-label="Connect to card"
                          value=""
                          onChange={(e) => attach(e.target.value)}
                          disabled={data.cards.length < 2}
                        >
                          <option value="">Connect to card…</option>
                          <CardList cards={data.cards} except={current.id} />
                        </select>
                        <button
                          className="ml-btn"
                          disabled={data.cards.length >= 4000}
                          onClick={() => {
                            newScene(!adding)
                            view('')
                            point(undefined)
                          }}
                        >
                          <Plus />
                          Add scene
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          )}

          {!playing && adding && (
            <form
              className="cp-block"
              onChange={(e) => {
                const form = new FormData(e.currentTarget)
                hasText(!!(form.get('title') || form.get('body')))
                confirm(false)
              }}
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                const title = String(form.get('title') || '').trim()
                if (!title) return
                const c = note(title, String(form.get('body') || '').trim())
                const next = { ...c, ...spaceFor(data.cards, c.w, c.h) }
                const edge = current ? { id: uid(), from: current.id, to: next.id } : undefined
                adjust({
                  cards: [...data.cards, next],
                  storyStart: first || next.id,
                  links: edge ? [...data.links, edge] : data.links,
                })
                pickCard(next.id)
              }}
            >
              <b>
                {current
                  ? 'Add a choice from “' + cardTitle(current) + '”'
                  : 'Start a playable path with a canvas note'}
              </b>
              <label>
                New scene name
                <input autoFocus required name="title" maxLength={48} placeholder="The old pier" />
              </label>
              <label>
                Narration
                <textarea name="body" maxLength={180} placeholder="The last ferry is leaving. What do you do?" />
              </label>
              <div className="cp-buttons">
                {current && (
                  <button
                    type="button"
                    className="ml-link"
                    onClick={() => {
                      newScene(false)
                      hasText(false)
                      confirm(false)
                    }}
                  >
                    Cancel
                  </button>
                )}
                <button className="ml-btn">{current ? 'Connect new scene' : 'Add first scene'}</button>
              </div>
            </form>
          )}
          {!playing && !adding && choice && current && (
            <section className="cp-block">
              <div className="cp-fields">
                <label>
                  Choice label
                  <input
                    disabled={choice.skip}
                    maxLength={80}
                    value={choice.label || ''}
                    placeholder={cardTitle(byId.get(choice.to)!)}
                    onChange={(e) => change(choice, { label: e.target.value || undefined })}
                  />
                </label>
                <label>
                  Visit first
                  <select
                    aria-label="Visit first"
                    value={choice.requires || ''}
                    disabled={choice.skip}
                    onChange={(e) => change(choice, { requires: e.target.value || undefined })}
                  >
                    <option value="">No requirement</option>
                    <CardList cards={data.cards} except={current.id} />
                  </select>
                </label>
              </div>
              <div className="cp-buttons">
                <label className="cp-check">
                  <input
                    type="checkbox"
                    checked={!choice.skip}
                    onChange={(e) => {
                      point(undefined)
                      change(choice, { skip: e.target.checked ? undefined : true })
                    }}
                  />
                  Use this choice
                </label>
                {!choice.skip && (
                  <button
                    className="ml-link"
                    aria-pressed={placing === choice.id}
                    onClick={() => point(placing === choice.id ? undefined : choice.id)}
                  >
                    <MapPin size={16} />{' '}
                    {placing === choice.id ? 'Cancel marker' : choice.pin ? 'Move marker' : 'Place marker'}
                  </button>
                )}
                {choice.pin && !choice.skip && (
                  <button
                    className="ml-link"
                    onClick={() => {
                      change(choice, { pin: undefined })
                      point(undefined)
                    }}
                  >
                    Clear marker
                  </button>
                )}
                <Icon
                  title="Remove connection"
                  onClick={() => {
                    adjust({ links: data.links.filter((l) => l !== choice) })
                    view('')
                    point(undefined)
                  }}
                >
                  <Trash2 />
                </Icon>
              </div>
              {placing && (
                <div className="cp-coords">
                  <small>Click the picture above or place the marker from the top left.</small>
                  {(['x', 'y'] as const).map((axis) => (
                    <label key={axis}>
                      {axis.toUpperCase()} (%)
                      <input
                        type="number"
                        min={4}
                        max={96}
                        value={choice.pin?.[axis] ?? 50}
                        onChange={(e) =>
                          change(choice, {
                            pin: {
                              x: 50,
                              y: 50,
                              ...choice.pin,
                              [axis]: Math.max(4, Math.min(96, Math.round(Number(e.target.value)))),
                            },
                          })
                        }
                      />
                    </label>
                  ))}
                  <button className="ml-btn" onClick={() => placement(choice.pin?.x ?? 50, choice.pin?.y ?? 50)}>
                    Set marker
                  </button>
                </div>
              )}
              {choice.pin &&
                marked.some(
                  (l) =>
                    l !== choice &&
                    Math.hypot((l.pin!.x - choice.pin!.x) * 4.16, (l.pin!.y - choice.pin!.y) * 4.88) < 42,
                ) && <small>Markers overlap. Move one so both choices are easy to tap.</small>}
              {choice.skip && <small>The connector stays on the idea canvas. This path leaves it out.</small>}
            </section>
          )}
          {playing && (
            <div className="cp-trace">
              {trail!.slice(-7).map((id, n) => (
                <span key={n}>{cardTitle(byId.get(id)!)}</span>
              ))}
            </div>
          )}
          {!playing && current && !adding && (
            <>
              <section className="cp-summary">
                <div>
                  <Route size={16} /> {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'} · {edges.length}{' '}
                  {edges.length === 1 ? 'choice' : 'choices'} · {map.limited ? 'At least ' : ''}
                  {map.routes.size} reachable {map.routes.size === 1 ? 'ending' : 'endings'}
                </div>
                {map.issue && <small>{map.issue}</small>}
                {!!issues && !map.limited && (
                  <div className="cp-warnings">
                    {[...map.blocked].map((id) => (
                      <button className="ml-link" key={id} onClick={() => pickCard(id)}>
                        All choices can lock at {cardTitle(byId.get(id)!)}
                      </button>
                    ))}
                    {missing.map((c) => (
                      <button className="ml-link" key={'end-' + c.id} onClick={() => pickCard(c.id)}>
                        Unreachable ending · {cardTitle(c)}
                      </button>
                    ))}
                    {map.unusable.slice(0, 6).map((l) => (
                      <button
                        className="ml-link"
                        key={'link-' + l.id}
                        onClick={() => {
                          pickCard(l.from)
                          view(l.id)
                        }}
                      >
                        Unavailable · {caption(l, byId.get(l.to))}
                      </button>
                    ))}
                  </div>
                )}
                {!!map.routes.size && (
                  <details>
                    <summary>Routes to endings</summary>
                    {[...map.routes.entries()].map(([end, steps]) => (
                      <p key={end}>
                        <b>{cardTitle(byId.get(end)!)}</b> ·{' '}
                        {steps.map((s) => caption(s, byId.get(s.to))).join(' → ')}
                      </p>
                    ))}
                  </details>
                )}
              </section>
              {pending ? (
                <small>Finish the current game preview before preparing another one.</small>
              ) : (
                !dirty &&
                !!edges.length && (
                  <>
                    {canBuild && !map.issue && (
                      <>
                        {scenes.some((c) => c.image || c.kind === 'drawing') && (
                          <label className="cp-check">
                            <input
                              type="checkbox"
                              checked={images}
                              onChange={(e) => include(e.target.checked)}
                              disabled={!!busy}
                            />
                            Include pictures and sketches · Up to eight
                          </label>
                        )}
                        <small>
                          A local preview copies the connected cards into editable scenes and choices. It uses the
                          first 48 characters of titles and 180 of narration. Long lines may shorten for the
                          player. Routes up to 40 choices are tested.
                        </small>
                      </>
                    )}
                    {connection && (
                      <small>
                        {!connection.current
                          ? 'The game has separate edits. Use a brief to keep them when updating your path.'
                          : !changed
                            ? 'The game matches this path. Changes to the canvas can be previewed here.'
                            : 'Preview changes to this game. Review effects on linked tools and route checks before applying.'}
                      </small>
                    )}
                    {!p.concept && !connection && (
                      <small>
                        Prepare a request to add this path to the current game. Review the text before you send it.
                      </small>
                    )}
                  </>
                )
              )}
            </>
          )}
        </div>
        {problem && <p role="alert">{problem}</p>}
        {saved && <small role="status">{saved}</small>}
        {discarded ? (
          <div className="cp-buttons">
            <b>{typing ? 'Discard the new scene and unsaved path changes?' : 'Discard the path changes?'}</b>
            <button className="ml-btn" onClick={() => confirm(false)}>
              Keep editing
            </button>
            <button className="ml-btn" onClick={close}>
              Discard changes
            </button>
          </div>
        ) : (
          !playing &&
          !adding &&
          current && (
            <div className="cp-buttons cp-footer">
              <button className="ml-link" onClick={exit}>
                {busy ? 'Cancel test' : 'Back to canvas'}
              </button>
              {busy ? (
                <strong role="status">{busy}</strong>
              ) : dirty ? (
                <button className="ml-btn primary" disabled={stale} onClick={save}>
                  Save path
                </button>
              ) : (
                !pending &&
                !stale &&
                !!edges.length && (
                  <>
                    <button className="ml-btn" onClick={() => prepare(pathBrief(map, !p.concept))}>
                      Prepare game brief
                    </button>
                    {canBuild && changed && !map.issue && (
                      <button className="ml-btn primary" onClick={() => void prototype()}>
                        <Play />
                        {connection ? 'Preview path update' : 'Preview as game'}
                      </button>
                    )}
                  </>
                )
              )}
            </div>
          )
        )}
      </div>
    </Modal>
  )
}
