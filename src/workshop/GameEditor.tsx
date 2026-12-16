import { useEffect, useState } from 'react'
import { worldKey } from '../book/worldSources'
import { Waypoints, ArrowLeft, Undo2, Redo2, RotateCcw, Sparkles } from 'lucide-react'
import type { PanelProps } from '../types'
import { Icon } from '../ui'
import { download } from '../model'
import { storedDraft, storageKeyFor, type DraftReview } from './drafts'
import { readSystems, reviseSystem, systemSummary, type GameSystem } from '../engine/cartridge/systems'
import { systemDiff, systemNames, withSystem, type Build } from './systems'
import { Spreadsheet } from './Spreadsheet'
import { Records, Fields } from './RecordEditor'
import { Balance } from './Balance'
import { MapPlanner } from './MapPlanner'
import { ActionEditor } from './ActionEditor'
import { interactionData } from './interactions'
import { StoryEditor } from '../canvas/StoryEditor'
import { storyTables } from '../canvas/storyData'
import { MissionSteps } from './MissionSteps'
import { readMission, missionKey } from '../director/mission'
import { BehaviorEditor } from './BehaviorEditor'
import { StageEditor } from './StageEditor'
import { SceneEditor } from './SceneEditor'
import { TileEditor } from './TileEditor'
import { RelatedTools } from './ToolCatalog'
import { SystemReview } from './SystemReview'
import './systems.css'

type History = { now: GameSystem; past: GameSystem[]; future: GameSystem[]; group?: number }
const start = (now: GameSystem): History => ({ now, past: [], future: [] })
function Recover({
  system,
  review,
  choose,
}: {
  system: GameSystem
  review: DraftReview
  choose: (next: GameSystem) => void
}) {
  const { base, draft, combined, savedFirst, conflicts } = review
  const conflict = conflicts.length > 0
  return (
    <section className="gs-sheet gs-recover">
      <h3>The saved game changed while you had a draft</h3>
      <p>
        {combined
          ? conflict
            ? 'Some values changed in both places. Choose which values to keep. Your other edits will be combined.'
            : 'Your edits can be combined with the latest saved values. You can test the result before applying it.'
          : review.canReplace
            ? 'The order or identity of the entries changed. Review both sets before choosing a draft.'
            : 'This editor now uses different fields or board dimensions. Download your earlier edits before starting over.'}
      </p>
      {conflict && (
        <ul aria-label="Conflicting values">
          {conflicts.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
      {[
        [draft, 'Your earlier edits'],
        [system, 'Changes in the saved game'],
      ].map(([data, label], i) => (
        <details key={i} open={!combined || undefined}>
          <summary>{String(label)}</summary>
          <ul>
            {systemDiff(base, data as GameSystem).map((line, j) => (
              <li key={j}>{line}</li>
            ))}
          </ul>
        </details>
      ))}
      <div className="gs-actions">
        {combined ? (
          <button className="ml-btn primary" onClick={() => choose(combined)}>
            {conflict ? 'Keep my values' : 'Combine edits'}
          </button>
        ) : (
          review.canReplace && (
            <button className="ml-btn primary" onClick={() => choose(draft)}>
              Use earlier draft
            </button>
          )
        )}
        {savedFirst && (
          <button className="ml-btn" onClick={() => choose(savedFirst)}>
            Keep saved values
          </button>
        )}
        <button
          className="ml-btn"
          onClick={() => download(JSON.stringify({ base, draft }, null, 2), base.key + '.draft.json')}
        >
          Download draft
        </button>
        <button
          className="ml-link"
          onClick={() => {
            if (window.confirm('Discard these unapplied edits and use the saved game?')) choose(system)
          }}
        >
          Discard draft
        </button>
      </div>
      <small>Nothing will change in your saved game until you review and apply.</small>
    </section>
  )
}

type Props = PanelProps & {
  initialObject?: string
  game: Build
  system: GameSystem
  back: () => void
  create: () => void
  visualTool: (id: string) => void
}
export function GameEditor(props: Props) {
  const { project, system, game } = props
  const id = storageKeyFor(project.id, game.id, system.key)
  return <Session key={id + JSON.stringify(system)} {...props} storageKey={id} />
}

function Session({
  game,
  system,
  storageKey,
  project,
  update,
  navigate,
  back,
  create,
  visualTool,
  initialObject,
  jump,
}: Props & { storageKey: string }) {
  const [recovery, resolve] = useState(() => storedDraft(storageKey, system))
  const [{ now, past, future }, set] = useState<History>(() => start(recovery.value || system))
  const [error, fail] = useState('')
  const [temporary, warn] = useState(false)
  const dirty = JSON.stringify(now.value) !== JSON.stringify(system.value)
  useEffect(() => {
    if (recovery.review) return
    try {
      if (dirty) sessionStorage.setItem(storageKey, JSON.stringify({ base: system, value: now.value }))
      else sessionStorage.removeItem(storageKey)
      warn(false)
    } catch {
      warn(true)
    }
  }, [storageKey, now, system, dirty, recovery.review])
  function change(value: unknown, group?: number) {
    try {
      const next = reviseSystem(system, value)
      if (!readSystems(game.systems?.map((s) => (s === system ? next : s))))
        throw Error('The game data limit has been reached. Shorten a label or remove a row.')
      fail('')
      set((h) =>
        JSON.stringify(h.now.value) === JSON.stringify(next.value)
          ? h
          : {
              now: next,
              group,
              past: group !== undefined && group === h.group ? h.past : [...h.past.slice(-59), h.now],
              future: [],
            },
      )
    } catch (e) {
      fail((e as Error).message)
    }
  }
  function undo() {
    if (!past.length) return
    fail('')
    set({ now: past[past.length - 1], past: past.slice(0, -1), future: [now, ...future] })
  }
  function redo() {
    if (!future.length) return
    fail('')
    set({ now: future[0], future: future.slice(1), past: [...past, now] })
  }
  if (recovery.review)
    return (
      <div className="gs-root">
        <div className="gs-page">
          <div className="gs-bar">
            <button className="ml-link row" onClick={back}>
              <ArrowLeft size={16} /> Back to workshop
            </button>
            <span>{game.title}</span>
          </div>
          <div className="gs-heading">
            <h2>{system.title}</h2>
          </div>
          <Recover
            system={system}
            review={recovery.review}
            choose={(value) => {
              try {
                const next = reviseSystem(system, value.value)
                if (value !== system) withSystem(game, system, next)
                fail('')
                resolve({})
                set(start(next))
              } catch (e) {
                fail((e as Error).message)
              }
            }}
          />
          {error && <p role="alert">{error}</p>}
        </div>
      </div>
    )
  const interaction = interactionData(game)
  const actions = interaction?.rules.key === now.key ? interaction : undefined
  const isStory =
    now.kind === 'table' && (now.key === 'storyScenes' || now.key === 'storyChoices') && !!storyTables(game)
  const props = {
    editor: { gameId: game.id, system },
    proposed: now,
    project,
    update,
    onApply: () => {
      try {
        sessionStorage.removeItem(storageKey)
      } catch {}
    },
  }
  return (
    <div
      className="gs-root"
      onKeyDown={(e) => {
        if (
          !(e.ctrlKey || e.metaKey) ||
          !['z', 'y'].includes(e.key.toLowerCase()) ||
          (e.target as HTMLElement).closest('input,select,textarea,dialog')
        )
          return
        e.preventDefault()
        e.stopPropagation()
        if (e.shiftKey || e.key.toLowerCase() === 'y') redo()
        else undo()
      }}
    >
      <div className="gs-page">
        <div className="gs-bar">
          <button className="ml-link row" onClick={back}>
            <ArrowLeft size={16} /> Back to workshop
          </button>
          <span>{game.title}</span>
        </div>
        <div className="gs-heading">
          <div>
            <small>
              {systemNames[now.kind]} · {systemSummary(now)}
            </small>
            <h2>{now.title}</h2>
          </div>
          <div className="gs-actions">
            {!isStory && !actions && now.key !== missionKey && (now.kind === 'table' || now.kind === 'path') && (
              <Spreadsheet system={now} systems={game.systems || []} change={change} />
            )}
            {!isStory && !actions && (now.kind === 'table' || now.kind === 'path') && (
              <Balance system={now} change={change} />
            )}
            {now.kind === 'grid' && (
              <MapPlanner
                game={game}
                system={system}
                project={project}
                update={update}
                rows={now.value}
                tiles={now.tiles}
                change={change}
              />
            )}
            <Icon
              title="Trace saved connections"
              disabled={dirty && temporary}
              onClick={() => navigate('doc', undefined, 'world/trace/' + worldKey('system', game.id, system.key))}
            >
              <Waypoints />
            </Icon>
            <Icon title="Undo tool edit" disabled={!past.length} onClick={undo}>
              <Undo2 />
            </Icon>
            <Icon title="Redo tool edit" disabled={!future.length} onClick={redo}>
              <Redo2 />
            </Icon>
            <Icon title="Reset to saved data" disabled={!dirty} onClick={() => change(system.value)}>
              <RotateCcw />
            </Icon>
          </div>
        </div>
        {now.description && <p>{now.description}</p>}
        <RelatedTools project={project} open={visualTool} system={system} dirty={dirty} temporary={temporary} />
        <div className="gs-sheet">
          {now.kind === 'fields' ? (
            <Fields jump={jump} fields={now.fields} row={now.value} change={change} />
          ) : now.kind === 'behavior' ? (
            <BehaviorEditor system={now} change={change} initialObject={initialObject} jump={jump} />
          ) : now.kind === 'stage' ? (
            <StageEditor
              key={initialObject}
              initialObject={initialObject}
              stage={now}
              game={game}
              change={change}
            />
          ) : now.kind === 'scene' ? (
            <SceneEditor
              key={initialObject}
              initialObject={initialObject}
              scene={now}
              game={game}
              change={change}
            />
          ) : now.kind === 'grid' ? (
            <TileEditor jump={jump} tiles={now.tiles} rows={now.value} change={change} />
          ) : actions && now.kind === 'table' ? (
            <ActionEditor
              layout={actions.layout}
              rules={now}
              change={change}
              jump={jump}
              open={(o) => navigate('tools', 'system/' + actions.layout.key, o)}
            />
          ) : isStory ? (
            <StoryEditor
              game={game}
              system={now}
              jump={jump}
              project={project}
              update={update}
              change={change}
              dirty={dirty}
            />
          ) : now.key === missionKey && readMission(system) ? (
            <MissionSteps
              fields={now.fields}
              rows={now.value}
              jump={jump}
              change={change}
              dirty={dirty}
              open={(id) => navigate('storyboard', undefined, 'mission/' + id)}
            />
          ) : (
            <Records
              jump={jump}
              saved={system.kind === 'table' || system.kind === 'path' ? system.value : undefined}
              fields={now.fields}
              rows={now.value}
              path={now.kind === 'path'}
              change={change}
            />
          )}
        </div>
        {error && <p role="alert">{error}</p>}
        <div className="gs-commit">
          <div>
            <b role="status">{dirty ? 'Unapplied changes' : 'Using saved data'}</b>
            <small>
              {dirty
                ? temporary
                  ? 'Apply before leaving this page.'
                  : 'This draft stays in this tab until you apply or reset it.'
                : 'Try a change before updating the game.'}
            </small>
          </div>
          <div className="gs-actions">
            <SystemReview {...props} />
          </div>
        </div>
        <div className="gs-bar gs-ext">
          <span>
            {dirty
              ? 'Apply or reset your changes before building a visual tool.'
              : 'Create a custom visual editor that uses this game data.'}
          </span>
          <button className="ml-btn" disabled={dirty} onClick={create}>
            <Sparkles /> Design visual tool
          </button>
        </div>
      </div>
    </div>
  )
}
