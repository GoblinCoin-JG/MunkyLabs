import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  ChartColumn,
  CheckCircle2,
  CircleAlert,
  Download,
  Play,
  Square,
} from 'lucide-react'
import { download } from '../model'
import { Modal } from '../ui'
import { runCheck } from '../checks/run'
import { actual, expected, type StoredCheck } from '../checks/model'
import {
  variables,
  experimentValues,
  defaultRange,
  initialOptions,
  currentValue,
  positionCount,
  availablePosition,
  firstPosition,
  positionName,
  variableName,
  valueLabel,
  runExperiment,
  measurements,
  reading,
  experimentCSV,
  maxSamples,
  maxTests,
  type Experiment,
  type Value,
  type Variable,
} from './experiment'
import type { Build } from '../workshop/systems'
import './experiment.css'

import type { PanelProps } from '../types'
import { storeExperiment, type SavedExperiment } from './savedExperiments'

export function firstSelection(v: Variable, at = firstPosition(v)) {
  return { variable: v, at, range: defaultRange(v, at), picked: initialOptions(v, at) }
}
type Selection = ReturnType<typeof firstSelection>
export type Study = {
  preset?: SavedExperiment
  notes?: string[]
  selection: Selection
  checks: StoredCheck[]
  data?: Experiment
  focus?: Value
  test?: number
  metric?: string
}
export type TrialChoice = { game: Build; key: string; label: string; idea: string }
type Props = Pick<PanelProps, 'project' | 'update'> & {
  game: Build
  checks: StoredCheck[]
  stale: boolean
  previous?: Study
  back: (study: Study, choice?: TrialChoice) => void
}
const show = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 8 })
function Position({
  variable: v,
  at,
  choose,
}: {
  variable: Variable
  at: number
  choose: (index: number) => void
}) {
  const s = v.system
  if (!s || s.kind === 'fields') return null
  if (s.kind === 'grid') {
    const w = s.value[0].length
    return (
      <div className="xp-location">
        <strong>{positionName(v, at)}</strong>
        <div className="xp-grid" style={{ gridTemplateColumns: 'repeat(' + w + ',minmax(14px,1fr))' }}>
          {s.value.flatMap((row, y) =>
            Array.from(row, (key, x) => {
              const i = y * w + x,
                t = s.tiles.find((t) => t.key === key)!
              const name = positionName(v, i) + ' · ' + t.label
              return (
                <button
                  type="button"
                  key={i}
                  aria-label={name}
                  title={name}
                  aria-pressed={i === at}
                  style={{ background: t.color }}
                  onClick={() => choose(i)}
                />
              )
            }),
          )}
        </div>
      </div>
    )
  }
  return (
    <label>
      Item
      <select aria-label="Experiment item" value={at} onChange={(e) => choose(+e.target.value)}>
        {Array.from({ length: positionCount(v) }, (_, i) => (
          <option key={i} value={i} disabled={!availablePosition(v, i)}>
            {positionName(v, i)}
            {!availablePosition(v, i) && ' · No timer'}
          </option>
        ))}
      </select>
    </label>
  )
}
function samples(input: Selection) {
  try {
    return { values: experimentValues(input.variable, input.at, input.range, input.picked) }
  } catch (e) {
    return { error: (e as Error).message }
  }
}
function scale(series: (number | undefined)[]) {
  const values = series.filter((n) => n !== undefined)
  const bottom = Math.min(0, ...values),
    top = Math.max(0, ...values)
  const percent = (n: number) => ((n - bottom) / (top - bottom || 1)) * 100
  return {
    base: percent(0) + '%',
    bar: (n: number) => ({ left: percent(Math.min(n, 0)) + '%', width: Math.abs(percent(n) - percent(0)) + '%' }),
  }
}
function chartLabel(key: string) {
  if (key.startsWith('m/')) return key.slice(2) + ' · Game reading'
  return (
    { score: 'Score', steps: 'Actions used', goal: 'Goal', won: 'Completed (1 = yes)' } as Record<string, string>
  )[key]
}
function Results({
  data,
  choose,
  focus,
  test,
  metric,
  onTest,
  onMetric,
}: {
  data: Experiment
  choose: (v: Value) => void
  focus?: Value
  test: number
  metric: string
  onTest: (i: number) => void
  onMetric: (key: string) => void
}) {
  const { variable, checks, rows, current } = data
  const options = ['score', ...measurements(rows).map((k) => 'm/' + k), 'steps', 'goal', 'won']
  const key = options.includes(metric) ? metric : 'score'
  const shown = rows.map((row) => reading(row.results[test], key))
  const chart = scale(shown)
  const baseline = rows.find((r) => r.value === current)!
  const saved = reading(baseline.results[test], key)
  const selected = rows.find((r) => r.value === focus) ?? baseline
  return (
    <>
      <div className="xp-axes">
        {checks.length > 1 && (
          <label>
            Compare results for
            <select value={test} onChange={(e) => onTest(+e.target.value)}>
              {checks.map((c, i) => (
                <option key={c.id} value={i}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label>
          Final reading
          <select value={key} onChange={(e) => onMetric(e.target.value)}>
            {options.map((k) => (
              <option key={k} value={k}>
                {chartLabel(k)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <small>
        {checks[test].name} · {expected(checks[test].expect)}
      </small>
      <div className="xp-chart" aria-label="Experiment readings">
        {rows.map((row, i) => {
          const label = valueLabel(variable, row.value)
          const n = shown[i]
          const result = row.results[test]
          const complete = row.results.length === checks.length
          const passed = row.results.filter((r) => r.pass).length
          const status = complete ? passed + '/' + checks.length : '…'
          return (
            <button
              type="button"
              aria-label={'Inspect ' + label}
              aria-pressed={selected === row}
              key={i}
              onClick={() => choose(row.value)}
            >
              <span>
                {label}
                {row === baseline && <small>Saved</small>}
              </span>
              <span className="xp-track">
                <span className="xp-origin" style={{ left: chart.base }} />
                {n !== undefined && (
                  <span className={'xp-fill' + (row === baseline ? ' xp-base' : '')} style={chart.bar(n)} />
                )}
              </span>
              <b title={n === undefined ? '' : String(n)}>
                {result?.error ? 'Error' : n === undefined ? (result ? '—' : '…') : show(n)}
              </b>
              <span
                className={'xp-status ' + (complete ? (passed === checks.length ? 'xp-good' : 'xp-bad') : '')}
                title="Checks passed"
              >
                {complete && (passed === checks.length ? <CheckCircle2 /> : <CircleAlert />)}
                {status}
              </span>
            </button>
          )
        })}
      </div>
      <small>
        Bars show the final reading. Counts include all selected checks. A dash means the game did not report a
        value.
      </small>
      <div className="xp-read">
        <strong>
          {variable.field.label} · {valueLabel(variable, selected.value)}
        </strong>
        {selected.results.map((r, i) => {
          const val = reading(r, key),
            delta = saved === undefined || val === undefined ? undefined : val - saved
          const change =
            baseline.results[i]?.pass && !r.pass
              ? 'New failure'
              : !baseline.results[i]?.pass && r.pass
                ? 'Now passing'
                : r.pass
                  ? 'Passed'
                  : 'Failed'
          return (
            <div key={i}>
              <b className={r.pass ? 'xp-good' : 'xp-bad'}>
                {r.error ? 'Could not run' : change} · {checks[i].name}
              </b>
              <small>{r.error || (r.state && actual(r.state, checks[i].expect))}</small>
              {i === test && selected !== baseline && delta !== undefined && (
                <small>
                  {chartLabel(key)} ·{' '}
                  {delta === 0 ? 'Same as saved' : (delta > 0 ? '+' : '') + show(delta) + ' from saved'}
                </small>
              )}
            </div>
          )
        })}
      </div>
    </>
  )
}
export function ExperimentDialog({ game, checks: available, stale, previous, back, project, update }: Props) {
  const items = useMemo(() => variables(game), [game])
  const [study, set] = useState<Study>(
    () => previous ?? { selection: firstSelection(items[0]), checks: [available[0]] },
  )
  const { selection, checks, data, focus } = study
  const { variable, at, range, picked } = selection
  const saved = currentValue(variable, at)
  const f = variable.field
  const variants = samples(selection)
  const [issue, warn] = useState('')
  const [saving, edit] = useState(false)
  const [title, name] = useState(previous?.preset?.title || '')
  const [notice, say] = useState('')
  function keep(replace: boolean) {
    if (staleData || !total || busy) return
    try {
      const { experiments, preset } = storeExperiment(
        project,
        study,
        title,
        replace ? study.preset?.id : undefined,
      )
      update(
        { experiments },
        (replace ? 'Updated' : 'Saved') + ' experiment · ' + preset.title,
        replace ? 'Before changing experiment' : undefined,
      )
      set({ ...study, preset, notes: [] })
      say(
        (replace ? 'Updated in Project tools.' : 'Added to Project tools.') +
          (preset.fixed ? ' Several items share this identity. Reconnect after changing the rows.' : ''),
      )
      warn('')
      edit(false)
    } catch (e) {
      warn((e as Error).message)
    }
  }
  const [busy, run] = useState(false)
  const controller = useRef<AbortController | null>(null)
  const progress = useRef<HTMLElement>(null)
  const count = data?.rows.reduce((n, row) => n + row.results.length, 0) || 0
  const total = (variants.values?.length || 0) * checks.length
  const complete = !!total && count === total
  const staleData = stale || game !== variable.source || checks.some((c) => !available.includes(c))
  const current = data?.rows.find((row) => row.value === focus)
  const selectable =
    complete &&
    !busy &&
    !staleData &&
    current?.build &&
    current.value !== saved &&
    !current.results.some((r) => r.error)
  function configure(value: Selection, list = checks) {
    set({ selection: value, checks: list, preset: study.preset, notes: study.notes })
    say('')
    warn('')
  }
  function stop() {
    controller.current?.abort()
    controller.current = null
    run(false)
  }
  useEffect(() => () => controller.current?.abort(), [])

  async function start() {
    if (busy || !total || !variants.values || staleData) return
    const ctrl = new AbortController()
    controller.current = ctrl
    const canvas = document.createElement('canvas')
    run(true)
    warn('')
    set({ selection, checks, focus: saved, preset: study.preset, notes: study.notes })
    edit(false)
    say('')
    if (window.innerWidth < 781) progress.current?.scrollIntoView({ block: 'start' })
    try {
      await runExperiment(
        { variable, at, checks, values: variants.values },
        ctrl.signal,
        (g, c, s) => runCheck(canvas, g, c, s),
        (data) => set((prior) => ({ ...prior, data })),
      )
    } catch (e) {
      if (!ctrl.signal.aborted) warn((e as Error).message)
    } finally {
      if (!ctrl.signal.aborted) stop()
    }
  }
  function select() {
    if (!selectable || !current?.build) return
    const name = valueLabel(variable, current.value)
    back(study, {
      game: current.build,
      key: 'experiment/' + JSON.stringify([variable.id, at, current.value]),
      label: 'Experiment · ' + f.label + ' · ' + name,
      idea:
        variableName(variable, at) +
        ' · ' +
        valueLabel(variable, saved) +
        ' → ' +
        name +
        ' · ' +
        current.results.filter((r) => r.pass).length +
        ' of ' +
        checks.length +
        ' checks passed.',
    })
  }
  function leave() {
    stop()
    back(study)
  }
  return (
    <Modal wide title="Balance experiment" close={leave}>
      <div className="xp-tool">
        <p>
          Vary one setting in <b>{game.title}</b>. Each replay starts fresh with the same inputs. Runs stay local
          and leave the saved game unchanged.
        </p>
        {study.preset && (
          <div className="xp-title">
            <strong>{study.preset.title}</strong>
            {study.notes?.map((note, i) => (
              <small key={i}>{note}</small>
            ))}
          </div>
        )}
        <div className="xp-layout">
          <fieldset disabled={busy || staleData}>
            <label>
              Setting to vary
              <select
                value={variable.id}
                onChange={(e) => configure(firstSelection(items.find((i) => i.id === e.target.value)!))}
              >
                {items.map((v) => (
                  <option value={v.id} key={v.id}>
                    {v.group} · {v.field.label}
                  </option>
                ))}
              </select>
            </label>
            <Position variable={variable} at={at} choose={(i) => configure(firstSelection(variable, i))} />
            <small>Saved · {valueLabel(variable, saved)}</small>
            {f.type === 'number' ? (
              <>
                <div className="xp-range">
                  <label>
                    From
                    <input
                      type="number"
                      min={f.min}
                      max={f.max}
                      step={f.step}
                      value={range.start}
                      onChange={(e) => configure({ ...selection, range: { ...range, start: e.target.value } })}
                    />
                  </label>
                  <label>
                    To
                    <input
                      type="number"
                      min={f.min}
                      max={f.max}
                      step={f.step}
                      value={range.end}
                      onChange={(e) => configure({ ...selection, range: { ...range, end: e.target.value } })}
                    />
                  </label>
                  <label>
                    Samples
                    <select
                      value={range.count}
                      onChange={(e) => configure({ ...selection, range: { ...range, count: +e.target.value } })}
                    >
                      {Array.from({ length: maxSamples - 1 }, (_, i) => (
                        <option key={i + 2}>{i + 2}</option>
                      ))}
                    </select>
                  </label>
                </div>
                <small>
                  Range {f.min} – {f.max}. Samples round to the nearest step of {f.step}. The saved value is always
                  included.
                </small>
              </>
            ) : f.type === 'choice' ? (
              <>
                <div className="xp-picks">
                  {f.options.map((value) => (
                    <label key={value}>
                      <input
                        type="checkbox"
                        checked={value === saved || picked.includes(value)}
                        disabled={value === saved || (!picked.includes(value) && picked.length >= maxSamples)}
                        onChange={(e) =>
                          configure({
                            ...selection,
                            picked: e.target.checked ? [...picked, value] : picked.filter((v) => v !== value),
                          })
                        }
                      />
                      {valueLabel(variable, value)}
                    </label>
                  ))}
                </div>
              </>
            ) : (
              <small>Try both switch positions.</small>
            )}
            <strong>
              Saved checks · {checks.length} selected{' '}
              {available.length > maxTests ? '(up to ' + maxTests + ')' : ''}
            </strong>
            <div className="xp-picks">
              {available.map((c) => (
                <label key={c.id}>
                  <input
                    type="checkbox"
                    checked={checks.includes(c)}
                    disabled={checks.length >= maxTests && !checks.includes(c)}
                    aria-label={c.name}
                    onChange={(e) =>
                      configure(selection, e.target.checked ? [...checks, c] : checks.filter((old) => old !== c))
                    }
                  />
                  <span>
                    {c.name}
                    <small>{expected(c.expect)}</small>
                  </span>
                </label>
              ))}
            </div>
            {!checks.length && <small>Pick at least one saved check.</small>}
            {variants.error && <small role="alert">{variants.error}</small>}
          </fieldset>
          <section className="xp-output" ref={progress}>
            <header>
              <b>
                {data
                  ? complete
                    ? 'Experiment complete'
                    : busy
                      ? 'Testing settings'
                      : 'Experiment stopped'
                  : 'Values to test'}
              </b>
              {!!total && (
                <span role="status">
                  {count} / {total} replays
                </span>
              )}
            </header>
            {!!total && <progress max={total} value={count} aria-label="Replays finished" />}
            {data ? (
              <Results
                data={data}
                focus={focus}
                choose={(v) => set((s) => ({ ...s, focus: v }))}
                test={study.test ?? 0}
                metric={study.metric ?? 'score'}
                onTest={(i) => set((s) => ({ ...s, test: i }))}
                onMetric={(m) => set((s) => ({ ...s, metric: m }))}
              />
            ) : (
              <>
                <div className="xp-placeholder">
                  <ChartColumn size={26} />
                  <strong>{variableName(variable, at)}</strong>
                  <div>
                    {variants.values?.map((v) => (
                      <span key={String(v)} data-saved={v === saved}>
                        {valueLabel(variable, v)}
                      </span>
                    ))}
                  </div>
                  <p>
                    Compare score, actions and game readings. Select a result to try it on the right in the
                    Comparison lab.
                  </p>
                </div>
              </>
            )}
          </section>
        </div>
        {staleData && (
          <p role="alert">The game or its stored checks changed. Close the lab and reopen this experiment.</p>
        )}
        {notice && <small role="status">{notice}</small>}
        {saving && (
          <div className="xp-keep">
            <label>
              Experiment name
              <input
                autoFocus
                maxLength={64}
                type="text"
                value={title}
                onChange={(e) => {
                  name(e.target.value)
                  warn('')
                }}
              />
            </label>
            <button
              className="ml-btn"
              onClick={() => {
                edit(false)
                warn('')
              }}
            >
              Cancel
            </button>
            <button
              className="ml-btn"
              disabled={!total || !title.trim() || staleData || busy}
              onClick={() => keep(false)}
            >
              {study.preset ? 'Save as new' : 'Add to project tools'}
            </button>
            {study.preset && (
              <button
                className="ml-btn primary"
                disabled={!total || !title.trim() || staleData || busy}
                onClick={() => keep(true)}
              >
                Update setup
              </button>
            )}
            <small>
              Save settings and check links. Each run uses the current saved game. Use Save CSV to keep results.
            </small>
          </div>
        )}
        {issue && <p role="alert">{issue}</p>}
        <div className="xp-actions">
          <button className="ml-btn" onClick={leave}>
            <ArrowLeft />
            Back to lab
          </button>
          {!busy && !saving && (
            <button
              className="ml-btn"
              disabled={staleData || !total}
              onClick={() => {
                name(study.preset?.title || variableName(variable, at).slice(0, 64))
                edit(true)
                say('')
              }}
            >
              Save setup
            </button>
          )}
          {complete && data && !busy && (
            <button
              className="ml-btn"
              onClick={() => download(experimentCSV(data), 'experiment.csv', 'text/csv;charset=utf-8')}
            >
              <Download />
              Save CSV
            </button>
          )}
          {busy ? (
            <button className="ml-btn" onClick={stop}>
              <Square />
              Stop experiment
            </button>
          ) : (
            <button
              className={'ml-btn' + (complete ? '' : ' primary')}
              disabled={!total || staleData}
              onClick={start}
            >
              <Play />
              {data ? 'Run again' : 'Run experiment'}
            </button>
          )}
          {complete && (
            <button className="ml-btn primary" disabled={!selectable} onClick={select}>
              Try on right
              <ArrowRight />
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
