import { useEffect, useRef, useState } from 'react'
import { LoaderCircle, Sparkles } from 'lucide-react'
import { draftEditor, type AIStatus } from '../ai'
import { RequestPreview } from '../ai/RequestPreview'
import type { Category } from '../ai/sharing'
import { sourceContext } from '../custom/context'
import { useBrief } from '../custom/useBrief'
import type { GameSystem } from '../engine/cartridge/systems'
import type { Project } from '../types'
import { Modal } from '../ui'
import { editorBriefLimit, editorBriefTarget, type EditorRequest } from './editorDraft'
import { planKinds, type Kind } from './plannerModel'
import { samePlan } from './plans'

interface Props {
  project: Project
  status: AIStatus
  initial?: GameSystem
  connect: () => void
  close: () => void
  review: (plan: GameSystem) => void
}

export function DescribeEditor({ project, status, initial, connect, close, review }: Props) {
  const brief = useBrief(
    project.id,
    initial ? editorBriefTarget + '/' + initial.key : editorBriefTarget,
    undefined,
    '',
  )
  const focusKey = 'ml-editor-type-v1/' + project.id
  const [kind, pick] = useState<Kind | ''>(() => {
    if (initial) return initial.kind
    if (brief.text)
      try {
        const previous = sessionStorage.getItem(focusKey)
        return planKinds.find((p) => p.kind === previous)?.kind || ''
      } catch {}
    return ''
  })
  function choose(next: Kind | '') {
    pick(next)
    try {
      if (next) sessionStorage.setItem(focusKey, next)
      else sessionStorage.removeItem(focusKey)
    } catch {}
  }
  const [problem, warn] = useState('')
  const [busy, wait] = useState(false)
  const current = useRef<AbortController | undefined>(undefined)
  const provider = status.provider === 'api' ? 'OpenAI API' : 'Codex'
  const message = brief.text.trim()
  function request(exclude?: Category[]): EditorRequest {
    return {
      message,
      context: sourceContext(project, message, exclude),
      focus: kind || undefined,
      plans: initial ? [initial] : undefined,
    }
  }
  function stop() {
    current.current?.abort()
    current.current = undefined
    wait(false)
  }
  useEffect(() => () => current.current?.abort(), [])
  async function send() {
    if (!message || current.current || !status.available) return
    const op = new AbortController()
    current.current = op
    wait(true)
    warn('')
    try {
      const result = await draftEditor(request(), op.signal)
      if (op.signal.aborted) return
      if (initial && samePlan(initial, result))
        throw Error('The values are unchanged. Name a specific field or example to adjust.')
      brief.submitted()
      if (!initial) choose('')
      review(result)
    } catch (e) {
      if (!op.signal.aborted) warn((e as Error).message)
    } finally {
      if (current.current === op) {
        current.current = undefined
        wait(false)
      }
    }
  }
  return (
    <Modal
      title={initial ? 'Revise editor draft' : 'Describe an editor'}
      close={() => {
        stop()
        close()
      }}
    >
      <div className="ml-stack ep-describe">
        <p>
          {initial ? (
            <>
              Adjust the fields or starting values for <b>{initial.title}</b>. You can undo a revision in this
              draft. Its name and description stay the same.
            </>
          ) : (
            <>
              Describe what you want to control in <b>{project.name}</b>. Try the result before saving it as a
              plan. Your game stays unchanged.
            </>
          )}
        </p>
        {!initial && (
          <label>
            Editor type
            <select disabled={busy} value={kind} onChange={(e) => choose(e.target.value as Kind | '')}>
              <option value="">Let Codex choose</option>
              {planKinds.map((k) => (
                <option value={k.kind} key={k.kind}>
                  {k.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          {initial ? 'What should change?' : 'What should you be able to change?'}
          <textarea
            autoFocus
            rows={4}
            maxLength={editorBriefLimit}
            disabled={busy}
            value={brief.text}
            onChange={(e) => brief.edit(e.target.value)}
            placeholder={
              initial
                ? 'Add a rarity to each item, keeping names and prices.'
                : 'A tide calendar with morning and evening heights for each day. Mark the days the ferry can run.'
            }
          />
        </label>
        {!initial && !message && !busy && (
          <button
            className="ml-link"
            onClick={() =>
              brief.edit(
                'Design an editor for the most important mechanic in this project. Give me specific starting values I can try.',
              )
            }
          >
            Suggest from my project
          </button>
        )}
        {brief.warning && (
          <small role="alert">Keep a copy of your instructions. This tab couldn’t save the text.</small>
        )}
        <div className="ep-share">
          <small>
            {status.available
              ? 'One request to ' +
                provider +
                ' includes your instructions, a project summary' +
                (initial ? ' and the full draft.' : '.') +
                ' No game source or media files are attached.'
              : 'Connect Codex to request a draft or choose a starting point to design locally.'}
          </small>
          {!busy && status.available && (
            <RequestPreview
              label="Review editor request"
              status={status}
              project={project}
              prepare={async (exclude) => ({ taskEffort: 'low', fields: request(exclude) })}
            />
          )}
        </div>
        {problem && (
          <small className="danger" role="alert">
            {problem}
          </small>
        )}
        {busy ? (
          <div className="ep-pending">
            <span role="status">
              <LoaderCircle size={16} /> {initial ? 'Revising' : 'Drafting'} your editor…
            </span>
            <button className="ml-btn" onClick={stop}>
              Stop
            </button>
          </div>
        ) : (
          <div className="ml-actions">
            <button className="ml-btn" onClick={close}>
              {initial ? 'Cancel' : 'Back'}
            </button>
            {status.available ? (
              <button
                className="ml-btn primary"
                onClick={send}
                disabled={!message || brief.text.length > editorBriefLimit}
              >
                <Sparkles />
                {initial ? 'Revise draft' : 'Draft editor'}
              </button>
            ) : (
              <button className="ml-btn primary" onClick={connect} disabled={status.checking}>
                Connect Codex
              </button>
            )}
          </div>
        )}
      </div>
    </Modal>
  )
}
