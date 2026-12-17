import { codexSummary } from './codexModels'
import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { ScanText, CircleCheck, TriangleAlert } from 'lucide-react'
import { Icon, Modal } from '../ui'
import type { Project } from '../types'
import { generationRequest, type PreviewInput } from '../custom/previews'
import { prepareGeneration, type AIStatus } from './index'
import { generationInputs, type CartridgeRequest } from './cartridge'
import type { StudioRequest } from './types'
import {
  categories,
  categoryKeys,
  readExclusions,
  rememberExclusions,
  sharingChange,
  type Category,
} from './sharing'
import { ideaLabels } from './passes'
import './requestPreview.css'

type Fields = Partial<Omit<StudioRequest, 'image'>> &
  Partial<Omit<CartridgeRequest, 'image'>> & { message: string }
type Snapshot = {
  taskEffort?: 'low' | 'medium'
  fields: Fields
  image?: string
  ideas?: string[]
  passes?: number
}
interface Props {
  project: Project
  status: AIStatus
  label: string
  compact?: boolean
  prepare: (exclude: Category[], signal: AbortSignal) => Promise<Snapshot>
}
export async function previewGeneration(
  project: Project,
  payload: PreviewInput,
  exclude: Category[],
  signal: AbortSignal,
): Promise<Snapshot> {
  const request = generationRequest(project, payload, exclude)
  const { image, fields } = generationInputs(
    await prepareGeneration({ ...request, message: request.message || '…' }, signal),
  )
  return {
    taskEffort: fields.previous ? 'medium' : 'low',
    image,
    fields: request.message ? fields : { ...fields, message: '' },
    ideas: payload.ideas,
    passes: payload.passes,
  }
}
function readSummary(context?: string) {
  if (!context) return
  try {
    return JSON.parse(context)
  } catch {
    return
  }
}
function Review({ project, status, prepare, close }: Props & { close: () => void }) {
  const [excluded, choose] = useState(() => readExclusions(project.id))
  const [snapshot, show] = useState<Snapshot>()
  const [issue, warn] = useState('')
  const [storageWarning, temporary] = useState(false)
  const [panel, view] = useState<'Overview' | 'Summary' | 'Request JSON'>('Overview')
  const [idea, select] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    show(undefined)
    warn('')
    void prepare(excluded, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) show(data)
      })
      .catch((e) => {
        if (!controller.signal.aborted) warn(e instanceof Error ? e.message : 'Could not preview the request.')
      })
    return () => controller.abort()
  }, [project, excluded])
  const fields = snapshot?.fields
  const summary = readSummary(fields?.context)
  const omitted: Record<string, number> = summary?.omitted || {}
  const subset = excluded.length
  const locked = project.sections.some((s) => s.locked)
  const approaches = snapshot?.ideas
  const approach = approaches?.[idea]
  const request = approach ? { ...fields, approach } : fields
  const gameTitle = summary?.currentGame?.title
  const identity = [
    ...new Set([summary?.project || project.name, gameTitle || 'Game concept', fields?.mode].filter(Boolean)),
  ].join(' · ')
  const source = fields?.previous
  const game = fields?.gameSource
  const media = [...(fields?.sprites || []), ...(fields?.models || []), ...(fields?.sounds || [])]
  const name = status.provider === 'api' ? 'OpenAI API' : 'Codex'
  const full = [fields?.system, ...(fields?.inputs || [])].filter((s) => !!s)
  return (
    <Modal wide title="Review Codex request" close={close}>
      <section className="rq-preview">
        <div className="rq-scope">
          <div>
            <CircleCheck size={18} />
            <strong>Local preview</strong> · Nothing sent
          </div>
          <span>
            {name}
            {status.catalog
              ? ' · ' +
                codexSummary(status.catalog, status.choice, snapshot?.taskEffort, (snapshot?.passes || 0) > 1)
              : status.model
                ? ' · ' + status.model
                : ''}
          </span>
        </div>
        <div className="rq-grid">
          <div className="rq-options">
            <div className="rq-caption">
              <strong>Project summary</strong>
              <small>
                {categoryKeys.length - subset} of {categoryKeys.length}
              </small>
            </div>
            <div className="rq-switch">
              <button type="button" disabled={subset === categoryKeys.length} onClick={() => choose(categoryKeys)}>
                Clear optional
              </button>
              <button type="button" disabled={!subset} onClick={() => choose([])}>
                Restore all
              </button>
            </div>
            <div className="rq-fields">
              {categoryKeys.map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={!excluded.includes(k)}
                    onChange={(e) => {
                      choose(e.currentTarget.checked ? excluded.filter((v) => v !== k) : [...excluded, k])
                      temporary(false)
                    }}
                  />
                  {categories[k]}
                </label>
              ))}
            </div>
            {locked && excluded.includes('design') && (
              <div className="rq-alert">
                <TriangleAlert size={15} />
                Locked decisions are excluded from the summary.
              </div>
            )}
          </div>
          <div className="rq-content">
            <div className="rq-tabs" aria-label="Request details">
              {(['Overview', 'Summary', 'Request JSON'] as const).map((k) => (
                <button type="button" key={k} aria-pressed={panel === k} onClick={() => view(k)}>
                  {k}
                </button>
              ))}
            </div>
            {issue ? (
              <p role="alert" className="danger">
                {issue}
              </p>
            ) : !fields ? (
              <p role="status">Preparing on this device…</p>
            ) : (
              <>
                {approaches && (
                  <div className="rq-choices">
                    {approaches.map((_, index) => (
                      <button
                        key={index}
                        type="button"
                        aria-pressed={idea === index}
                        onClick={() => select(index)}
                      >
                        {ideaLabels[index]}
                      </button>
                    ))}
                  </div>
                )}
                <div key={panel} className="rq-scroll" tabIndex={0}>
                  {panel === 'Overview' ? (
                    <>
                      <article>
                        <b>{fields.kind === 'tool' ? 'Tool brief' : fields.kind ? 'Game brief' : 'Message'}</b>
                        <div className="rq-message">
                          {fields.message || 'No text yet. Write a message before sending.'}
                        </div>
                      </article>
                      {approaches && (
                        <article>
                          <b>{ideaLabels[idea]} · Independent request</b>
                          <div>{approach || 'Add a direction for this idea.'}</div>
                        </article>
                      )}
                      {fields.focus && (
                        <article>
                          <b>Current focus</b>
                          <div>{fields.focus}</div>
                        </article>
                      )}
                      {snapshot?.image && (
                        <article>
                          <b>Attached reference</b>
                          <img alt="Reference to send" src={snapshot.image} />
                        </article>
                      )}
                      <article>
                        <b>Included with this request</b>
                        <ul>
                          <li>{identity}</li>
                          {!!fields.history?.length && (
                            <li>
                              {fields.history.length} recent chat{' '}
                              {fields.history.length === 1 ? 'message' : 'messages'}
                            </li>
                          )}
                          {source && (
                            <li>
                              {source.title} · Source and settings
                              {source.systems?.length ? ' with all game data' : ''}
                            </li>
                          )}
                          {game && <li>{game.title} · Game source and controls</li>}
                          {full.map((s) => (
                            <li key={s.key}>
                              {s.title} ·{' '}
                              {s === fields.system || fields.editableInputs?.includes(s.key)
                                ? 'Editable'
                                : 'Read only'}{' '}
                              · Full data
                            </li>
                          ))}
                          {fields.plans?.map((plan) => (
                            <li key={'plan/' + plan.key}>{plan.title} · Editor plan with full data</li>
                          ))}
                          {fields.mission && <li>{fields.mission.title} · Mission data</li>}
                          {!!media.length && <li>Media details only · {media.map((m) => m.title).join(', ')}</li>}
                        </ul>
                      </article>
                      {Object.keys(omitted).length > 0 && (
                        <article>
                          <b>Left out to fit</b>
                          <div>
                            {Object.entries(omitted)
                              .map(([key, n]) => n + ' ' + key.replace(/[A-Z]/g, (m) => ' ' + m.toLowerCase()))
                              .join(' · ')}
                          </div>
                        </article>
                      )}
                    </>
                  ) : (
                    <pre aria-label={panel}>
                      {panel === 'Summary'
                        ? summary
                          ? JSON.stringify(summary, null, 2)
                          : fields.context
                        : JSON.stringify(request, null, 2)}
                    </pre>
                  )}
                </div>
                <small>
                  {JSON.stringify(request).length.toLocaleString()} characters ·{' '}
                  {snapshot?.image ? '1 separate image' : 'No image'} · Studio instructions excluded
                </small>
                {snapshot?.passes && snapshot.passes > 1 && !approaches ? (
                  <small>First of {snapshot.passes} passes. Each later pass includes the previous draft.</small>
                ) : null}
              </>
            )}
          </div>
        </div>
        <p className="rq-hint">
          These choices apply to {project.name} in this tab. They filter the summary and chat history. Game
          details, the message, selected references and required task inputs stay attached. Other text may mention
          excluded items.
        </p>
        {storageWarning && <p role="alert">Saved until you reload. This browser blocked tab storage.</p>}
        <div className="ml-actions">
          <button className="ml-btn" type="button" onClick={close}>
            {storageWarning ? 'Close' : 'Cancel'}
          </button>
          <button
            className="ml-btn primary"
            type="button"
            onClick={() => {
              if (rememberExclusions(project.id, excluded)) close()
              else temporary(true)
            }}
          >
            Use these settings
          </button>
        </div>
      </section>
    </Modal>
  )
}

export function RequestPreview(props: Props) {
  const [opened, open] = useState(false)
  const [filtered, display] = useState(() => readExclusions(props.project.id).length > 0)
  useEffect(() => {
    const update = () => display(readExclusions(props.project.id).length > 0)
    update()
    window.addEventListener(sharingChange, update)
    return () => window.removeEventListener(sharingChange, update)
  }, [props.project.id])
  const title = props.label + (filtered ? ' · Filtered summary' : '')
  return (
    <>
      {props.compact ? (
        <Icon
          className={'rq-trigger' + (filtered ? ' filtered' : '')}
          title={title}
          aria-label={props.label}
          onClick={() => open(true)}
        >
          <ScanText />
        </Icon>
      ) : (
        <button
          type="button"
          className={'ml-link row rq-trigger' + (filtered ? ' filtered' : '')}
          title={title}
          aria-label={props.label}
          onClick={() => open(true)}
        >
          <ScanText size={16} />
          {filtered ? 'Filtered context' : 'Review context'}
        </button>
      )}
      {opened &&
        createPortal(
          <Review {...props} key={props.project.id} close={() => open(false)} />,
          document.querySelector('.studio') || document.body,
        )}
    </>
  )
}
