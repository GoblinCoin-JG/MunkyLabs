import { useMemo, useRef, useState } from 'react'
import { ArrowRight, History, ChartColumn } from 'lucide-react'
import type { Project, PanelProps } from '../types'
import { currentGame } from '../model'
import { Modal } from '../ui'
import { changes } from '../book/continuity'
import type { Version } from '../workspaces/History'
import { ideaLabels, passLabels } from '../ai/passes'
import { currentPass, type Build } from './background'
import { type Preview } from './previews'
import { sameSchema, reviseSystem, systemSummary, type GameSystem } from '../engine/cartridge/systems'
import { withSystem } from '../workshop/systems'
import { Fields } from '../workshop/RecordEditor'
import { resolveExperiment, removeExperiment } from './savedExperiments'
import { ExperimentDialog, firstSelection, type Study, type TrialChoice } from './ExperimentDialog'
import { variables } from './experiment'
import { Feel } from './FeelPanel'
import { profiled, type Profile } from './feel'
import { Balance } from '../workshop/Balance'
import { Pair } from './Pair'
import './lab.css'

export type Shelf = {
  versions: Version[]
  load: (v: Version) => Promise<Project>
  keep: (g: Build, name: string) => void
  ready: boolean
  issue?: string
}
type Choice = { key: string; label: string; game: Build; idea?: string }
type Props = {
  saved: Build
  candidate?: Build
  job?: Preview
  project: Project
  update: PanelProps['update']
  initialExperiment?: string
  shelf: Shelf
  connected: boolean
  prepare?: (brief: string) => void
  apply: (g: Build) => void
  close: () => void
}
function options(saved: Build, candidate?: Build, job?: Preview) {
  const rows: Choice[] = [{ key: 'saved', label: 'Current game', game: saved }]
  const record = job?.background?.record
  if (record?.steps.length) {
    record.steps.forEach((_, i) => {
      if (record.broken.includes(i)) return
      const game = currentPass({ ...record, selected: i })
      if (game)
        rows.push({
          key: 'step' + i,
          label: record.ideas ? ideaLabels[i] : passLabels[i],
          game,
          idea: record.ideas?.[i],
        })
    })
  }
  if (
    candidate &&
    (!record?.steps.length || candidate.controls.some((c, i) => c.value !== job?.draft?.controls[i].value))
  )
    rows.push({ key: 'active', label: job?.draft ? 'Current draft' : 'Tuned game', game: candidate })
  return rows
}
const idFor = (v: Version) => 'history/' + v.time + '/' + v.label

function openExperiment(project: Project, id?: string): { study?: Study; error?: string } {
  if (!id) return {}
  const saved = project.experiments?.find((item) => item.id === id)
  if (!saved) return { error: 'This setup is no longer in the project.' }
  try {
    return { study: { ...resolveExperiment(project, saved), preset: saved } }
  } catch (e) {
    return { error: saved.title + ' · ' + (e as Error).message }
  }
}
export function Lab({
  saved,
  candidate,
  job,
  project,
  shelf,
  connected,
  prepare,
  apply,
  close,
  update,
  initialExperiment,
}: Props) {
  const [entry, clearEntry] = useState(() => openExperiment(project, initialExperiment))
  const presets = useMemo(
    () =>
      (project.experiments || [])
        .filter((e) => e.gameId === saved.id)
        .map((p) => ({ p, item: openExperiment(project, p.id) })),
    [project, saved.id],
  )
  const [experiment, showExperiment] = useState(!!entry.study)
  const [study, rememberStudy] = useState<Study | undefined>(entry.study)
  const available = useMemo(() => variables(saved).length > 0, [saved])
  const [choices, setChoices] = useState(() => options(saved, candidate, job))
  const original = useRef(saved)
  const [left, chooseLeft] = useState(choices[0])
  const [right, chooseRight] = useState(
    () =>
      choices.find((o) => o.key === 'active') ||
      choices.find((o) => o.key === 'step' + job?.background?.record.selected) ||
      choices.at(-1)!,
  )
  const [tuned, tune] = useState<Build>()
  const [round, reset] = useState(0)
  const [tested, test] = useState<Build>()
  const [name, rename] = useState('')
  const [loading, busy] = useState(false)
  const [error, fail] = useState('')
  const [kept, remember] = useState<{ game: Build; label: string }>()
  const [confirming, confirm] = useState(false)
  const active = tuned || right.game
  const difference = useMemo(() => changes(saved, active, true), [saved, active])
  const changed = difference.length > 0
  const playable = tested === active
  const stale = saved !== original.current
  const checks = project.playtests?.filter((c) => c.gameId === saved.id) || []
  const label = 'Prototype · ' + name.trim()
  const used = shelf.versions.some((v) => v.label.toLowerCase() === label.toLowerCase())
  // A name collision only prevents another save. It says nothing about whether
  // the values on the right are the ones that were kept.
  const savedRight = kept?.game === active && shelf.versions.some((v) => v.label === kept.label)
  const unsaved = tuned && changed && !(savedRight && shelf.ready)
  const disabled = !changed || !playable || loading || !shelf.ready || stale
  function begin(g?: Build) {
    reset((x) => x + 1)
    test(undefined)
    fail('')
    confirm(false)
    tune(g)
  }
  function tryProfile(profile: Profile) {
    if (loading || stale || (unsaved && !window.confirm('Discard the settings you changed on the right?'))) return
    const key = 'feel/' + JSON.stringify(profile.values)
    const chosen = { key, label: 'Feel · ' + profile.title, game: profiled(saved, profile), idea: profile.reason }
    addLocal(chosen, profile.title)
  }
  function addLocal(chosen: Choice, title: string) {
    const { key } = chosen
    const previous = choices.filter((c) => c.key !== key)
    const local = (c: Choice) => c.key.startsWith('feel/') || c.key.startsWith('experiment/')
    const recent = previous.filter(local).slice(-7)
    setChoices([...previous.filter((c) => !local(c) || recent.includes(c) || c.key === left.key), chosen])
    if (left.key === key) chooseLeft(chosen)
    chooseRight(chosen)
    begin()
    rename(title.slice(0, 64))
  }
  async function pick(key: string, side: number) {
    if (side === 1 && unsaved && !window.confirm('Discard the settings you changed on the right?')) return
    busy(true)
    try {
      let choice = choices.find((c) => c.key === key)
      if (!choice) {
        const row = shelf.versions.find((v) => idFor(v) === key)
        if (!row) throw Error('Reopen the lab to refresh history.')
        const game = currentGame(await shelf.load(row))
        if (!game || game.id !== saved.id)
          throw Error('This version doesn’t contain the same custom game. Choose another saved version.')
        choice = { key, label: row.label, game }
      }
      if (side === 0) {
        chooseLeft(choice)
        begin(tuned)
      } else {
        chooseRight(choice)
        begin()
        rename('')
      }
    } catch (e) {
      fail((e as Error).message)
    } finally {
      busy(false)
    }
  }
  function updateData(s: GameSystem, value: unknown) {
    try {
      begin(withSystem(active, s, reviseSystem(s, value)))
    } catch (e) {
      fail((e as Error).message)
    }
  }
  function change(key: string, value: number) {
    begin({ ...active, controls: active.controls.map((c) => (c.key === key ? { ...c, value } : c)) })
  }
  function leave() {
    if (unsaved && !window.confirm('Close without keeping these comparison settings?')) return
    close()
  }
  function returnToLab(result: Study, choice?: TrialChoice) {
    if (
      choice &&
      unsaved &&
      !window.confirm('Replace the settings you changed on the right with the experiment result?')
    )
      return
    showExperiment(false)
    clearEntry({})
    rememberStudy(result)
    if (choice) addLocal(choice, choice.label.replace(/^Experiment · /, ''))
  }
  if (experiment && available && checks.length)
    return (
      <ExperimentDialog
        project={project}
        update={update}
        game={saved}
        checks={checks}
        stale={stale}
        previous={study}
        back={returnToLab}
      />
    )
  return (
    <Modal title="Comparison lab" wide close={leave}>
      <div className="ml-stack lab">
        <p>
          Try the same moves on both sides. Adjust the right game or bring over compatible settings from the left.
          Your saved game stays unchanged until you apply.
        </p>
        <Feel
          game={saved}
          connected={connected}
          disabled={stale || loading}
          choose={tryProfile}
          prepare={
            prepare &&
            ((brief) => {
              if (!unsaved || window.confirm('Leave without keeping your edits to the right game?')) prepare(brief)
            })
          }
        />
        {available && (
          <div className="lab-experiment">
            <small>
              {checks.length
                ? 'Replay saved checks across several values and compare the results.'
                : 'Save a check in Playtest checks to compare several values with the same inputs.'}
            </small>
            <button
              className="ml-btn"
              disabled={!checks.length || stale || loading}
              onClick={() => {
                confirm(false)
                showExperiment(true)
              }}
            >
              <ChartColumn />
              Balance experiment
            </button>
          </div>
        )}
        {!!presets.length && (
          <details className="lab-section xp-saved" open={entry.error ? true : undefined}>
            <summary>Saved experiments ({presets.length})</summary>
            {(!available || !checks.length) && (
              <p>Save a check and add an editable setting to reconnect these experiments.</p>
            )}
            {presets.map(({ p, item }) => {
              return (
                <div key={p.id}>
                  <div>
                    <strong>{p.title}</strong>
                    <small>{p.description}</small>
                    {item.error && <small role="alert">{item.error}</small>}
                  </div>
                  <button
                    className="ml-btn"
                    aria-label={(item.error ? 'Reconnect ' : 'Open ') + p.title}
                    disabled={loading || stale || !available || !checks.length}
                    onClick={() => {
                      rememberStudy(
                        item.study || {
                          selection: firstSelection(variables(saved)[0]),
                          checks: [checks[0]],
                          preset: p,
                          notes: [
                            'Choose the setting and checks to reconnect. Use Update setup to replace the broken links.',
                          ],
                        },
                      )
                      confirm(false)
                      showExperiment(true)
                    }}
                  >
                    {item.error ? 'Reconnect' : 'Open'}
                  </button>
                  <button
                    className="ml-link"
                    aria-label={'Remove experiment ' + p.title}
                    disabled={loading || stale}
                    onClick={() => {
                      if (
                        !window.confirm(
                          'Remove “' + p.title + '” from Project tools? Your game and checks stay in place.',
                        )
                      )
                        return
                      update(
                        removeExperiment(project, p.id),
                        'Removed experiment · ' + p.title,
                        'Before removing experiment',
                      )
                      if (study?.preset === p) rememberStudy(undefined)
                      if (initialExperiment === p.id) clearEntry({})
                    }}
                  >
                    Remove
                  </button>
                </div>
              )
            })}
          </details>
        )}
        <div className="lab-grid">
          {[left, right].map((choice, i) => (
            <div key={i} className="lab-side">
              <label>
                {i === 0 ? 'Left game' : 'Right game'}
                <select
                  disabled={loading}
                  aria-label={i === 0 ? 'Left game' : 'Right game'}
                  value={choice.key}
                  onChange={(e) => void pick(e.target.value, i)}
                >
                  {choices.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label}
                    </option>
                  ))}
                  {!!shelf.versions.length && (
                    <optgroup label="Project history">
                      {shelf.versions.map((v) => (
                        <option key={idFor(v)} value={idFor(v)}>
                          {v.label} · {new Date(v.time).toLocaleDateString()}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
              <small>{choice.idea || choice.game.description}</small>
            </div>
          ))}
        </div>
        {loading && <small role="status">Opening saved game…</small>}
        {stale && <p role="alert">The current game changed. Close and reopen this comparison.</p>}
        {error && <p role="alert">{error}</p>}
        <Pair
          key={round}
          left={left.game}
          right={active}
          checks={checks}
          onTest={(g, ok) => test(ok ? g : undefined)}
        />
        {!!(active.controls.length || active.systems?.length) && (
          <details className="lab-section">
            <summary>Tune and combine settings</summary>
            <small>
              These changes keep the right game’s code and artwork. Changing a value resets both players.
            </small>
            {active.controls.map((c) => {
              const other = left.game.controls.find(
                (t) => c.key === t.key && c.min === t.min && c.max === t.max && c.step === t.step,
              )
              return (
                <div className="lab-setting" key={c.key}>
                  <label>
                    {c.label} <b>{c.value}</b>
                    <input
                      type="range"
                      aria-label={'Right ' + c.label}
                      value={c.value}
                      min={c.min}
                      max={c.max}
                      step={c.step}
                      onChange={(e) => change(c.key, +e.target.value)}
                    />
                  </label>
                  {other && (
                    <button
                      className="ml-btn"
                      disabled={other.value === c.value}
                      onClick={() => change(c.key, other.value)}
                    >
                      Use left · {other.value}
                      <ArrowRight />
                    </button>
                  )}
                </div>
              )
            })}
            {active.systems?.map((s) => {
              const other = left.game.systems?.find((t) => t.key === s.key && sameSchema(t, s))
              return (
                <div key={s.key} className="lab-system">
                  <div className="lab-setting">
                    <div>
                      <strong>{s.title}</strong>
                      <small>{systemSummary(s)}</small>
                    </div>
                    {other && (
                      <button
                        className="ml-btn"
                        disabled={JSON.stringify(other.value) === JSON.stringify(s.value)}
                        onClick={() => updateData(s, other.value)}
                      >
                        Use left {s.title} <ArrowRight />
                      </button>
                    )}
                  </div>
                  {(s.kind === 'table' || s.kind === 'path') && (
                    <div className="lab-balance">
                      <Balance lab system={s} change={(rows) => updateData(s, rows)} />
                    </div>
                  )}
                  {s.kind === 'fields' && (
                    <Fields row={s.value} fields={s.fields} change={(row) => updateData(s, row)} />
                  )}
                </div>
              )
            })}
            {tuned && (
              <button className="ml-link" onClick={() => begin()}>
                Reset right settings
              </button>
            )}
          </details>
        )}
        {changed ? (
          <>
            <details className="lab-section" open={confirming || undefined}>
              <summary>Changes to the current game · {difference.length}</summary>
              <ul>
                {difference.map((d, i) => (
                  <li key={i}>{d}</li>
                ))}
              </ul>
            </details>
            <div className="lab-keep">
              <input
                aria-label="Prototype name"
                maxLength={64}
                placeholder="Name a prototype"
                value={name}
                onChange={(e) => rename(e.target.value)}
              />
              <button
                className="ml-btn"
                disabled={disabled || used || !name.trim()}
                onClick={() => {
                  shelf.keep(active, label)
                  remember({ game: active, label })
                }}
              >
                <History />
                Keep in history
              </button>
            </div>
            {!playable && <small>Play together or run a check before keeping or applying the right game.</small>}
            {shelf.issue ? (
              <small role="alert">History save failed. {shelf.issue}</small>
            ) : savedRight && kept.label === label ? (
              <small role="status">{shelf.ready ? label + ' added to history.' : 'Saving prototype…'}</small>
            ) : (
              used && <small>That name is in history. Choose another name.</small>
            )}
          </>
        ) : (
          <small>
            {choices.length === 1
              ? 'Choose a saved version or try new settings. To generate alternatives, choose Compare different ideas in the game brief on the local Codex server.'
              : 'The right side matches the current game.'}
          </small>
        )}
        {confirming && (
          <p>
            Apply the right game and save your current game in history?{' '}
            {job && 'This closes the generation. Keep any other ideas in history first.'}
          </p>
        )}
        <div className="ml-actions">
          <button className="ml-btn" onClick={confirming ? () => confirm(false) : leave}>
            {confirming ? 'Go back' : 'Close lab'}
          </button>
          <button
            className="ml-btn primary"
            disabled={disabled}
            onClick={() => (confirming ? apply(active) : confirm(true))}
          >
            {confirming ? 'Apply right game' : 'Review right game'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
