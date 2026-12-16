import { useEffect, useState } from 'react'
import { ArrowLeft, ArrowUpRight, Check, Grid2X2, Mountain, Play, Redo2, Route, Undo2 } from 'lucide-react'
import { Modal } from '../ui'
import type { PanelProps } from '../types'
import { mission } from '../director/types'
import { activeLevel, chosenLevel, generatedLevel, levelNames, readLevel } from '../engine/levels'
import { LightBoard } from './LightBoard'
import { CourseGraph } from './CourseGraph'
import { Preview } from './Preview'
import {
  applyLevel,
  levelBase,
  levelChanges,
  levelDescription,
  levelId,
  levelPreview,
  keepDraft,
  readDraft,
  same,
  sizeLabel,
  type LevelEdit,
  designSummary,
} from './levelDesign'
import './templateEditor.css'

type Props = Pick<PanelProps, 'project' | 'update' | 'navigate'>
type History = { now: LevelEdit; past: LevelEdit[]; next: LevelEdit[]; group?: number }

export function TemplateEntry({ project, navigate }: Pick<Props, 'project' | 'navigate'>) {
  const game = project.game
  const Glyph = game.kind === 'puzzle' ? Grid2X2 : game.kind === 'platformer' ? Mountain : Route
  const draft = readDraft(project)
  const level = game.level?.kind === game.kind ? game.level : undefined
  const route = mission(project.beats, game)
  return (
    <section className="ws-tools ld-entry">
      <Glyph />
      <div>
        <b>{levelNames[game.kind]}</b>
        <small>
          {draft
            ? 'Unfinished in this tab'
            : route.length
              ? route.length + ' storyboard waypoints active'
              : designSummary(game)}
        </small>
        {level && !activeLevel(game) && <small>Saved design available · {sizeLabel(level)}</small>}
      </div>
      <button className="ws-btn" onClick={() => navigate('tools', levelId(game.kind))}>
        {draft ? 'Resume level' : 'Design level'}
        <ArrowUpRight />
      </button>
    </section>
  )
}
export function TemplateEditor(props: Props) {
  const base = levelBase(props.project)
  return <Design key={props.project.id + base} {...props} base={base} />
}

function Design({ project, update, navigate, base }: Props & { base: string }) {
  const game = project.game
  const current = activeLevel(game) ?? null
  const dormant = !current && game.level?.kind === game.kind ? game.level : undefined
  const route = mission(project.beats, game)
  const [restored] = useState(() => readDraft(project))
  const [warning, warn] = useState(false)
  const [{ now, past, next }, history] = useState<History>(() => ({
    now: restored ? restored.value : current,
    past: [],
    next: [],
  }))
  const [view, resetView] = useState(0)
  const [popup, open] = useState<'review' | 'discard'>()
  const dirty = !same(current, now)
  const [origin, keepOrigin] = useState(restored?.base || base)
  const stale = dirty && origin !== base
  const level = now || generatedLevel(game)
  const playable = !now || !!readLevel(now)
  const name = levelNames[game.kind]
  const board = level.kind === 'puzzle'
  const [release, unpin] = useState(false)
  const [accept, confirm] = useState(false)
  const [ready, loaded] = useState(false)
  const [problem, report] = useState('')
  useEffect(() => {
    warn(!keepDraft(project, dirty ? { base: origin, value: now } : undefined))
  }, [now, dirty, origin])
  function travel(forward: boolean) {
    if (forward ? !next.length : !past.length) return
    history(
      forward
        ? { now: next[0], past: [...past, now], next: next.slice(1) }
        : { now: past.at(-1)!, past: past.slice(0, -1), next: [now, ...next] },
    )
    resetView((v) => v + 1)
  }
  useEffect(() => {
    if (popup || (!dirty && !past.length && !next.length)) return
    function keys(e: KeyboardEvent) {
      if (
        e.defaultPrevented ||
        e.altKey ||
        !(e.metaKey || e.ctrlKey) ||
        document.querySelector('dialog[open]') ||
        (e.target instanceof Element && e.target.closest('input,textarea,select,[contenteditable=true]'))
      )
        return
      const key = e.key.toLowerCase()
      if (key !== 'z' && key !== 'y') return
      e.preventDefault()
      e.stopImmediatePropagation()
      travel(key === 'y' || e.shiftKey)
    }
    window.addEventListener('keydown', keys, true)
    return () => window.removeEventListener('keydown', keys, true)
  })
  function edit(value: LevelEdit, group?: number) {
    if (same(value, now)) return
    history((h) => ({
      now: value,
      group,
      past: group !== undefined && h.group === group ? h.past : [...h.past.slice(-59), h.now],
      next: [],
    }))
  }
  function reset() {
    keepDraft(project)
    keepOrigin(base)
    history({ now: current, past: [], next: [] })
    resetView((v) => v + 1)
    open(undefined)
  }
  function review() {
    loaded(false)
    unpin(false)
    confirm(false)
    report('')
    open('review')
  }
  function save() {
    if (!dirty || !ready || !playable || (stale && !accept)) return
    try {
      const patch = applyLevel(project, now, release)
      keepDraft(project)
      update(
        patch,
        now ? 'Applied ' + name + ' · ' + levelDescription(level) : 'Restored generated level',
        'Before applying level',
      )
      open(undefined)
    } catch (e) {
      report((e as Error).message)
    }
  }
  return (
    <>
      <div className="ws-root">
        <div className="ws-content ld-page">
          <header className="ld-header">
            <button className="ws-link" onClick={() => navigate('tools')}>
              <ArrowLeft />
              Tool workshop
            </button>
            <div className="ld-row">
              <button
                className="ws-btn"
                aria-label="Undo level edit"
                title="Undo level edit (Ctrl+Z)"
                aria-keyshortcuts="Control+z Meta+z"
                disabled={!past.length}
                onClick={() => travel(false)}
              >
                <Undo2 />
              </button>
              <button
                className="ws-btn"
                aria-label="Redo level edit"
                title="Redo level edit (Ctrl+Y)"
                aria-keyshortcuts="Control+y Control+Shift+z Meta+Shift+z"
                disabled={!next.length}
                onClick={() => travel(true)}
              >
                <Redo2 />
              </button>
              <button className="ws-btn ws-primary" disabled={!playable} onClick={review}>
                <Play />
                {dirty ? 'Review level' : 'Test level'}
              </button>
            </div>
          </header>
          <div className="ld-title">
            <div>
              <h2>
                {board
                  ? 'Design a light puzzle'
                  : game.kind === 'platformer'
                    ? 'Shape the jumps'
                    : 'Plot a flight path'}
              </h2>
              <p>
                {board
                  ? 'Paint a starting pattern the player can clear.'
                  : game.kind === 'platformer'
                    ? 'Set each landing and the collectible above it.'
                    : 'Set the order and position of the targets along the route.'}
              </p>
            </div>
            <span role="status">{dirty ? 'Draft in this tab' : current ? 'Saved design' : 'Generated level'}</span>
          </div>
          {warning && (
            <p className="ld-alert" role="alert">
              This tab couldn’t keep the draft. Apply it before leaving.
            </p>
          )}
          {stale && (
            <p className="ld-alert">
              Your saved game changed since this draft began. Review the current settings before applying.
            </p>
          )}
          {dormant && same(now, current) && (
            <div className="ld-alert ld-row">
              This game is using a different size.
              <button
                className="ws-btn"
                onClick={() => {
                  edit(dormant)
                  resetView((v) => v + 1)
                }}
              >
                Edit saved design · {sizeLabel(dormant)}
              </button>
            </div>
          )}
          {!!route.length && (
            <div className="ld-alert ld-row">
              Your game follows {route.length} storyboard waypoint{route.length === 1 ? '' : 's'}. The preview uses
              this course.
              <button className="ws-link" onClick={() => navigate('storyboard')}>
                View storyboard
                <ArrowUpRight />
              </button>
            </div>
          )}
          <div className="ld-editor">
            {level.kind === 'puzzle' ? (
              <LightBoard key={view} board={level} seed={game.seed} change={edit} />
            ) : (
              <CourseGraph course={level} seed={game.seed} change={edit} />
            )}
          </div>
          <div className="ld-footer">
            <div>
              <b>In the saved game</b>
              <p>{route.length ? 'Storyboard route · ' + route.length + ' goals' : designSummary(game)}</p>
            </div>
            <div className="ld-row">
              {now && (
                <button
                  className="ws-btn"
                  onClick={() => {
                    edit(null)
                    resetView((v) => v + 1)
                  }}
                >
                  Use generated level
                </button>
              )}
              {dirty && (
                <button className="ws-link" onClick={() => open('discard')}>
                  Discard draft
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
      {popup === 'discard' && (
        <Modal title="Discard level edits?" close={() => open(undefined)}>
          <p>Return to the saved level. This also clears the undo list for this draft.</p>
          <div className="ml-actions ld-actions">
            <button className="ml-btn" onClick={() => open(undefined)}>
              Keep editing
            </button>
            <button className="ml-btn primary" onClick={reset}>
              Discard edits
            </button>
          </div>
        </Modal>
      )}
      {popup === 'review' && (
        <Modal title={dirty ? 'Review level' : 'Test level'} wide close={() => open(undefined)}>
          <div className="ld-review">
            <div className="ws-root ld-test">
              <Preview game={levelPreview(project, now)} prompt="" busy={false} onReady={loaded} />
            </div>
            <div className="ld-summary">
              <b>
                {now ? 'Custom' : 'Generated'} · {levelDescription(level)}
              </b>
              {dirty && <p>{levelChanges(chosenLevel(game), level)}. Applying creates a version first.</p>}
              {dirty && dormant && (
                <p>This replaces the inactive {sizeLabel(dormant)} design. The earlier version keeps it.</p>
              )}
              {dirty && stale && (
                <label>
                  <input type="checkbox" checked={accept} onChange={(e) => confirm(e.target.checked)} />I reviewed
                  this draft against the changed game.
                </label>
              )}
              {dirty && !!route.length && (
                <label>
                  <input type="checkbox" checked={release} onChange={(e) => unpin(e.target.checked)} />
                  Turn off {route.length} storyboard waypoint{route.length === 1 ? '' : 's'} for this course. Keep
                  all captures and notes.
                </label>
              )}
              {problem && <p role="alert">{problem}</p>}
            </div>
          </div>
          <div className="ml-actions ld-actions">
            <button className="ml-btn" onClick={() => open(undefined)}>
              Back to design
            </button>
            {dirty && (
              <button
                className="ml-btn primary"
                onClick={save}
                disabled={!ready || (!!route.length && !release) || (!!stale && !accept)}
              >
                <Check />
                Apply to game
              </button>
            )}
          </div>
        </Modal>
      )}
    </>
  )
}
