import { useLayoutEffect, useRef, useState } from 'react'
import { ArrowLeft, CheckCircle2, CircleAlert, FlaskConical, Sparkles } from 'lucide-react'
import { generateCartridge } from '../ai'
import type { Project } from '../types'
import type { Cartridge } from '../engine/cartridge'
import { sourceContext } from '../custom/context'
import { comparison, outcome, repairPrompt, sourceRepair, type Replay, type Trial } from './repair'
import { expected } from './model'
import { runCheck } from './run'
import './repair.css'

type Props = {
  project: Project
  game: Cartridge
  baseline: Replay[]
  back: () => void
  preview: (trial: Trial) => void
}
type Progress = { attempt: number; done?: number }
function Cell({ row, regressed }: { row: Replay; regressed?: boolean }) {
  return (
    <div className="pr-cell">
      <b className={row.outcome.pass ? 'pc-pass' : 'pc-fail'}>
        {row.outcome.pass ? <CheckCircle2 /> : <CircleAlert />}
        {regressed ? 'New failure' : row.outcome.pass ? 'Passed' : 'Failed'}
      </b>
      <span>{row.outcome.detail}</span>
    </div>
  )
}

export function Repair({ project, game, baseline, back, preview }: Props) {
  const owner = useRef(project)
  const source = useRef(game)
  const stale = owner.current !== project || source.current !== game
  const task = useRef<AbortController | undefined>(undefined)
  const [progress, busy] = useState<Progress>()
  const [message, write] = useState('')
  const [budget, limit] = useState(1)
  const [trials, report] = useState<Trial[]>([])
  const [problem, fail] = useState('')
  const [stopped, mark] = useState(false)
  const failures = baseline.filter((r) => !r.outcome.pass)
  const prompt = repairPrompt(baseline, message)
  const last = trials.at(-1)
  const complete = last && comparison(baseline, last.results).all
  useLayoutEffect(() => {
    if (stale) {
      task.current?.abort()
      busy(undefined)
    }
    return () => task.current?.abort()
  }, [stale])
  function stop() {
    task.current?.abort()
    task.current = undefined
    mark(true)
    busy(undefined)
  }
  async function run() {
    if (stale || task.current || progress || trials.length) return
    mark(false)
    fail('')
    const ctrl = new AbortController()
    task.current = ctrl
    const { signal } = ctrl
    const canvas = document.createElement('canvas')
    let previous = game
    let request = prompt
    try {
      for (let attempt = 1; attempt <= budget; attempt++) {
        signal.throwIfAborted()
        busy({ attempt })
        const revision = await generateCartridge(
          {
            kind: 'game',
            previous,
            message: request,
            context: sourceContext(project),
          },
          signal,
        )
        signal.throwIfAborted()
        const draft = sourceRepair(game, revision)
        const results: Replay[] = []
        busy({ attempt, done: 0 })
        for (const row of baseline) {
          const run = await runCheck(canvas, draft, row.check, signal)
          signal.throwIfAborted()
          results.push({ check: row.check, outcome: outcome(row.check, run) })
          busy({ attempt, done: results.length })
        }
        const trial: Trial = { game: draft, results, prompt: request }
        const summary = comparison(baseline, results)
        report((old) => [...old, trial])
        if (summary.all || attempt === budget) break
        const improve = summary.fixed.length > 0 && !summary.broken.length && !results.some((r) => r.outcome.error)
        previous = improve ? draft : game
        request = improve ? repairPrompt(results, message) : repairPrompt(baseline, message, results)
      }
    } catch (error) {
      if (!signal.aborted) fail(error instanceof Error ? error.message : 'The revision could not be tested.')
    } finally {
      if (task.current === ctrl) {
        task.current = undefined
        busy(undefined)
      }
    }
  }
  return (
    <div className="pc-root pr-root">
      <div className="pc-line pr-top">
        <button className="ml-btn" onClick={back} disabled={!!progress}>
          <ArrowLeft />
          Back to results
        </button>
        <strong>Test a fix with Codex</strong>
        <span>{game.title}</span>
      </div>
      <p>
        Codex can revise the game source to address{' '}
        {failures.length === 1 ? 'one failing check' : failures.length + ' failing checks'}. Each draft runs{' '}
        {baseline.length === 1 ? 'the saved check' : 'all ' + baseline.length + ' saved checks'} locally with your
        original game data and settings.
      </p>
      {stale ? <p role="alert">The project changed. Run the saved checks again before requesting a fix.</p> : null}
      {!trials.length && !progress && !stale && (
        <div className="pr-controls">
          <label>
            What should the fix preserve?
            <textarea
              value={message}
              maxLength={650}
              onChange={(e) => write(e.target.value)}
              rows={2}
              placeholder="Optional, for example keep the timing of the jump and the current scoring rules."
            />
          </label>
          <label>
            Attempt limit
            <select aria-label="Attempt limit" value={budget} onChange={(e) => limit(+e.target.value)}>
              <option value={1}>One revision</option>
              <option value={2}>Try again if checks fail</option>
            </select>
          </label>
          <small>
            Shares the game source, project brief and text from the checks with Codex. No screenshots. Keep this
            window open. You review any draft before it can change the game.
          </small>
          <details>
            <summary>View first request</summary>
            <pre>{prompt}</pre>
          </details>
          <button className="ml-btn primary" onClick={run}>
            <Sparkles /> {budget === 1 ? 'Request and test one fix' : 'Request and test up to two fixes'}
          </button>
        </div>
      )}
      {progress && (
        <div className="pr-progress" role="status">
          <b>
            Attempt {progress.attempt} of {budget}
          </b>
          {progress.done === undefined ? (
            <span>Codex is revising the source…</span>
          ) : (
            <span>
              Replaying checks · {progress.done} / {baseline.length}
            </span>
          )}
          <progress aria-label="Checks completed" value={progress.done} max={baseline.length} />
          <button className="ml-btn" onClick={stop}>
            Stop repair
          </button>
        </div>
      )}
      {stopped && <p role="status">Stopped. Your saved game and checks are unchanged.</p>}
      {problem && <p role="alert">{problem}</p>}
      {!!trials.length && !progress && (
        <p role="status">
          <b>{complete ? 'All checks passed.' : 'Some checks still fail.'}</b> Try the gameplay yourself before
          applying. Only the source files can change in a repair.
        </p>
      )}
      <div className="pr-trials">
        {trials.map((trial, i) => {
          const result = comparison(baseline, trial.results)
          const crashed = trial.results.some((r) => r.outcome.error)
          return (
            <div className="pr-trial" key={i}>
              <strong>
                Attempt {i + 1} · {result.count} / {baseline.length} passed
              </strong>
              <span>
                {result.fixed.length} fixed · {result.broken.length}{' '}
                {result.broken.length === 1 ? 'new failure' : 'new failures'}
              </span>
              <details>
                <summary>View request</summary>
                <pre>{trial.prompt}</pre>
              </details>
              {crashed ? (
                <small role="alert">A player error prevented a complete test.</small>
              ) : (
                <button
                  className={'ml-btn' + (result.all ? ' primary' : '')}
                  disabled={stale || !!progress}
                  onClick={() => {
                    try {
                      preview(trial)
                    } catch (e) {
                      fail((e as Error).message)
                    }
                  }}
                >
                  <FlaskConical /> Review attempt {i + 1}
                </button>
              )}
            </div>
          )
        })}
      </div>
      <div className="pr-results" aria-label="Results by check">
        {baseline.map((row, i) => (
          <article key={row.check.id}>
            <div>
              <b>{row.check.name}</b>
              <small>{expected(row.check.expect)}</small>
            </div>
            <div className="pr-sides">
              <div>
                <small>Saved game</small>
                <Cell row={row} />
              </div>
              {trials.map((t, n) => (
                <div key={n}>
                  <small>Attempt {n + 1}</small>
                  <Cell row={t.results[i]} regressed={row.outcome.pass && !t.results[i].outcome.pass} />
                </div>
              ))}
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
