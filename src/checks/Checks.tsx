import { VisualCompare, type VisualNote } from './VisualCompare'
import { createPortal } from 'react-dom'
import { FrameEditor } from '../director/FrameEditor'
import type { Beat } from '../director/types'
import '../director/director.css'
import { useEffect, useRef, useState } from 'react'
import {
  CheckCircle2,
  CircleAlert,
  Clapperboard,
  CircleDot,
  FlaskConical,
  Play,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react'
import { linkedChecks } from '../book/results'
import { Repair } from './RepairPanel'
import { outcome, type Trial } from './repair'
import { runSuite, Suite, type SuiteResult } from './Suite'
import { Feedback } from './Feedback'
import { observation, evidenceMarks, regions, stepName, reviewNotes, type Assessment } from './evidence'
import { assessCheck, suggestCheck } from '../ai'
import type { Cartridge } from '../engine/cartridge'
import { uid } from '../model'
import { Icon, Modal } from '../ui'
import type { PanelProps } from '../types'
import { GuidedPlay } from './GuidedPlay'
import { Recorder } from './Recorder'
import { measurementNames } from './series'
import { Measurements } from './Measurements'
import { Actions } from './Actions'
import {
  actionName,
  actual,
  expected,
  maxChecks,
  maxFrames,
  maxSteps,
  parseCheck,
  passes,
  testSummary,
  totalFrames,
  type Check,
} from './model'
import { runCheck, type Run } from './run'
import './checks.css'

type Props = Pick<PanelProps, 'project' | 'update'> & {
  close: () => void
  initial?: string
  prepared?: Check
  connected: boolean
  game: Cartridge
  saved?: Cartridge
  comparison?: string
  previewRepair?: (trial: Trial) => void
  revise?: (message: string, image?: string) => void | false
  onResult?: (summary: string, passed: boolean) => void
}
function fresh(): Check {
  return { name: 'First input', expect: { kind: 'score', minimum: 1 }, steps: [{ frames: 1, keys: ['Space'] }] }
}
const blank = (): Run => ({ frames: [], pass: false, complete: false })
function message(run: Run, expect: Check['expect']) {
  if (run.error) return run.error
  const end = run.frames.at(-1)
  return end ? actual(end.state, expect) : 'No frame'
}
export function Checks({
  project,
  update,
  game,
  saved,
  comparison,
  connected,
  close,
  revise,
  previewRepair,
  initial,
  prepared,
  onResult,
}: Props) {
  const library = project.playtests || []
  const list = library.filter((c) => c.gameId === game.id)
  const first = prepared ? undefined : list.find((t) => t.id === initial) || list[0]
  const [repairing, repair] = useState(false)
  const [tested, setTested] = useState<{ game: Cartridge; checks: typeof project.playtests }>()
  const [suite, reportSuite] = useState<SuiteResult>()
  const [overview, showSuite] = useState(false)
  const [guided, guide] = useState(false)
  const [recording, capture] = useState(false)
  const [marking, mark] = useState<boolean | VisualNote>(false)
  const [id, choose] = useState(first?.id || '')
  const [plan, set] = useState<Check>(() => parseCheck(prepared || first) || fresh())
  const [selected, select] = useState(0)
  const [busy, work] = useState<'test' | 'plan' | 'review' | 'suite'>()
  const [notice, tell] = useState('')
  const [goal, write] = useState('')
  const [runs, results] = useState<Run[]>([])
  const [index, seek] = useState(0)
  const [chosenSide, side] = useState<number>()
  const [review, reportReview] = useState<Assessment>()
  const planner = useRef<HTMLDetailsElement>(null)
  const canvases = useRef<(HTMLCanvasElement | null)[]>([])
  const task = useRef<AbortController | undefined>(undefined)
  const original = list.find((c) => c.id === id)
  const clean = parseCheck(plan)
  const dirty = !clean || JSON.stringify(clean) !== JSON.stringify(parseCheck(original || fresh()))
  const targets =
    saved && comparison
      ? [
          { build: saved, title: 'Saved game' },
          { build: game, title: comparison },
        ]
      : [{ build: game, title: saved ? 'Saved game' : 'Draft' }]
  const frames = totalFrames(plan.steps)
  const length = Math.max(0, ...runs.map((r) => r.frames.length - 1))
  const finished = runs.length > 0 && runs.every((r) => r.complete)
  const current = chosenSide ?? targets.length - 1
  const chosenAction = Math.min(index, (runs[current]?.frames.length || 0) - 1)
  const record = finished
    ? observation({
        check: plan,
        focus: { run: current, action: chosenAction },
        runs: runs.map((run, i) => ({
          title: targets[i].title,
          states: run.frames.map((f) => f.state),
          interrupted: !!run.error,
        })),
      })
    : undefined
  const canSave = saved?.id === game.id && (!!original || library.length < maxChecks)
  useEffect(() => () => task.current?.abort(), [])
  function stop() {
    task.current?.abort()
    task.current = undefined
    if (busy === 'test') results([])
    work(undefined)
    tell('Stopped. The game and saved checks are unchanged.')
  }
  function leave() {
    if (dirty && !confirm('Close without saving this check?')) return
    close()
  }
  function reset(check: Check, newId = '') {
    side(undefined)
    reportReview(undefined)
    choose(newId)
    set(check)
    select(0)
    results([])
    tell('')
    seek(0)
  }
  function describe(sequence: Check, log: Run[]) {
    onResult?.(
      sequence.name + ' · ' + log.map((r, i) => targets[i].title + (r.pass ? ' passed' : ' failed')).join(' · '),
      log.at(-1)!.pass,
    )
  }
  function change(patch: Partial<Check>) {
    reportReview(undefined)
    const next = { ...plan, ...patch }
    set(next)
    tell('')
    if (finished && !patch.steps) {
      // Changing the criterion or the name does not change a single input.
      // Use the existing evidence. There is no need to launch the player again.
      const parsed = parseCheck(next)
      const log = runs.map((run) => {
        const end = run.frames.at(-1)
        return { ...run, pass: !!parsed && !run.error && !!end && passes(parsed.expect, end.state) }
      })
      results(log)
      if (parsed) describe(parsed, log)
      return
    }
    side(undefined)
    results([])
    seek(0)
  }
  function save() {
    if (!clean || !canSave || !saved) return
    const next = { ...clean, id: id || uid(), gameId: saved.id }
    update(
      { playtests: original ? library.map((c) => (c.id === id ? next : c)) : [...library, next] },
      'Saved playtest · ' + clean.name,
    )
    reportSuite(undefined)
    choose(next.id)
    tell('Saved with this game.')
  }
  async function propose() {
    if (!goal.trim() || busy) return
    if (dirty && !confirm('Replace this unsaved sequence with the new suggestion?')) return
    const request = new AbortController()
    task.current = request
    tell('')
    work('plan')
    try {
      const check = await suggestCheck(game, goal.trim(), request.signal)
      if (request.signal.aborted) return
      reset(check)
      tell('Codex proposed these inputs. Check the expected result before running them.')
    } catch (e) {
      if (!request.signal.aborted) tell((e as Error).message)
    } finally {
      if (!request.signal.aborted) {
        task.current = undefined
        work(undefined)
      }
    }
  }
  function backToCheck() {
    repair(false)
    if (busy === 'suite') stop()
    showSuite(false)
  }
  async function runSaved() {
    if (busy || !list.length) return
    repair(false)
    const request = new AbortController()
    task.current = request
    work('suite')
    setTested({ game, checks: project.playtests })
    showSuite(true)
    try {
      await runSuite(list, targets, request.signal, (result) => {
        reportSuite(result)
        if (result.count === result.rows.length) {
          const passed = result.titles.map((_, i) => result.rows.filter((row) => row.runs[i].pass).length)
          onResult?.(
            'Saved checks · ' +
              result.titles
                .map((title, i) => title + ' ' + passed[i] + '/' + result.count + ' passed')
                .join(' · '),
            passed.at(-1) === result.count,
          )
        }
      })
    } finally {
      if (!request.signal.aborted) {
        task.current = undefined
        work(undefined)
      }
    }
  }
  async function run(sequence = clean, focus?: number) {
    if (busy || !sequence) return
    const request = new AbortController()
    task.current = request
    side(undefined)
    reportReview(undefined)
    work('test')
    tell('')
    seek(0)
    const log = targets.map(blank)
    results([...log])
    try {
      for (let i = 0; i < targets.length; i++) {
        const canvas = canvases.current[i]!
        log[i] = await runCheck(canvas, targets[i].build, sequence, request.signal, (frame, n) => {
          log[i] = { ...log[i], frames: [...log[i].frames, frame] }
          results([...log])
          seek(n)
        })
        request.signal.throwIfAborted()
        results([...log])
      }
      describe(sequence, log)
      const last = Math.max(0, ...log.map((r) => r.frames.length - 1))
      const index = Math.min(last, focus ?? last)
      seek(index)
      select(Math.max(0, index - 1))
      requestAnimationFrame(() => canvases.current[0]?.closest('.pc-report')?.scrollIntoView({ block: 'nearest' }))
    } catch (e) {
      if (!request.signal.aborted) {
        results([])
        tell((e as Error).message)
      }
    } finally {
      if (!request.signal.aborted) {
        task.current = undefined
        work(undefined)
      }
    }
  }
  function inspect(i: number, n: number) {
    if (busy) return
    side(i)
    seek(n)
    select(Math.max(0, n - 1))
    canvases.current[i]?.closest('.pc-result')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  function markFrame(i: number, n: number, visual?: VisualNote) {
    if (busy || !runs[i]?.frames[n]?.image) return
    inspect(i, n)
    mark(visual || true)
  }
  async function assess(include: boolean) {
    if (!record || busy) return
    const request = new AbortController()
    task.current = request
    work('review')
    tell('')
    try {
      const response = await assessCheck(
        record,
        include ? runs[current].frames[chosenAction].image : undefined,
        request.signal,
      )
      if (!request.signal.aborted) reportReview(response)
    } catch (e) {
      if (!request.signal.aborted) tell((e as Error).message)
    } finally {
      if (!request.signal.aborted) {
        task.current = undefined
        work(undefined)
      }
    }
  }
  function evidence() {
    const report = targets
      .map(
        ({ title }, i) =>
          title + ' · ' + (runs[i].pass ? 'Passed' : 'Failed') + ' · ' + message(runs[i], plan.expect),
      )
      .join('\n')
    const focus = runs[current]?.frames[chosenAction]
    const summary = [
      'Local playtest at 60 frames per second. Recorded actions include exact timing. Manual inputs add one release frame.',
      testSummary(plan),
      report,
      focus
        ? 'Selected frame · ' +
          targets[current].title +
          ' · ' +
          (chosenAction > 0 ? 'after action ' + chosenAction : 'initial state') +
          ' · ' +
          actual(focus.state, plan.expect)
        : '',
      review ? reviewNotes(review, targets) : '',
    ]
      .filter(Boolean)
      .join('\n')
    return { summary, image: focus?.image }
  }
  function addTap(e: React.MouseEvent<HTMLButtonElement>) {
    if (!finished || plan.steps.length >= maxSteps) return
    const b = e.currentTarget.getBoundingClientRect()
    const x = e.detail ? Math.round((960 * (e.clientX - b.left)) / b.width) : 480
    const y = e.detail ? Math.round((540 * (e.clientY - b.top)) / b.height) : 270
    const steps = plan.steps.slice()
    steps.splice(index, 0, { frames: 1, tap: [x, y] })
    change({ steps })
    select(index)
    tell('Inserted tap at ' + x + ', ' + y + '. Run the check again to see the result.')
  }
  function keep(beat: Beat) {
    update({ beats: [...project.beats, beat] }, 'Captured playtest · ' + beat.title)
    tell('Saved the selected frame and results to Storyboard.')
    mark(false)
  }
  function addBeat() {
    const { summary, image } = evidence()
    if (image) keep({ id: uid(), title: plan.name, notes: summary, image })
  }
  function prepare(summary: string, image?: string) {
    if (!revise || !connected || (dirty && !confirm('Continue without saving this check?'))) return
    const prepared = revise(
      'Investigate the playtest evidence below. Explain why this happened and propose a focused fix that preserves the intended design.\n' +
        summary,
      image,
    )
    if (prepared !== false) close()
  }
  function markup() {
    const frame = runs[current]?.frames[chosenAction]
    if (!marking || !frame) return null
    const build = targets[current].build
    const boxes = regions(review, current, chosenAction)
    const visual = typeof marking === 'object' ? marking : undefined
    const points = frame.points || []
    const legend = [
      visual?.bounds ? 'Pink outlines the area from the visual comparison.' : '',
      boxes.length ? 'Orange marks are suggestions from Codex.' : '',
      points.length ? 'Yellow shows the pointer input.' : '',
      boxes.length || points.length || visual?.bounds ? 'Use Undo mark to remove a mark.' : '',
    ]
      .filter(Boolean)
      .join(' ')
    const initial: Beat = {
      id: uid(),
      title: plan.name,
      image: frame.image,
      marks: [
        ...evidenceMarks(boxes, points),
        ...(visual?.bounds ? [{ kind: 'box' as const, color: '#ff4481', points: visual.bounds }] : []),
      ],
      notes: [visual?.summary, evidence().summary].filter(Boolean).join('\n'),
    }
    return createPortal(
      <FrameEditor
        initial={initial}
        isNew
        source={build}
        gameId={build.id}
        scene={frame.scene}
        targets={frame.targets}
        close={() => mark(false)}
        playtest={{
          title: targets[current].title + ' · ' + stepName(chosenAction),
          legend,
          canRevise: !!revise && connected,
        }}
        save={(beat, edit) => (edit ? prepare(beat.notes, beat.image) : keep(beat))}
      />,
      document.querySelector('.studio') || document.body,
    )
  }
  if (recording) {
    let name = 'Recorded playtest'
    for (let n = 2; list.some((c) => c.name === name); n++) name = 'Recorded playtest ' + n
    return (
      <Recorder
        game={game}
        title={targets.at(-1)!.title}
        name={name}
        close={() => capture(false)}
        accept={(check) => {
          if (dirty && !confirm('Replace the current unsaved sequence with these recorded inputs?')) return
          reset(check)
          capture(false)
          tell('New check from your recording. Run it to verify the result, then save it with the game.')
        }}
      />
    )
  }
  const canRepair =
    overview &&
    suite &&
    saved &&
    tested?.game === game &&
    tested.checks === project.playtests &&
    !comparison &&
    connected &&
    previewRepair
  const inRepair = canRepair && repairing
  return (
    <Modal wide title="Playtest checks" close={inRepair ? () => repair(false) : overview ? backToCheck : leave}>
      {guided &&
        createPortal(
          <GuidedPlay
            game={game}
            title={targets.at(-1)!.title}
            measurements={measurementNames(runs)}
            close={() => guide(false)}
            accept={(check) => {
              if (dirty && !confirm('Replace your unsaved sequence with the completed playtest inputs?')) return
              guide(false)
              reset(check)
              void run(check)
            }}
          />,
          document.body,
        )}
      {inRepair && suite && saved && previewRepair && (
        <Repair
          project={project}
          game={saved}
          baseline={suite.rows.map((row) => ({ check: row.check, outcome: outcome(row.check, row.runs[0]) }))}
          back={() => repair(false)}
          preview={(trial) => {
            if (dirty && !confirm('Leave without saving this check and open the tested draft?')) return
            previewRepair(trial)
            close()
          }}
        />
      )}
      {overview && suite && !inRepair && (
        <Suite
          result={suite}
          busy={busy === 'suite'}
          back={backToCheck}
          stop={stop}
          repair={canRepair ? () => repair(true) : undefined}
          run={runSaved}
          inspect={(check, frame) => {
            const parsed = parseCheck(check)
            if (!parsed || (dirty && !confirm('Discard this unsaved sequence and replay the saved check?'))) return
            reset(parsed, check.id)
            showSuite(false)
            void run(parsed, frame)
          }}
        />
      )}
      <div hidden={overview}>
        <div className="pc-root">
          <div className="pc-line pc-header">
            <select
              value={id}
              aria-label="Saved checks"
              disabled={!!busy}
              onChange={(e) => {
                if (dirty && !confirm('Discard this unsaved sequence?')) return
                const selected = list.find((c) => c.id === e.target.value)
                reset(parseCheck(selected) || fresh(), selected?.id)
              }}
            >
              <option value="">New check</option>
              {list.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              className="ml-btn"
              disabled={!!busy}
              onClick={() => {
                if (!dirty || confirm('Discard this unsaved sequence?')) reset(fresh())
              }}
            >
              <Plus /> New
            </button>
            <button className="ml-btn" disabled={!!busy} onClick={() => capture(true)}>
              <CircleDot />
              Record inputs
            </button>
            {connected && (
              <button className="ml-btn" disabled={!!busy} onClick={() => guide(true)}>
                <Sparkles />
                Play with Codex
              </button>
            )}
            {list.length > 1 && (
              <button className="ml-btn" disabled={!!busy} onClick={() => (suite ? showSuite(true) : runSaved())}>
                <FlaskConical />
                {suite ? 'Check results' : 'Run saved checks'}
              </button>
            )}
            {original && (
              <Icon
                title="Delete check"
                disabled={!!busy}
                onClick={() => {
                  const setups =
                    project.experiments?.filter(
                      (e) => e.gameId === original.gameId && e.checks.some((c) => c.id === original.id),
                    ) ?? []
                  const { decisions: linked = [], tasks = [] } =
                    linkedChecks(project).find(({ check }) => check.id === original.id) || {}
                  if (
                    !confirm(
                      'Delete this saved playtest?' +
                        (setups.length
                          ? '\n\nReconnect these experiments to another check.\n' +
                            setups.map((e) => e.title).join('\n')
                          : '') +
                        (tasks.length
                          ? '\n\nReconnect these production tasks to another check.\n' +
                            tasks.map((t) => t.title).join('\n')
                          : '') +
                        (linked.length
                          ? '\n\nThese decisions will lose their playtest link. Restore a version to recover it.\n' +
                            linked.map((s) => s.title + (s.locked ? ' (locked)' : '')).join('\n')
                          : ''),
                    )
                  )
                    return
                  update(
                    {
                      playtests: library.filter((c) => c.id !== id),
                      checkResults: project.checkResults?.filter((c) => c.id !== id),
                    },
                    'Deleted playtest · ' + original.name,
                    'Before deleting playtest',
                  )
                  reportSuite(undefined)
                  reset(fresh())
                }}
              >
                <Trash2 />
              </Icon>
            )}
            <button
              className="ml-btn"
              disabled={!!busy || !clean || !canSave || (!dirty && !!original)}
              onClick={save}
            >
              Save check
            </button>
          </div>
          {!canSave && (
            <small>
              {!saved
                ? 'Apply this game before saving a check.'
                : 'This project already has ' + maxChecks + ' checks.'}
            </small>
          )}
          {connected && (
            <details className="pc-ai" ref={planner}>
              <summary>
                <Sparkles /> Plan with Codex
              </summary>
              <p>
                Describe one thing to verify. Codex receives this goal, the game source and its editable values.
                Media files stay local.
              </p>
              <div className="pc-line">
                <input
                  aria-label="Test goal"
                  placeholder="Can I reach the dock in three moves?"
                  value={goal}
                  maxLength={1600}
                  disabled={!!busy}
                  onChange={(e) => write(e.target.value)}
                />
                <button className="ml-btn" onClick={propose} disabled={!!busy || !goal.trim()}>
                  {busy === 'plan' ? 'Planning…' : 'Suggest actions'}
                </button>
              </div>
            </details>
          )}
          <div className="pc-body">
            <fieldset disabled={!!busy}>
              <Actions
                plan={plan}
                measurements={measurementNames(runs)}
                behaviors={game.systems?.filter((s) => s.kind === 'behavior') || []}
                change={change}
                selected={selected}
                select={select}
                highlight={(i) => seek(Math.min(length, i))}
              />
            </fieldset>
            <section className={'pc-report' + (targets.length > 1 ? ' pair' : '')} aria-label="Results">
              <strong>{targets.length > 1 ? 'Compare versions' : game.title}</strong>
              <p>
                {clean
                  ? expected(plan.expect, game) + ' · ' + frames + ' frames'
                  : frames > maxFrames
                    ? 'Shorten this check to 30 seconds.'
                    : 'Enter a name, expected result and valid actions.'}
              </p>
              {targets.map(({ title }, i) => {
                const result = runs[i]
                const action = Math.min((result?.frames.length || 0) - 1, index)
                const frame = result?.frames[action]
                return (
                  <div className="pc-result" key={i}>
                    <div className="pc-line">
                      <b>{title}</b>
                      {result?.complete && clean && (
                        <span className={result.pass ? 'pc-pass' : 'pc-fail'}>
                          {result.pass ? <CheckCircle2 /> : <CircleAlert />}
                          {result.pass ? 'Passed' : 'Failed'}
                        </span>
                      )}
                    </div>
                    <div className="pc-photo">
                      <canvas
                        ref={(el) => {
                          canvases.current[i] = el
                        }}
                        aria-label={'Run in ' + title}
                        width="960"
                        height="540"
                        hidden={busy !== 'test' || !!result?.complete}
                      />
                      {result?.complete && frame ? (
                        <>
                          <img src={frame.image} alt={title + ' at selected action'} />
                          {regions(review, i, action).map(([x, y, r, b], index) => (
                            <span
                              className="pc-area"
                              key={index}
                              aria-label="Suggested area"
                              role="img"
                              style={{
                                left: x * 100 + '%',
                                top: y * 100 + '%',
                                width: (r - x) * 100 + '%',
                                height: (b - y) * 100 + '%',
                              }}
                            />
                          ))}
                          {finished && !busy && !frame.state.won && plan.steps.length < maxSteps && (
                            <button
                              type="button"
                              className="pc-target"
                              aria-label={'Insert tap from ' + title}
                              onClick={addTap}
                              title="Click a target to insert a tap here"
                            />
                          )}
                        </>
                      ) : (
                        busy !== 'test' && <FlaskConical />
                      )}
                    </div>
                    {result?.error && <p role="alert">{result.error}</p>}
                    {frame && <p>{actual(frame.state, clean?.expect, targets[i].build)}</p>}
                    {finished && clean && frame && current === i && (
                      <button className="ml-btn pc-markup" disabled={!!busy} onClick={() => markFrame(i, action)}>
                        <Pencil /> Mark up frame
                      </button>
                    )}
                    {finished && frame && targets.length > 1 && (
                      <button
                        className="pc-choose"
                        disabled={!!busy}
                        aria-pressed={current === i}
                        onClick={() => side(i)}
                      >
                        {current === i ? 'Selected for evidence' : 'Use ' + title + ' frame'}
                      </button>
                    )}
                  </div>
                )
              })}
              {finished && length > 0 && (
                <label className="pc-scrub">
                  {index ? 'Action ' + index + ' · ' + actionName(plan.steps[index - 1]) : 'Starting frame'}
                  <input
                    type="range"
                    min={0}
                    max={length}
                    step={1}
                    aria-label="Inspect action"
                    value={index}
                    disabled={!!busy}
                    onChange={(e) => {
                      const i = Number(e.target.value)
                      seek(i)
                      select(Math.max(0, i - 1))
                    }}
                  />
                  <small>
                    Each image shows the last frame reached by this step. Click a frame still in play to insert a
                    tap.
                  </small>
                </label>
              )}
              {finished && !busy && runs.length === 2 && runs.every((r) => r.frames[0]?.image) && (
                <VisualCompare
                  runs={runs}
                  titles={targets.map((t) => t.title)}
                  action={index}
                  check={plan}
                  mark={markFrame}
                  seek={(i) => {
                    seek(i)
                    select(Math.max(0, i - 1))
                  }}
                />
              )}
              {!runs.length && (
                <small>
                  Runs from the start with a fixed random seed. Manual inputs add one release frame. Recordings use
                  exact timing. A win ends the run.
                </small>
              )}
            </section>
          </div>
          {finished && length > 0 && (
            <Measurements
              runs={runs}
              titles={targets.map((t) => t.title)}
              current={current}
              expect={plan.expect}
              action={index}
              busy={!!busy}
              inspect={(i) => {
                seek(i)
                select(Math.max(0, i - 1))
              }}
              useResult={(expect) => change({ expect })}
            />
          )}
          {record && (
            <Feedback
              evidence={record}
              review={review}
              connected={connected}
              busy={!!busy}
              submit={assess}
              inspect={inspect}
              mark={markFrame}
              next={(s) => {
                write(s)
                if (planner.current) {
                  planner.current.open = true
                  planner.current.querySelector('input')?.focus()
                  planner.current.scrollIntoView({ block: 'nearest' })
                }
              }}
            />
          )}
          {notice && (
            <p className="pc-notice" role="status">
              {notice}
            </p>
          )}
          <div className="pc-line pc-footer">
            {finished && clean && !busy && (
              <>
                <button className="ml-btn" disabled={!runs[current]?.frames.length} onClick={addBeat}>
                  <Clapperboard /> Save frame
                </button>
                {revise && (
                  <button
                    className="ml-btn"
                    disabled={!connected}
                    onClick={() => {
                      const { summary, image } = evidence()
                      prepare(summary, image)
                    }}
                  >
                    <Sparkles /> Prepare revision
                  </button>
                )}
              </>
            )}
            {busy ? (
              <button className="ml-btn" onClick={stop}>
                Stop {busy === 'plan' ? 'planning' : busy === 'review' ? 'review' : 'check'}
              </button>
            ) : (
              <button className="ml-btn primary" onClick={() => run()} disabled={!clean}>
                <Play />
                {targets.length > 1 ? 'Run both' : 'Run check'}
              </button>
            )}
          </div>
        </div>
      </div>
      {markup()}
    </Modal>
  )
}
