import { ArrowLeft, CheckCircle2, CircleAlert, Download, FlaskConical, Play } from 'lucide-react'
import { download } from '../model'
import type { Cartridge } from '../engine/cartridge'
import { actual, expected, testSummary, type StoredCheck } from './model'
import { firstDifference, stepName } from './evidence'
import { runCheck, type Run } from './run'

type Target = { title: string; build: Cartridge }
type Row = {
  check: StoredCheck
  runs: Run[]
  change?: ReturnType<typeof firstDifference>
}
export type SuiteResult = {
  rows: Row[]
  titles: string[]
  game: string
  time: string
  count: number
  error?: string
}

// Serial playback keeps a single sandbox alive. Capture states here, then
// replay just the chosen sequence with thumbnails for frame-by-frame review.
export async function runSuite(
  list: StoredCheck[],
  targets: Target[],
  signal: AbortSignal,
  show: (result: SuiteResult) => void,
) {
  const result: SuiteResult = {
    rows: list.map((check) => ({ check, runs: [] })),
    titles: targets.map((t) => t.title),
    game: targets.at(-1)!.build.title,
    time: new Date().toISOString(),
    count: 0,
  }
  const publish = () => show({ ...result, rows: [...result.rows] })
  publish()
  try {
    const canvas = document.createElement('canvas')
    for (const [i, check] of list.entries()) {
      let runs: Run[] = []
      for (const target of targets) {
        signal.throwIfAborted()
        const run = await runCheck(canvas, target.build, check, signal)
        signal.throwIfAborted()
        runs = [...runs, run]
        const change =
          runs.length === 2
            ? firstDifference(
                runs[0].frames.map((f) => f.state),
                runs[1].frames.map((f) => f.state),
              )
            : undefined
        result.rows[i] = { check, runs, change }
        if (runs.length === targets.length) result.count++
        publish()
      }
    }
  } catch (e) {
    if (!signal.aborted) {
      result.error = (e as Error).message
      publish()
    }
  }
}

function detail(run: Run, check: StoredCheck) {
  const end = run.frames.at(-1)
  return run.error || (end ? actual(end.state, check.expect) : 'No result')
}
function verdict(row: Row) {
  if (row.runs.length === 2 && row.runs[0].pass !== row.runs[1].pass)
    return row.runs[1].pass ? 'Now passing' : 'New failure'
  if (row.runs.length === 2 && !row.runs[1].pass) return 'Failed in both'
  return ''
}
function divergence(row: Row) {
  return row.change ? 'First difference · ' + stepName(row.change.index) + ' · ' + row.change.label : ''
}
function summary({ rows, count, titles }: SuiteResult) {
  return titles.map(
    (title, i) =>
      title + ' · ' + rows.slice(0, count).filter((r) => r.runs[i].pass).length + ' / ' + count + ' passed',
  )
}
export function exportReport(result: SuiteResult) {
  const lines = [
    'MunkyLabs playtests · ' + result.game,
    result.time,
    result.count + ' / ' + result.rows.length + ' checks finished',
    ...summary(result),
  ]
  if (result.error) lines.push(result.error)
  for (const row of result.rows) {
    lines.push('', testSummary(row.check))
    result.titles.forEach((title, i) => {
      const run = row.runs[i]
      lines.push(
        title + ' · ' + (run ? (run.pass ? 'Passed' : 'Failed') + ' · ' + detail(run, row.check) : 'Not run'),
      )
    })
    if (verdict(row)) lines.push(verdict(row))
    if (row.change) lines.push(divergence(row))
  }
  download(lines.join('\n') + '\n', 'playtest-results.txt', 'text/plain;charset=utf-8')
}

type Props = {
  result: SuiteResult
  busy: boolean
  back: () => void
  stop: () => void
  repair?: () => void
  run: () => void
  inspect: (check: StoredCheck, index?: number) => void
}
export function Suite({ result, busy, back, stop, run, inspect, repair }: Props) {
  const { titles, rows, count } = result
  const complete = count === rows.length
  const status = busy && !complete ? 'Running' : complete ? 'Finished' : 'Stopped'
  return (
    <div className="pc-root pc-suite">
      <div className="pc-line pc-suite-toolbar">
        <button className="ml-btn" onClick={back}>
          <ArrowLeft />
          Back to check
        </button>
        <strong>Saved checks</strong>
        {busy ? (
          <button className="ml-btn" onClick={stop}>
            Stop checks
          </button>
        ) : (
          <>
            <button className="ml-btn" disabled={!count} onClick={() => exportReport(result)}>
              <Download />
              Save report
            </button>
            <button className="ml-btn primary" onClick={run}>
              <Play />
              Run again
            </button>
          </>
        )}
      </div>
      <div className="pc-suite-status" role="status">
        <strong>
          {status} · {count} / {rows.length} checks
        </strong>
        {count > 0 && summary(result).map((line) => <span key={line}>{line}</span>)}
        <progress aria-label="Saved checks completed" max={rows.length} value={count} />
      </div>
      {result.error && <p role="alert">{result.error}</p>}
      {repair && complete && !busy && !result.error && rows.some((row) => !row.runs[0].pass) && (
        <div className="pr-cta">
          <b>
            {rows.filter((row) => !row.runs[0].pass).length} of {count} {count === 1 ? 'check' : 'checks'} failed
          </b>
          <button className="ml-btn" onClick={repair}>
            <FlaskConical />
            Test a fix with Codex
          </button>
        </div>
      )}
      <p>Each check starts a fresh game with the same random seed. Inspect a result to replay it with frames.</p>
      {rows.map((row, i) => (
        <article className="pc-suite-row" key={row.check.id} aria-label={row.check.name}>
          <div className="pc-line">
            <b>{row.check.name}</b>
            {verdict(row) && <strong className={row.runs[1].pass ? 'pc-pass' : 'pc-fail'}>{verdict(row)}</strong>}
            <button
              className="ml-btn"
              disabled={busy || i >= count}
              aria-label={'Inspect ' + row.check.name}
              onClick={() => inspect(row.check, row.change?.index)}
            >
              <FlaskConical />
              Inspect
            </button>
          </div>
          <small>Expected · {expected(row.check.expect)}</small>
          <div className="pc-suite-sides">
            {titles.map((title, j) => {
              const r = row.runs[j]
              return (
                <div key={title}>
                  <div className="pc-line">
                    <b>{title}</b>
                    {r ? (
                      <span className={r.pass ? 'pc-pass' : 'pc-fail'}>
                        {r.pass ? <CheckCircle2 /> : <CircleAlert />}
                        {r.pass ? 'Passed' : 'Failed'}
                      </span>
                    ) : (
                      <small>
                        {busy ? (i === count && row.runs.length === j ? 'Running…' : 'Queued') : 'Not run'}
                      </small>
                    )}
                  </div>
                  {r && <p>{detail(r, row.check)}</p>}
                </div>
              )
            })}
          </div>
          {row.change && <small>{divergence(row)}</small>}
        </article>
      ))}
    </div>
  )
}
