import { currentGame, uid } from '../model'
import { requirement } from './mission'
import { MissionPlan, type StoryProps } from './MissionPlan'
import './mission.css'
import { worldIndex } from '../book/world'
import { resolveScreen } from './links'
import { useState, useEffect, useMemo, type DragEvent } from 'react'
import {
  ArrowDown,
  ArrowUp,
  Camera,
  ChevronDown,
  ChevronUp,
  Clapperboard,
  GripVertical,
  ImagePlus,
  MapPin,
  Navigation,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { describeBeat, mission, sameWorld, type Beat } from './types'
import { FrameEditor } from './FrameEditor'
import { revisit } from './Playtest'
import './director.css'

export { Playtest } from './Playtest'

export function Storyboard(props: StoryProps) {
  return <Board key={props.project.id} {...props} />
}

function Board(props: StoryProps) {
  const { project, update, navigate, ask } = props
  const { beats, game, cards } = project
  const [planning, plan] = useState<string>()
  const active = currentGame(project)
  const world = useMemo(
    () => (beats.some((b) => b.subject?.screen?.entry) ? worldIndex(project) : undefined),
    [project],
  )
  const steps = beats.filter((b) => b.objective)
  const [edited, setEdited] = useState<Beat>()
  const [remove, setRemove] = useState('')
  const [drag, setDrag] = useState('')
  const [over, setOver] = useState('')
  useEffect(() => {
    if (props.jump?.id.startsWith('mission/')) {
      const id = props.jump.id.slice(8)
      if (beats.some((b) => b.id === id)) plan(id)
    } else if (props.jump) document.getElementById('md-beat-' + props.jump.id)?.focus()
  }, [props.jump])
  const count = beats.length
  const template = !project.concept && !project.activeGameId
  const path = template ? mission(beats, game) : []
  const images = cards.flatMap((c) => (c.image ? [{ title: c.title, image: c.image }] : []))

  function change(next: Beat[], reason: string) {
    const waypoints = template ? mission(next, game) : []
    const changed = JSON.stringify(waypoints) !== JSON.stringify(path)
    update({ beats: next, ...(changed ? { game: { ...game, waypoints } } : {}) }, reason)
  }
  function add() {
    setEdited({ id: uid(), title: 'Beat ' + (count + 1), notes: '', image: '' })
  }
  function save(beat: Beat, send: boolean) {
    const exists = beats.some((b) => b.id === beat.id)
    const next = exists ? beats.map((b) => (b.id === beat.id ? beat : b)) : [...beats, beat]
    change(next, (exists ? 'Edited ' : 'Added ') + beat.title)
    setEdited(undefined)
    if (send) ask(describeBeat(beat), beat.image || undefined)
  }
  function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || from >= count || to >= count) return
    const next = [...beats]
    next.splice(to, 0, ...next.splice(from, 1))
    change(next, 'Reordered storyboard')
  }
  function drop(e: DragEvent, to: number) {
    if (!drag) return
    e.preventDefault()
    move(
      beats.findIndex((b) => b.id === drag),
      to,
    )
    setDrag('')
    setOver('')
  }

  return (
    <>
      <section className="md-story" aria-label="Storyboard">
        <div className="md-story-inner">
          <div className="md-row md-story-head">
            <div>
              <h2>Mission sequence</h2>
              <p>
                {count} {count === 1 ? 'beat' : 'beats'}
                {!!steps.length && ' · ' + steps.length + ' mission step' + (steps.length === 1 ? '' : 's')}
                {template &&
                  game.kind !== 'puzzle' &&
                  '  ·  ' + path.length + ' playable waypoint' + (path.length === 1 ? '' : 's')}
              </p>
            </div>
            <div className="md-row ms-toolbar">
              {count > 0 && (
                <button className="md-btn md-bordered" onClick={() => plan((steps[0] || beats[0]).id)}>
                  <Clapperboard /> Plan mission
                </button>
              )}
              <button className="md-btn md-bordered" onClick={add}>
                <Plus /> Add beat
              </button>
              {!project.concept && (
                <button
                  className="md-btn md-primary"
                  title="Open playtest to capture a moment"
                  onClick={() => navigate('play')}
                >
                  <Camera /> Capture in game
                </button>
              )}
            </div>
          </div>
          {!count ? (
            <div className="md-empty">
              <Clapperboard />
              <h3>Plan your first moment</h3>
              <p>
                Add a sketch or a note, or capture a frame during a playtest. Connect the moments to direct a
                mission.
              </p>
              <button className="md-btn md-bordered" onClick={add}>
                <Plus /> Start storyboard
              </button>
            </div>
          ) : (
            <>
              <ol>
                {beats.map((b, i) => {
                  const canVisit = template && sameWorld(b, game)
                  const link = b.subject
                  const captured = world && resolveScreen(active, link, world)
                  const editor =
                    captured?.system ??
                    (link?.layout && link.game === active?.id
                      ? active.systems?.find(
                          (s) =>
                            s.kind === 'scene' &&
                            s.key === link.layout &&
                            s.value.some((row) => row.id === link.object),
                        )
                      : undefined)
                  return (
                    <li
                      key={b.id}
                      className={drag === b.id ? 'md-lifted' : over === b.id ? 'md-over' : ''}
                      onDragOver={(e) => {
                        if (drag) {
                          e.preventDefault()
                          setOver(b.id)
                        }
                      }}
                      onDrop={(e) => drop(e, i)}
                    >
                      <div className="md-track">
                        <span>{String(i + 1).padStart(2, '0')}</span>
                        <button
                          className="md-btn md-square"
                          aria-label="Move beat up"
                          title="Move up"
                          disabled={!i}
                          onClick={() => move(i, i - 1)}
                        >
                          <ChevronUp />
                        </button>
                        <span
                          className="md-grip"
                          title="Drag to reorder"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.effectAllowed = 'move'
                            e.dataTransfer.setData('text/plain', b.id)
                            setDrag(b.id)
                          }}
                          onDragEnd={() => {
                            setOver('')
                            setDrag('')
                          }}
                        >
                          <GripVertical />
                        </span>
                        <button
                          className="md-btn md-square"
                          aria-label="Move beat down"
                          title="Move down"
                          disabled={i === count - 1}
                          onClick={() => move(i, i + 1)}
                        >
                          <ChevronDown />
                        </button>
                      </div>
                      <article>
                        <button className="md-photo" title="Edit frame" onClick={() => setEdited(b)}>
                          {b.image ? (
                            <img src={b.image} alt={b.title} />
                          ) : (
                            <>
                              <ImagePlus /> Add a frame
                            </>
                          )}
                        </button>
                        <div className="md-details">
                          <div className="md-row">
                            <button id={'md-beat-' + b.id} className="md-beat-title" onClick={() => setEdited(b)}>
                              {b.title}
                            </button>
                            <button
                              className="md-btn md-square"
                              title="Edit beat"
                              aria-label="Edit beat"
                              onClick={() => setEdited(b)}
                            >
                              <Pencil />
                            </button>
                            <button
                              className="md-btn md-square"
                              title="Remove beat"
                              aria-label="Remove beat"
                              onClick={() => setRemove(b.id)}
                            >
                              <Trash2 />
                            </button>
                          </div>
                          {b.objective && (
                            <button className="ms-goal" onClick={() => plan(b.id)}>
                              <b>Step {steps.indexOf(b) + 1}</b> {b.objective.goal}
                              {b.objective.unlock && (
                                <small style={{ display: 'block' }}>{requirement(steps, steps.indexOf(b))}</small>
                              )}
                            </button>
                          )}
                          {b.notes ? (
                            <p>{b.notes}</p>
                          ) : (
                            <button className="md-add-notes" onClick={() => setEdited(b)}>
                              Add direction…
                            </button>
                          )}
                          <div className="md-row md-actions">
                            {remove === b.id ? (
                              <>
                                <span>
                                  {steps.some((t) => t.objective?.unlock?.after.includes(b.id))
                                    ? 'Remove this prerequisite? Review the affected mission links afterward.'
                                    : 'Remove beat?'}
                                </span>
                                <button
                                  className="md-btn md-bordered"
                                  onClick={() => {
                                    change(
                                      beats.filter((beat) => beat.id !== b.id),
                                      'Removed ' + b.title,
                                    )
                                    setRemove('')
                                  }}
                                >
                                  Remove
                                </button>
                                <button
                                  className="md-btn md-square"
                                  aria-label="Cancel"
                                  onClick={() => setRemove('')}
                                >
                                  <X />
                                </button>
                              </>
                            ) : (
                              <>
                                {editor && link ? (
                                  <button
                                    className="md-btn md-bordered"
                                    onClick={() =>
                                      navigate(
                                        'tools',
                                        'system/' + editor.key,
                                        captured ? captured.jump : link.object,
                                      )
                                    }
                                    title={'Select ' + link.object + ' in ' + editor.title}
                                  >
                                    <MapPin /> Open {editor.title}
                                  </button>
                                ) : link?.layout || link?.screen?.entry ? (
                                  <span className="ms-lost">Object no longer linked</span>
                                ) : null}
                                {canVisit && (
                                  <>
                                    <button
                                      className="md-btn md-bordered"
                                      title="Include this location in the playable mission, in storyboard order"
                                      aria-pressed={!!b.waypoint}
                                      onClick={() => save({ ...b, waypoint: !b.waypoint }, false)}
                                    >
                                      <MapPin /> Waypoint
                                    </button>
                                    <button
                                      className="md-btn md-bordered"
                                      title="Return to this location in Playtest"
                                      onClick={() => revisit(props, b)}
                                    >
                                      <Navigation /> Revisit
                                    </button>
                                  </>
                                )}
                                <button
                                  className="md-btn md-bordered"
                                  onClick={() => ask(describeBeat(b), b.image || undefined)}
                                >
                                  <Sparkles /> Ask Codex
                                </button>
                                <div className="md-row md-narrow-order">
                                  <button
                                    className="md-btn md-square"
                                    disabled={!i}
                                    title="Move beat up"
                                    onClick={() => move(i, i - 1)}
                                  >
                                    <ArrowUp />
                                  </button>
                                  <button
                                    className="md-btn md-square"
                                    disabled={i === count - 1}
                                    title="Move beat down"
                                    onClick={() => move(i, i + 1)}
                                  >
                                    <ArrowDown />
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    </li>
                  )
                })}
              </ol>
              <button className="md-btn md-add" onClick={add}>
                <Plus /> Add next beat
              </button>
            </>
          )}
        </div>
        {edited && (
          <FrameEditor
            initial={edited}
            isNew={!beats.some((b) => b.id === edited.id)}
            game={template ? game : undefined}
            images={images}
            save={save}
            close={() => setEdited(undefined)}
          />
        )}
      </section>
      {planning !== undefined && <MissionPlan {...props} initial={planning} close={() => plan(undefined)} />}
    </>
  )
}
