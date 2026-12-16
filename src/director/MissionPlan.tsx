import { useState, useMemo } from 'react'
import { Check, Clapperboard, Image, Sparkles } from 'lucide-react'
import { sameSchema } from '../engine/cartridge/systems'
import { currentGame } from '../model'
import { Modal } from '../ui'
import { SystemReview } from '../workshop/SystemReview'
import {
  missionData,
  missionKey,
  missionLimit,
  missionPrompt,
  objectiveFor,
  readMission,
  mergeMission,
  acceptsMission,
  plannedFlow,
  hasPaths,
} from './mission'
import { UnlockField, PathPreview } from './PathPreview'
import { missionSheet } from './sheet'
import type { DirectorProps, Beat } from './types'

export type StoryProps = DirectorProps & {
  hasPreview: boolean
  develop: (prompt: string, image?: string) => void
}
type Props = StoryProps & { initial: string; close: () => void }

export function MissionPlan({ initial, close, project, update, develop, hasPreview }: Props) {
  const game = currentGame(project)
  const [selected, pick] = useState(initial)
  const [drafts, setDrafts] = useState(
    () => new Map(project.beats.map((b) => [b.id, b.objective || objectiveFor(b)])),
  )
  const [included, include] = useState(() => new Set(project.beats.filter((b) => b.objective).map((b) => b.id)))
  const [frames, images] = useState(false)
  const [assembling, prepare] = useState(false)
  const [error, report] = useState('')
  const [discard, warn] = useState(false)
  const beats = useMemo(
    () =>
      project.beats.map((beat) => ({
        ...beat,
        objective: included.has(beat.id) ? drafts.get(beat.id) : undefined,
      })),
    [project.beats, drafts, included],
  )
  const current = beats.find((b) => b.id === selected) ?? beats[0]
  const steps = beats.filter((b) => b.objective)
  const count = steps.length
  const incomplete = steps.find((b) => !b.objective?.goal.trim() || !b.objective.trigger.trim())
  const dirty = beats.some((b, i) => JSON.stringify(b.objective) !== JSON.stringify(project.beats[i]?.objective))
  const old = game?.systems?.find((s) => s.key === missionKey)
  const paths = plannedFlow(steps)
  const mission = useMemo(() => readMission(missionData(beats, old)), [beats, old])
  const upgrade = old && mission && !sameSchema(old, mission) && acceptsMission(old, mission)
  const targets =
    game?.systems?.flatMap((s) =>
      s.kind === 'stage'
        ? s.value.map((r) => ({ id: s.key + '/' + r.id, title: s.title + ' · ' + (r.label || r.id) }))
        : s.kind === 'scene'
          ? s.value.map((r) => ({ id: String(r.id), title: s.title + ' · ' + r.label }))
          : [],
    ) || []
  for (const { subject, title } of beats)
    if (subject?.screen && subject.game === game?.id && !targets.some((t) => t.id === subject.object))
      targets.push({ id: subject.object, title })
  const pictures = steps.filter((b) => b.image).length
  const issue = useMemo(() => {
    if (!mission || !game) return ''
    if (old && !acceptsMission(old, mission))
      return 'A different game editor already uses the storyMission key. Rename it before connecting this plan.'
    try {
      mergeMission(game, mission)
      return ''
    } catch (e) {
      return (e as Error).message
    }
  }, [game, mission, old])
  const synced = old && mission && JSON.stringify(old.value) === JSON.stringify(mission.value)
  function toggle(beat: Beat) {
    const next = new Set(included)
    if (next.has(beat.id)) next.delete(beat.id)
    else next.add(beat.id)
    include(next)
  }
  function change<K extends keyof NonNullable<Beat['objective']>>(
    key: K,
    value: NonNullable<Beat['objective']>[K],
  ) {
    setDrafts(new Map(drafts).set(current.id, { ...drafts.get(current.id)!, [key]: value }))
  }
  function save() {
    if (dirty)
      update(
        { beats },
        count ? 'Planned ' + count + ' mission step' + (count === 1 ? '' : 's') : 'Cleared mission plan',
      )
  }
  async function openBrief() {
    if (!mission || hasPreview || issue || assembling) return
    prepare(true)
    try {
      const sheet = frames ? await missionSheet(steps) : undefined
      save()
      close()
      develop(missionPrompt(game?.title || project.name, count, hasPaths(mission)), sheet)
    } catch {
      prepare(false)
      report('A frame could not be read. Try again without the reference sheet.')
    }
  }
  const step = steps.indexOf(current)
  return (
    <Modal
      wide
      title="Plan mission"
      close={() => {
        if (!assembling) dirty ? warn(true) : close()
      }}
    >
      <div className="ms-plan">
        <p>Choose playable steps. Follow the storyboard order or decide what unlocks each objective.</p>
        <div className="ms-grid">
          <nav aria-label="Choose a beat">
            {beats.map((b, i) => {
              const index = steps.indexOf(b)
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-label={'Beat ' + (i + 1) + ' · ' + b.title}
                  aria-pressed={b.id === current.id}
                  onClick={() => pick(b.id)}
                >
                  {b.image ? <img src={b.image} alt="" /> : <Clapperboard />}
                  <span>
                    <small>{index >= 0 ? 'Step ' + (index + 1) : 'Beat ' + (i + 1)}</small>
                    {b.title}
                  </span>
                  {index >= 0 && <Check />}
                </button>
              )
            })}
          </nav>
          <fieldset disabled={assembling}>
            <label className="ms-check">
              <input
                type="checkbox"
                checked={!!current.objective}
                disabled={!current.objective && count >= missionLimit}
                onChange={() => toggle(current)}
              />{' '}
              Use this beat as a step
            </label>
            {current.objective ? (
              <div className="ms-fields">
                <label>
                  Objective
                  <input
                    maxLength={180}
                    placeholder="What should the player do?"
                    value={current.objective.goal}
                    onChange={(e) => change('goal', e.target.value)}
                  />
                </label>
                <label>
                  Trigger
                  <input
                    maxLength={180}
                    placeholder="Cross the bridge with a lantern"
                    value={current.objective.trigger}
                    onChange={(e) => change('trigger', e.target.value)}
                  />
                </label>
                <label>
                  Outcome
                  <input
                    maxLength={180}
                    placeholder="The door opens (optional)"
                    value={current.objective.outcome}
                    onChange={(e) => change('outcome', e.target.value)}
                  />
                </label>
                <label>
                  Target object
                  <input
                    list="ms-layout"
                    maxLength={180}
                    placeholder="Object ID (optional)"
                    value={current.objective.target}
                    onChange={(e) => change('target', e.target.value)}
                  />
                </label>
                <UnlockField steps={steps} index={step} change={(unlock) => change('unlock', unlock)} />
                <datalist id="ms-layout">
                  {targets.map((r, i) => (
                    <option key={i} value={r.id}>
                      {r.title}
                    </option>
                  ))}
                </datalist>
              </div>
            ) : (
              <div className="ms-still">
                {current.image && <img src={current.image} alt={current.title} />}
                <strong>{current.title}</strong>
                <p>
                  {count >= missionLimit
                    ? 'This plan already has ' + missionLimit + ' steps. Remove one to include another.'
                    : current.notes || 'This beat will stay on your storyboard.'}
                </p>
              </div>
            )}
          </fieldset>
        </div>
        {paths.flow && (
          <PathPreview
            key={JSON.stringify([steps.map((b) => b.id), paths.flow.rules])}
            steps={steps}
            flow={paths.flow}
          />
        )}
        <section className="ms-sync">
          <strong>
            {count} of {missionLimit} steps
            {synced ? ' · Matches the game' : old && mission && !issue ? ' · Game has different steps' : ''}
          </strong>
          {incomplete ? (
            <p role="alert">
              Add an objective and trigger for{' '}
              <button className="ml-link" onClick={() => pick(incomplete.id)}>
                {incomplete.title}
              </button>
              .
            </p>
          ) : count && paths.error ? (
            <p role="alert">
              {paths.error}{' '}
              {paths.id && (
                <button className="ml-link" type="button" onClick={() => pick(paths.id!)}>
                  Edit unlock rule
                </button>
              )}
            </p>
          ) : count && !mission ? (
            <p role="alert">Shorten the mission or check the beat IDs.</p>
          ) : issue ? (
            <p role="alert">{issue}</p>
          ) : upgrade ? (
            <p>
              Prepare a game preview to add branching support. The saved game still follows its original sequence.
            </p>
          ) : mission && game && old && !synced ? (
            <>
              <p>
                Test these steps with the current game logic. For new mechanics or triggers, prepare a Codex
                preview.
              </p>
              <div className="ms-buttons">
                <SystemReview
                  project={project}
                  editor={{ gameId: game.id, system: old }}
                  proposed={mission}
                  disabled={assembling}
                  update={(patch, reason, checkpoint) =>
                    update(patch.cartridges ? { ...patch, beats } : patch, reason, checkpoint)
                  }
                  onApply={close}
                />
              </div>
            </>
          ) : (
            <p>
              {old && !count
                ? 'Clearing this plan leaves the current game unchanged.'
                : 'Save the plan here or prepare a game preview. You can edit the brief before sending it to Codex.'}
            </p>
          )}
          {!!pictures && (
            <label className="ms-check">
              <input
                type="checkbox"
                checked={frames}
                disabled={assembling}
                onChange={(e) => {
                  images(e.target.checked)
                  report('')
                }}
              />
              <Image size={16} /> Attach {pictures} {pictures === 1 ? 'frame' : 'frames'} as a numbered reference
              sheet
            </label>
          )}
          {hasPreview && <p>Apply or discard the existing game preview before preparing another.</p>}
          {error && <p role="alert">{error}</p>}
        </section>
        {discard ? (
          <div className="ms-buttons" role="alert">
            Discard unsaved changes?
            <button className="ml-btn" onClick={() => warn(false)}>
              Keep editing
            </button>
            <button className="ml-btn" onClick={close}>
              Discard plan changes
            </button>
          </div>
        ) : (
          <div className="ms-buttons ms-footer">
            <button
              className="ml-btn"
              disabled={assembling || !dirty || !!(count && !mission)}
              onClick={() => {
                save()
                close()
              }}
            >
              Save plan
            </button>
            <button
              className="ml-btn primary"
              disabled={!mission || hasPreview || !!issue || assembling}
              onClick={openBrief}
            >
              <Sparkles />
              {assembling ? 'Preparing…' : 'Prepare game preview'}
            </button>
          </div>
        )}
      </div>
    </Modal>
  )
}
