import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  ArrowUpRight,
  Box,
  Check,
  Drama,
  Grid3X3,
  Layers,
  ListTree,
  MapPinned,
  Pencil,
  Plus,
  Redo2,
  Table2,
  Sheet,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react'
import type { PanelProps } from '../types'
import { Icon, Modal } from '../ui'
import { portableStudio, type AIStatus } from '../ai'
import { DescribeEditor } from './DescribeEditor'
import { currentGame } from '../model'
import type { Layout } from '../engine/cartridge/motion'
import { PlayableLayout } from './PlayableLayout'
import { usePreviews } from '../custom/previews'
import { reviseSystem, systemSummary, systemLimit, type GameSystem } from '../engine/cartridge/systems'
import { planBrief, planProblem, readPlans, samePlan } from './plans'
import { restorePlan, designKey, type Draft, planKinds, newKey, starter, planned, type Kind } from './plannerModel'
import { SpreadsheetDialog } from './Spreadsheet'
import { ConfigurePlan } from './ConfigurePlan'
import { systemNames } from './systems'
import { Fields, Records } from './RecordEditor'
import { BehaviorEditor } from './BehaviorEditor'
import { StageEditor } from './StageEditor'
import { SceneEditor } from './SceneEditor'
import { TileEditor } from './TileEditor'
import './systems.css'
import './planner.css'

type History = { now: GameSystem; past: GameSystem[]; future: GameSystem[]; group?: number }
type Support = { project: PanelProps['project']; status: AIStatus; connect: () => void }
type Props = Pick<PanelProps, 'update' | 'jump' | 'navigate'> &
  Support & {
    prepare: (brief: string, key: string) => void
  }
const icons = {
  table: Table2,
  fields: ListTree,
  grid: Grid3X3,
  path: MapPinned,
  behavior: Drama,
  stage: Layers,
  scene: Box,
}
const openDraft = (plan: GameSystem, base?: GameSystem): Draft => ({
  base,
  plan,
  title: plan.title,
  description: plan.description || '',
})
function PlanValues({ plan, change }: { plan: GameSystem; change: (value: unknown, group?: number) => void }) {
  switch (plan.kind) {
    case 'grid':
      return (
        <TileEditor
          key={plan.tiles.map((t) => t.key).join('') + plan.value.length + '/' + plan.value[0].length}
          tiles={plan.tiles}
          rows={plan.value}
          change={change}
        />
      )
    case 'behavior':
      return <BehaviorEditor system={plan} change={change} />
    case 'stage':
      return <StageEditor game={{}} stage={plan} change={change} />
    case 'scene':
      return <SceneEditor scene={plan} change={change} />
    case 'fields':
      return <Fields fields={plan.fields} row={plan.value} change={change} />
    default:
      return <Records fields={plan.fields} rows={plan.value} path={plan.kind === 'path'} change={change} />
  }
}

function Designer({
  draft,
  plans,
  used,
  save,
  close,
  remember,
  playNext,
  assist,
}: {
  assist?: Support
  playNext: boolean
  draft: Draft
  plans: GameSystem[]
  used: string[]
  save: (plan: GameSystem, base?: GameSystem) => void
  close: (value?: Draft) => void
  remember: (draft?: Draft) => boolean
}) {
  const { base } = draft
  const [{ now, past, future }, set] = useState<History>({ now: draft.plan, past: [], future: [] })
  const [title, rename] = useState(draft.title),
    [description, describe] = useState(draft.description)
  const [warning, warn] = useState(''),
    [volatile, temporary] = useState(false)
  const [remove, discard] = useState(false)
  const [revising, showRevision] = useState(false)
  const [version, resetViews] = useState(0)
  const changed = !base || !samePlan(now, base) || title !== base.title || description !== (base.description || '')
  const conflicted = !!base && !plans.some((p) => samePlan(p, base))
  const existing = conflicted ? undefined : base
  const current = () => (changed ? { base, plan: now, title, description } : undefined)
  useEffect(() => {
    temporary(!remember(current()))
  }, [now, title, description])
  function change(plan: GameSystem, group?: number) {
    warn('')
    if (samePlan(plan, now)) return
    set((h) => ({
      now: plan,
      future: [],
      group,
      past: group !== undefined && h.group === group ? h.past : [...h.past.slice(-49), h.now],
    }))
  }
  function edit(value: unknown, group?: number) {
    try {
      change(reviseSystem(now, value), group)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  function finish() {
    try {
      const label = title.trim()
      if (!label) throw Error('Give the editor a name.')
      if (plans.some((s) => s.key !== existing?.key && s.title.toLowerCase() === label.toLowerCase()))
        throw Error('Use a different name for this editor.')
      const key =
        existing && !used.includes(existing.key)
          ? existing.key
          : newKey(label, [...used, ...plans.map((s) => s.key)], now.kind)
      const item = planned({ ...now, key, title: label, description: description.trim() })
      const together = [...plans.filter((s) => s.key !== existing?.key), item]
      if (!readPlans(together)) throw Error('Keep up to six plans and 32,000 characters of data in the workshop.')
      save(item, existing)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <Modal title={'Plan an editor · ' + systemNames[now.kind]} wide close={() => close(current())}>
      <div className="ep-design gs-root">
        <div className="ep-description ep-inputs">
          <label>
            Editor name
            <input maxLength={80} value={title} onChange={(e) => rename(e.target.value)} />
          </label>
          <label>
            How should this affect the game?
            <textarea
              rows={2}
              placeholder="Explain when the game uses these values."
              value={description}
              maxLength={240}
              onChange={(e) => describe(e.target.value)}
            />
          </label>
        </div>
        <ConfigurePlan key={version} plan={now} update={change} />
        <div className="ep-bar">
          <div>
            <b>Starting values</b>
            <small>
              {systemSummary(now)}
              {(now.kind === 'stage' || now.kind === 'scene') &&
                ' · Assign imported art and models after connecting.'}
            </small>
          </div>
          <div className="ep-inline">
            {assist?.status.available && (
              <button
                type="button"
                className="ml-link ep-refine"
                disabled={!title.trim()}
                onClick={() => showRevision(true)}
              >
                <Sparkles size={16} />
                Refine with Codex
              </button>
            )}
            <div className="gs-icons">
              <Icon
                title="Undo plan edit"
                disabled={!past.length}
                onClick={() => {
                  warn('')
                  resetViews((v) => v + 1)
                  set({ now: past[past.length - 1], past: past.slice(0, -1), future: [now, ...future] })
                }}
              >
                <Undo2 />
              </Icon>
              <Icon
                title="Redo plan edit"
                disabled={!future.length}
                onClick={() => {
                  warn('')
                  resetViews((v) => v + 1)
                  set({ now: future[0], past: [...past, now], future: future.slice(1) })
                }}
              >
                <Redo2 />
              </Icon>
            </div>
          </div>
        </div>
        <div className="gs-sheet">
          <PlanValues key={version} plan={now} change={edit} />
        </div>
      </div>
      {warning && <small role="alert">{warning}</small>}
      {volatile && <small role="alert">Browser storage is unavailable. Save this plan before closing.</small>}
      {conflicted && (
        <small role="alert">The earlier plan changed. Use another name to save these edits separately.</small>
      )}
      <div className="ep-footer">
        <small>Saving a plan is local. Your game stays unchanged.</small>
        <div className="ml-actions">
          {changed ? (
            <button className="ml-link" onClick={() => discard(true)}>
              Discard draft
            </button>
          ) : (
            <button className="ml-btn" onClick={() => close()}>
              Cancel
            </button>
          )}
          {changed && (
            <button className="ml-btn" onClick={() => close(current())}>
              Keep for later
            </button>
          )}
          <button className="ml-btn primary" disabled={!title.trim() || !changed} onClick={finish}>
            <Check size={16} />
            {conflicted ? 'Save as new plan' : playNext ? 'Save and add actions' : 'Save plan'}
          </button>
        </div>
      </div>
      {revising && assist && (
        <DescribeEditor
          {...assist}
          initial={{ ...now, title: title.trim() || now.title, description: description.trim() || undefined }}
          close={() => showRevision(false)}
          review={(plan) => {
            change({ ...plan, key: now.key, title: now.title, description: now.description })
            resetViews((v) => v + 1)
            showRevision(false)
          }}
        />
      )}
      {remove && (
        <Modal title="Discard this draft?" close={() => discard(false)}>
          <p>This removes unsaved plan edits from this tab. Saved plans and games stay in your project.</p>
          <div className="ml-actions">
            <button className="ml-btn" onClick={() => discard(false)}>
              Cancel
            </button>
            <button className="ml-btn primary" onClick={() => close()}>
              Discard edits
            </button>
          </div>
        </Modal>
      )}
    </Modal>
  )
}

function usePlanDesigner(
  { project, update, assist }: Pick<Props, 'project' | 'update'> & { assist?: Support },
  startLayout?: (value: Layout) => void,
) {
  const { editorPlans: plans = [] } = project
  const key = designKey(project.id)
  const [local, resume] = useState(() => restorePlan(key)),
    [draft, edit] = useState<Draft>()

  const game = currentGame(project)
  const used = (game?.systems || []).map((s) => s.key)

  function remember(value?: Draft) {
    try {
      if (value) sessionStorage.setItem(key, JSON.stringify(value))
      else sessionStorage.removeItem(key)
      return true
    } catch {
      return false
    }
  }
  function close(value?: Draft) {
    remember(value)
    resume(value)
    edit(undefined)
  }
  function save(plan: GameSystem, base?: GameSystem) {
    const editorPlans = base ? plans.map((p) => (p.key === base.key ? plan : p)) : [...plans, plan]
    update(
      { editorPlans },
      base ? 'Updated an editor plan' : 'Saved a new editor plan',
      'Before saving editor plan',
    )
    close()
    if (plan.kind === 'stage' || plan.kind === 'scene') startLayout?.(plan)
  }
  function create(kind: Kind) {
    edit(openDraft(starter(kind, [...used, ...plans.map((p) => p.key)])))
  }
  const full = plans.length >= systemLimit

  const designer = draft && (
    <Designer
      draft={draft}
      plans={plans}
      used={used}
      save={save}
      close={close}
      remember={remember}
      assist={assist}
      playNext={!!startLayout && (draft.plan.kind === 'stage' || draft.plan.kind === 'scene')}
    />
  )
  return { plans, used, game, local, edit, create, full, designer }
}

export function LocalStarts({
  project,
  update,
  play,
  more,
  templates,
}: Pick<Props, 'project' | 'update'> & {
  play: (layout: Layout) => void
  more: () => void
  templates: () => void
}) {
  const { local, edit, full, create, designer } = usePlanDesigner({ project, update }, play)
  return (
    <section className="ct-starts" aria-label="Create locally">
      <div>
        <b>Build locally</b>
        <button className="ml-link" onClick={more}>
          {local || full ? 'Open in Tool workshop' : 'All editor types'} <ArrowUpRight />
        </button>
      </div>
      <div className="ct-options">
        {local ? (
          <button onClick={() => edit(local)}>
            <Pencil />
            <span>
              <b>Resume editor plan</b>
              <small>{local.title || local.plan.title} · In this tab</small>
            </span>
          </button>
        ) : full ? (
          <button onClick={more}>
            <Layers />
            <span>
              <b>Manage editor plans</b>
              <small>All six plans are in use</small>
            </span>
          </button>
        ) : (
          <>
            <button aria-label="Design a 2D layout" onClick={() => create('stage')}>
              <Layers />
              <span>
                <b>2D layout</b>
                <small>Place objects and add actions</small>
              </span>
            </button>
            <button aria-label="Design a 3D layout" onClick={() => create('scene')}>
              <Box />
              <span>
                <b>3D layout</b>
                <small>Arrange shapes and set goals</small>
              </span>
            </button>
          </>
        )}
        <button aria-label="Choose a playable template" onClick={templates}>
          <Grid3X3 />
          <span>
            <b>Choose a playable template</b>
            <small>Try four ready-made games</small>
          </span>
        </button>
      </div>
      {designer && createPortal(designer, document.body)}
    </section>
  )
}

export function EditorPlans({ project, update, prepare, jump, navigate, status, connect }: Props) {
  const assist = { project, status, connect }
  const [describe, ask] = useState(false)
  const [play, tryLayout] = useState<Layout>()
  const { plans, used, game, local, edit, create, full, designer } = usePlanDesigner({ project, update, assist })
  const [importing, bring] = useState(false)
  const [choose, select] = useState(false),
    [remove, drop] = useState<GameSystem>()
  const pending = usePreviews().some((v) => v.projectId === project.id && !v.toolId)
  useEffect(() => {
    if (jump?.id === 'action/describeEditor' && !full && !local && !portableStudio) {
      ask(true)
      return
    }
    if (!jump?.id.startsWith('plan/')) return
    const plan = plans.find((p) => 'plan/' + p.key === jump.id)
    if (local) edit(local)
    else if (plan) edit(openDraft(plan, plan))
    else if (jump.id === 'plan/' && !full) select(true)
  }, [jump])
  return (
    <section className="ws-tools ep-library">
      <div className="ws-row">
        <div>
          <h3>Editor plans</h3>
          <small>Design the data and try the controls locally. Connect a plan from the game brief.</small>
        </div>
        {local ? (
          <button className="ws-btn" onClick={() => edit(local)}>
            Resume editor plan
          </button>
        ) : (
          <button className="ws-btn" disabled={full} onClick={() => select(true)}>
            <Plus />
            Plan an editor
          </button>
        )}
      </div>
      {local && <small>Unfinished in this tab · {local.title || local.plan.title}</small>}
      {plans.map((plan) => {
        const Symbol = icons[plan.kind],
          issue = planProblem(game, [plan])
        return (
          <article key={plan.key}>
            <Symbol />
            <div>
              <b>{plan.title}</b>
              <small>{issue || systemSummary(plan)}</small>
            </div>
            <button
              aria-label={'Edit plan ' + plan.title}
              className="ws-btn"
              disabled={!!local}
              onClick={() => edit(openDraft(plan, plan))}
            >
              <Pencil />
              Edit plan
            </button>
            {project.concept && (plan.kind === 'stage' || plan.kind === 'scene') && (
              <button
                className="ws-btn"
                aria-label={'Play layout · ' + plan.title}
                disabled={pending || !!local}
                onClick={() => tryLayout(plan)}
              >
                <ArrowUpRight /> Play layout
              </button>
            )}
            <button
              className="ws-btn"
              disabled={!!issue || pending}
              onClick={() => prepare(planBrief(plan, project.name, !!game, project.description), plan.key)}
            >
              <ArrowUpRight />
              Use in game brief
            </button>
            <button
              className="ws-btn"
              aria-label={'Remove plan ' + plan.title}
              disabled={!!local}
              onClick={() => drop(plan)}
            >
              <Trash2 />
            </button>
          </article>
        )
      })}
      {play && (
        <PlayableLayout
          project={project}
          layout={play}
          close={() => tryLayout(undefined)}
          published={() => navigate('play')}
        />
      )}
      {pending && !!plans.length && (
        <small>Finish reviewing the current game preview before opening a new brief.</small>
      )}
      {full && <small>Up to six plans fit in the workshop. Connect or remove a plan to make room.</small>}
      {createPortal(
        <>
          {choose && (
            <Modal title="Plan an editor" close={() => select(false)} wide>
              <p>Pick a starting point. Change the names, fields and values to fit your game.</p>
              <div className="ep-kinds">
                {!portableStudio && (
                  <button
                    className="ep-draft-choice"
                    type="button"
                    aria-label="Describe an editor"
                    onClick={() => {
                      select(false)
                      ask(true)
                    }}
                  >
                    <Sparkles />
                    <span>
                      <b>Describe an editor</b>
                      <small>Ask Codex to turn your idea into a draft you can edit.</small>
                    </span>
                    <ArrowUpRight />
                  </button>
                )}
                {planKinds.map(({ kind, title, detail }) => {
                  const Symbol = icons[kind]
                  return (
                    <button
                      key={kind}
                      aria-label={title}
                      onClick={() => {
                        select(false)
                        create(kind)
                      }}
                    >
                      <Symbol />
                      <span>
                        <b>{title}</b>
                        <small>{detail}</small>
                      </span>
                    </button>
                  )
                })}
                <button
                  aria-label="From spreadsheet"
                  onClick={() => {
                    select(false)
                    bring(true)
                  }}
                >
                  <Sheet />
                  <span>
                    <b>From spreadsheet</b>
                    <small>Turn pasted cells or a CSV into an item table.</small>
                  </span>
                </button>
              </div>
            </Modal>
          )}
          {describe && (
            <DescribeEditor
              {...assist}
              close={() => {
                ask(false)
                select(true)
              }}
              connect={() => {
                ask(false)
                connect()
              }}
              review={(plan) => {
                ask(false)
                edit(openDraft(plan))
              }}
            />
          )}
          {importing && (
            <SpreadsheetDialog
              close={() => bring(false)}
              used={[...used, ...plans.map((p) => p.key)]}
              create={(table) => edit(openDraft(table))}
            />
          )}
          {designer}
          {remove && (
            <Modal title="Remove editor plan?" close={() => drop(undefined)}>
              <p>
                Remove the plan for “{remove.title}” from this project? This leaves the game and its tools
                unchanged.
              </p>
              <div className="ml-actions">
                <button className="ml-btn" onClick={() => drop(undefined)}>
                  Cancel
                </button>
                <button
                  className="ml-btn primary"
                  disabled={!plans.includes(remove)}
                  onClick={() => {
                    update(
                      { editorPlans: plans.filter((p) => p !== remove) },
                      'Removed an editor plan',
                      'Before removing editor plan',
                    )
                    drop(undefined)
                  }}
                >
                  Remove plan
                </button>
              </div>
            </Modal>
          )}
        </>,
        document.body,
      )}
    </section>
  )
}
