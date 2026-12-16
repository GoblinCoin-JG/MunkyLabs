import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Check, ChevronDown, Sparkles } from 'lucide-react'
import { Modal } from '../ui'
import type { PanelProps } from '../types'
import { requestReview } from '../ai'
import { gameFields } from './model'
import { follow } from './watch'
import { worldIndex } from './world'
import {
  prepareReview,
  proposalIssue,
  applyProposals,
  localQuestions,
  type Review,
  type Proposal,
  type ReviewInput,
} from './review'
import './review.css'

export function readingIssues(project: PanelProps['project']) {
  const read = follow(project, gameFields(project))
  return project.sections.flatMap((section) => {
    const state = read(section)
    return state.changed.length || state.missing.length ? [{ section, ...state }] : []
  })
}

export function ReviewDialog({
  project,
  update,
  navigate,
  close,
  connected,
  connect,
}: PanelProps & { close: () => void; connected: boolean; connect: () => void }) {
  const pending = readingIssues(project)
  const missingSubjects = project.world ? worldIndex(project).missing : []
  const [focus, write] = useState('')
  const [busy, request] = useState(false)
  const [notice, say] = useState('')
  const [result, review] = useState<{ input: ReviewInput; report: Review }>()
  const [chosen, choose] = useState<number[]>([])
  const [answers, answer] = useState<Record<number, string>>({})
  const [revisions, revise] = useState<Record<number, string>>({})
  const controller = useRef<AbortController | undefined>(undefined)
  const questions = result?.report.questions.length ? result.report.questions : localQuestions(project)
  const proposals = result?.report.proposals || []
  const selection: Proposal[] = chosen.map((i) => ({ ...proposals[i], body: revisions[i] ?? proposals[i].body }))
  for (const [i, q] of questions.entries())
    if (answers[i]?.trim()) selection.push({ title: q.title, body: answers[i].trim(), reason: 'Your answer' })
  const dirty = selection.length || Object.keys(revisions).length > 0
  useEffect(() => () => controller.current?.abort(), [])
  async function analyze() {
    if (busy) return
    if (dirty && !confirm('Replace your unsaved answers and proposed edits with a new review?')) return
    const abort = new AbortController()
    controller.current = abort
    const input = prepareReview(project, focus)
    request(true)
    say('')
    try {
      const report = await requestReview(input, abort.signal)
      if (abort.signal.aborted) return
      choose([])
      answer({})
      revise({})
      review({ report, input })
    } catch (e) {
      if (!abort.signal.aborted) say((e as Error).message)
    } finally {
      if (!abort.signal.aborted) request(false)
    }
  }
  function apply() {
    try {
      if (!selection.length || busy) return
      const sections = applyProposals(project, result?.input || prepareReview(project, ''), selection)
      const target = sections.find((s) => s.title === selection[0].title)
      update(
        { sections },
        'Applied design review · ' + selection.length + ' section' + (selection.length === 1 ? '' : 's'),
        'Before design review',
      )
      close()
      if (target) navigate('doc', undefined, target.id)
    } catch (error) {
      say((error as Error).message)
    }
  }
  function leave() {
    if (dirty && !confirm('Close without saving the selected edits and answers?')) return
    close()
  }
  return (
    <Modal wide title="Design review" close={leave}>
      <div className="dr-review">
        {missingSubjects.length > 0 && (
          <section className="dr-connection">
            <span>
              World guide · {missingSubjects.length} unavailable{' '}
              {missingSubjects.length === 1 ? 'subject' : 'subjects'}
            </span>
            <button
              onClick={() => {
                close()
                navigate('doc', undefined, 'world/' + missingSubjects[0].id)
              }}
            >
              Review links <ArrowUpRight size={14} />
            </button>
          </section>
        )}
        {pending.length > 0 && (
          <section>
            <h3>Linked values to review</h3>
            <p>
              Compare the current project to your last review. Confirming the values keeps the written decision and
              its status.
            </p>
            {pending.map(({ section, links, changed, missing }) => (
              <div key={section.id} className="dr-item">
                <strong>
                  {section.title} {section.locked ? ' · Locked' : ''}
                </strong>
                <p>
                  {section.body.slice(0, 480)}
                  {section.body.length > 480 ? '…' : ''}
                </p>
                <ul>
                  {[...changed, ...missing].map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
                <div className="dr-buttons">
                  <button
                    className="ml-link"
                    onClick={() => {
                      if (!dirty || confirm('Close this review and open the section?')) {
                        close()
                        navigate('doc', undefined, section.id)
                      }
                    }}
                  >
                    Open section <ArrowUpRight />
                  </button>
                  {!!changed.length && (
                    <button
                      className="ml-btn"
                      disabled={busy}
                      onClick={() => {
                        const keys = new Set(links.map((v) => v.key))
                        const other = project.readings?.filter((r) => r.id !== section.id) || []
                        const prior = project.readings?.find((r) => r.id === section.id)?.values || []
                        const values = [...links, ...prior.filter((r) => !keys.has(r.key))]
                        update(
                          { readings: [...other, { id: section.id, values }] },
                          'Confirmed links · ' + section.title,
                        )
                        say('Confirmed current values for ' + section.title + '.')
                      }}
                    >
                      <Check /> Confirm values
                    </button>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}
        <section className="dr-ask">
          <h3>
            <Sparkles /> Review with Codex
          </h3>
          <p>
            Look for contradictions and missing decisions. The review uses a project brief, design sections, recent
            edits and linked data. Images, source files and chat history stay local.
          </p>
          {connected ? (
            <div className="dr-buttons">
              <input
                aria-label="Review focus"
                value={focus}
                maxLength={1200}
                disabled={busy}
                onChange={(e) => write(e.target.value)}
                placeholder="Optional focus, such as pacing or rewards"
              />
              {busy ? (
                <button
                  className="ml-btn"
                  onClick={() => {
                    controller.current?.abort()
                    request(false)
                    say('Review stopped.')
                  }}
                >
                  Stop review
                </button>
              ) : (
                <button className="ml-btn" onClick={analyze}>
                  {result ? 'Review again' : 'Ask for review'}
                </button>
              )}
            </div>
          ) : (
            <button
              className="ml-link"
              onClick={() => {
                if (!dirty || confirm('Leave this review to connect Codex?')) connect()
              }}
            >
              Connect Codex
            </button>
          )}
        </section>
        {busy && <p role="status">Reviewing your project…</p>}
        {result?.report.concerns.length ? (
          <section>
            <h3>Questions to resolve</h3>
            <ul>
              {result.report.concerns.map((c, i) => (
                <li key={i}>{c}</li>
              ))}
            </ul>
          </section>
        ) : null}
        {!!proposals.length && result && (
          <section>
            <h3>Suggested sections</h3>
            <p>
              Choose which drafts to keep. Revisions return to Proposed and keep their existing links. Locked
              sections cannot be revised here.
            </p>
            {proposals.map((p, i) => {
              const old = project.sections.find((s) => s.id === p.id)
              const issue = proposalIssue(p, project, result.input)
              const used = p.links
                ?.map((key) => result.input.links.find((l) => l.id === key)?.label)
                .filter(Boolean)
              return (
                <div key={i} className="dr-item">
                  <label>
                    <input
                      type="checkbox"
                      disabled={busy || !!issue}
                      checked={chosen.includes(i)}
                      onChange={(e) => choose(e.target.checked ? [...chosen, i] : chosen.filter((n) => n !== i))}
                    />
                    {(p.id ? 'Revise ' : 'Add ') + p.title}
                  </label>
                  <p>{p.reason}</p>
                  {issue ? (
                    <p role="alert">{issue}</p>
                  ) : (
                    <>
                      {old && (
                        <details>
                          <summary>
                            Current section <ChevronDown />
                          </summary>
                          <p>{old.body}</p>
                        </details>
                      )}
                      <textarea
                        rows={4}
                        maxLength={3500}
                        aria-label={'Draft ' + p.title}
                        disabled={busy}
                        value={revisions[i] ?? p.body}
                        onChange={(e) => revise({ ...revisions, [i]: e.target.value })}
                      />
                      {!!used?.length && <small>Live links · {used.join(' · ')}</small>}
                    </>
                  )}
                </div>
              )
            })}
          </section>
        )}
        {questions.length > 0 && (
          <section>
            <h3>{result?.report.questions.length ? 'Follow-up questions' : 'Develop the idea'}</h3>
            <p>Each answer becomes a new proposed section. Leave a question blank to skip it.</p>
            {questions.map((q, i) => (
              <div key={i} className="dr-item">
                <strong>{q.title}</strong>
                <p>{q.prompt}</p>
                <div className="dr-buttons">
                  {q.ideas.map((text, j) => (
                    <button
                      key={j}
                      className="dr-option"
                      disabled={busy}
                      onClick={() => answer({ ...answers, [i]: text })}
                    >
                      {text}
                    </button>
                  ))}
                </div>
                <textarea
                  rows={2}
                  maxLength={3500}
                  aria-label={'Answer ' + q.title}
                  placeholder="Write your own answer…"
                  disabled={busy}
                  value={answers[i] || ''}
                  onChange={(e) => answer({ ...answers, [i]: e.target.value })}
                />
              </div>
            ))}
          </section>
        )}
        <div className="dr-footer">
          {notice && <p role="status">{notice}</p>}
          <button className="ml-btn primary" disabled={busy || !selection.length} onClick={apply}>
            Save selected drafts{selection.length ? ' (' + selection.length + ')' : ''}
          </button>
        </div>
      </div>
    </Modal>
  )
}
