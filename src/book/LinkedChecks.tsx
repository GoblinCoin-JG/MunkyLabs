import { useEffect, useRef, useState } from 'react'
import { CheckCircle2, CircleAlert, FlaskConical, RotateCcw, Download } from 'lucide-react'
import { currentGame } from '../model'
import { Modal } from '../ui'
import { expected, actual } from '../checks/model'
import { runSuite, type SuiteResult, exportReport } from '../checks/Suite'
import type { Cartridge } from '../engine/cartridge'
import type { PanelProps, Project, Section } from '../types'
import { linkedChecks, taskChecks, evidenceFor, recordSuite } from './results'
import './results.css'

type Props = {
  project: Project
  proposed?: Cartridge
  update?: PanelProps['update']
  taskId?: string
  selectReport?: (report: SuiteResult) => void
  inspect?: (id: string) => void
}

export function DecisionLinks({
  project,
  section,
  inspect,
}: {
  project: Project
  section: Section
  inspect: (id: string) => void
}) {
  const rows = linkedChecks(project, section)
  return rows.length ? (
    <div className="dc-records">
      {rows.map(({ check }) => {
        const { record, status, outdated } = evidenceFor(project, check)
        return (
          <button
            className="dc-record"
            aria-label={'Open linked check · ' + check.name}
            key={check.id}
            onClick={() => inspect(check.id)}
          >
            <div>
              <FlaskConical size={15} />
              <strong>{check.name}</strong>
              <b data-result={!record || outdated ? 'review' : record.passed ? 'pass' : 'fail'}>{status}</b>
            </div>
            <small>Expected · {expected(check.expect)}</small>
            {record && (
              <small>
                {outdated ? 'Out of date · Earlier run' : 'Recorded'} · {new Date(record.time).toLocaleString()} ·{' '}
                {record.detail}
              </small>
            )}
          </button>
        )
      })}
    </div>
  ) : null
}

function Results({
  project,
  proposed,
  inspect,
  update,
  close,
  taskId,
  selectReport,
}: Props & { close: () => void }) {
  const [owner] = useState(project)
  const [target] = useState(proposed)
  const [list] = useState(() => (taskId ? taskChecks(owner, taskId) : linkedChecks(owner)))
  const game = currentGame(owner)!
  const [result, show] = useState<SuiteResult>()
  const [issue, warn] = useState('')
  const [busy, run] = useState(false)
  const control = useRef<AbortController | null>(null)
  const stale = owner !== project || target !== proposed
  function stop() {
    control.current?.abort()
    control.current = null
    run(false)
  }
  function begin() {
    stop()
    run(true)
    warn('')
    const controller = new AbortController()
    control.current = controller
    const tests = [{ title: 'Saved game', build: game }, ...(target ? [{ title: 'Proposed', build: target }] : [])]
    void runSuite(
      list.map((r) => r.check),
      tests,
      controller.signal,
      show,
    )
      .catch((e) => {
        if (!controller.signal.aborted) warn((e as Error).message)
      })
      .finally(() => {
        if (!controller.signal.aborted) run(false)
      })
  }
  useEffect(() => {
    begin()
    return () => control.current?.abort()
  }, [])
  const ready = result && !busy && !issue && !result.error && result.count === list.length
  const passed =
    result?.rows.filter((row) => row.runs.at(-1)?.pass && row.runs.length === result.titles.length).length ?? 0
  const regressions =
    result?.rows.filter((row) => row.runs[0]?.pass && row.runs[1] && !row.runs[1].pass).length || 0
  function keep() {
    if (!result || !update || target || stale || !ready) return
    try {
      const patch = recordSuite(owner, project, result)
      update(
        patch,
        'Recorded linked playtests · ' + passed + '/' + result.rows.length + ' passed',
        'Before recording playtests',
      )
      close()
    } catch (e) {
      warn((e as Error).message)
    }
  }
  return (
    <Modal
      wide
      title={taskId ? 'Compare task checks' : target ? 'Compare linked checks' : 'Linked playtests'}
      close={close}
    >
      <div className="dc-result">
        <p>
          {taskId
            ? 'Run only the checks linked to this task. Choose whether to record the proposed results when you apply the game.'
            : target
              ? 'Replay the same inputs on the saved game and this proposal. These results stay in the review.'
              : 'Each check starts the saved game from the beginning. Record results to keep a summary in the document. You control the approval status.'}
        </p>
        {result && (
          <div role="status" className="dc-status">
            <strong>
              {busy
                ? 'Running checks'
                : ready
                  ? (target ? 'Proposed · ' : '') + passed + ' / ' + list.length + ' passed'
                  : 'Checks stopped'}
            </strong>
            <span>
              {regressions
                ? regressions + (regressions === 1 ? ' new failure' : ' new failures')
                : result.count + ' of ' + list.length + ' finished'}
            </span>
            <progress max={list.length} value={result.count} aria-label="Linked checks completed" />
          </div>
        )}
        {stale && (
          <p role="alert">The game or document changed. Reopen this comparison to run the latest version.</p>
        )}
        {(issue || result?.error) && <p role="alert">{issue || result?.error}</p>}
        <div className="dc-rows">
          {list.map(({ check, decisions, tasks }, i) => {
            const row = result?.rows[i]
            return (
              <div className="dc-test" key={check.id}>
                <div className="dc-status">
                  <strong>{check.name}</strong>
                  {inspect && (
                    <button
                      className="ml-link"
                      aria-label={'Inspect ' + check.name}
                      disabled={busy || stale}
                      onClick={() => {
                        close()
                        inspect(check.id)
                      }}
                    >
                      Open check
                    </button>
                  )}
                </div>
                {!!decisions.length && (
                  <small>{decisions.map((s) => s.title + (s.locked ? ' (locked)' : '')).join(' · ')}</small>
                )}
                {!!tasks.length && <small>Production · {tasks.map((t) => t.title).join(' · ')}</small>}
                <span>Expected · {expected(check.expect)}</span>
                {result?.titles.map((title, j) => {
                  const run = row?.runs[j]
                  const last = run?.frames.at(-1)
                  return (
                    <div key={title} className="dc-state">
                      <b data-result={run ? (run.pass ? 'pass' : 'fail') : 'review'}>
                        {run ? run.pass ? <CheckCircle2 /> : <CircleAlert /> : null}
                        {title} · {run ? (run.pass ? 'Passed' : 'Failed') : busy ? 'Waiting' : 'Not run'}
                      </b>
                      <span>{run?.error || (last && actual(last.state, check.expect))}</span>
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
        <div className="ml-actions">
          <button className="ml-btn" onClick={close}>
            {target ? 'Back to review' : 'Back to document'}
          </button>
          {busy ? (
            <button className="ml-btn" onClick={stop}>
              Stop checks
            </button>
          ) : (
            <>
              {ready && (
                <button className="ml-btn" onClick={() => exportReport(result)}>
                  <Download />
                  Save report
                </button>
              )}
              <button className="ml-btn" disabled={stale} onClick={begin}>
                <RotateCcw />
                Run again
              </button>
              {selectReport && target && (
                <button
                  className="ml-btn primary"
                  disabled={!ready || stale}
                  onClick={() => {
                    if (ready && result && !stale) {
                      selectReport(result)
                      close()
                    }
                  }}
                >
                  Use results in review
                </button>
              )}
              {!target && update && (
                <button className="ml-btn primary" disabled={!ready || stale} onClick={keep}>
                  Record results
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

export function LinkedChecks(props: Props) {
  const [visible, open] = useState(false)
  const list = props.taskId ? taskChecks(props.project, props.taskId) : linkedChecks(props.project)
  if (!list.length && !visible) return null
  return (
    <>
      <button
        type="button"
        className={'dc-trigger ' + (props.proposed ? 'ml-btn' : 'gd-outline')}
        onClick={() => open(true)}
      >
        <FlaskConical size={16} />
        {props.taskId ? 'Test task checks' : props.proposed ? 'Compare linked checks' : 'Run linked checks'} (
        {list.length})
      </button>
      {visible && <Results {...props} close={() => open(false)} />}
    </>
  )
}
