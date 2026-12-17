import { ModelOptions } from '../ai/CodexSettings'
import { useState, useRef, useEffect, useLayoutEffect } from 'react'
import { ArrowLeft, ArrowRight, ChevronDown, LoaderCircle, ArrowUpRight } from 'lucide-react'
import { Modal, CodexLogo } from '../ui'
import { requestWorkspace, portableStudio, type AIStatus } from '../ai'
import { Signature } from '../art/Signature'
import { themes, type Scenery } from '../art/scenes'
import type { Project } from '../types'
import { systemSummary, type GameSystem } from '../engine/cartridge/systems'
import { planKinds } from '../workshop/plannerModel'
import { readPitches, readBlueprint, type Pitch } from './brief'
import { appearance, draftKey, empty, freeName, projectFrom, restoreDraft, type Draft, type Look } from './project'
import { localPitches } from './sparks'
import './newProject.css'

type Props = {
  project?: Project
  names: string[]
  status: AIStatus
  refresh: () => Promise<void>
  close: () => void
  launch: (p: Project) => void
}
type Page = 'pick' | 'blank' | Draft['page']
const starts = [
  {
    page: 'idea',
    title: 'I have an idea',
    subtitle: 'Describe your game. Develop it with Codex or keep your own brief.',
    scene: 'forest',
  },
  {
    page: 'explore',
    title: 'Help me find an idea',
    subtitle: 'Explore three directions and pick one to make your own.',
    scene: 'orbit',
  },
  {
    page: 'blank',
    title: 'Give me a blank workspace',
    subtitle: 'Open an empty canvas with a name and nothing else.',
    scene: 'hills',
  },
] as const

function Picture({ name, scene }: { name: string; scene: Scenery }) {
  const t = themes.find((t) => t.scene === scene)!
  return (
    <span className="np-picture">
      <Signature name={name} identity={{ backdrop: scene, accent: t.accent }} />
    </span>
  )
}
function StylePicker({ look, name, change }: { look: Look; name: string; change: (value?: Look) => void }) {
  const selected = themes.find(
    (t) => t.scene === look.scene && t.accent === look.accent && t.board === look.board && t.font === look.font,
  )
  return (
    <details className="np-style">
      <summary>
        <Picture name={name} scene={look.scene} />
        <span>
          Studio style <b>{selected?.name || 'Custom'}</b>
        </span>
        <ChevronDown size={16} />
      </summary>
      <div className="np-presets">
        {themes.map((t) => (
          <button type="button" key={t.scene} aria-pressed={selected === t} onClick={() => change(t)}>
            <Picture name={name} scene={t.scene} />
            {t.name}
          </button>
        ))}
      </div>
      <div className="np-colors">
        <label>
          Accent{' '}
          <input type="color" value={look.accent} onChange={(e) => change({ ...look, accent: e.target.value })} />
        </label>
        <label>
          Canvas{' '}
          <input type="color" value={look.board} onChange={(e) => change({ ...look, board: e.target.value })} />
        </label>
        <label>
          Headings{' '}
          <select value={look.font} onChange={(e) => change({ ...look, font: e.target.value })}>
            <option>Inter</option>
            <option>Georgia</option>
          </select>
        </label>
        <label>
          Scenery{' '}
          <select value={look.scene} onChange={(e) => change({ ...look, scene: e.target.value as Scenery })}>
            {themes.map((t, i) => (
              <option key={t.scene} value={t.scene}>
                {['Hills', 'Coast', 'Forest', 'Orbit', 'City'][i]}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="ml-link" onClick={() => change()}>
          Use suggestion
        </button>
      </div>
    </details>
  )
}

function StarterData({ editor: e }: { editor: GameSystem }) {
  const rows =
    e.kind === 'grid'
      ? e.tiles.map((t) => t.key + ' · ' + t.label)
      : e.kind === 'fields'
        ? e.fields.map((f) => f.label + ' · ' + String(e.value[f.key]))
        : e.kind === 'table' || e.kind === 'path'
          ? e.value.map((row) => e.fields.map((f) => String(row[f.key])).join(' · '))
          : e.value.map((row) => String(row.label))
  return (
    <details className="np-data">
      <summary>View starting data</summary>
      {(e.kind === 'table' || e.kind === 'path') && <b>{e.fields.map((f) => f.label).join(' · ')}</b>}
      <ul>
        {rows.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
      {e.kind === 'grid' && <pre>{e.value.join('\n')}</pre>}
    </details>
  )
}

export function NewProject({ project, names, status, refresh, close, launch }: Props) {
  const [saved, save] = useState(restoreDraft)
  const [d, set] = useState<Draft>(empty)
  const [previous, remember] = useState<Draft>()
  const [page, show] = useState<Page>('pick')
  const [blank, titleBlank] = useState('')
  const [error, warn] = useState('')
  const [busy, wait] = useState('')
  const [limited, limit] = useState(false)
  const editing = useRef(false)
  const op = useRef<AbortController | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const plan = d.plan
  const provider = status.provider === 'api' ? 'OpenAI' : 'Codex'
  const online = status.available
  const blankPage = page === 'blank'
  const name = blankPage ? blank : d.name
  const suggested = freeName(name, names)
  const taken = !!name.trim() && suggested !== name.trim()
  const look = appearance(d)
  const update = (patch: Partial<Draft>) => {
    warn('')
    set((prev) => ({ ...prev, ...patch }))
  }
  function keep(value?: Draft) {
    save(value)
    try {
      if (value) sessionStorage.setItem(draftKey, JSON.stringify(value))
      else sessionStorage.removeItem(draftKey)
      limit(false)
    } catch {
      limit(true)
    }
  }
  useEffect(() => {
    if (page === 'pick' || blankPage) return
    if (d.brief || d.preferences || d.pitches || d.name || d.plan || d.look) {
      editing.current = true
      keep(d)
    } else if (editing.current) {
      editing.current = false
      keep()
    }
  }, [d, page])
  useEffect(() => () => op.current?.abort(), [])
  useLayoutEffect(() => {
    if (!body.current) return
    body.current.scrollTop = 0
    const focus = body.current.querySelector<HTMLElement>('[data-focus]') || body.current
    focus.focus({ preventScroll: true })
  }, [page])
  function stop() {
    op.current?.abort()
    op.current = null
    wait('')
  }
  function go(next: Page) {
    stop()
    warn('')
    show(next)
  }
  function start(next: 'idea' | 'explore' | 'blank') {
    if (next !== 'blank') {
      editing.current = false
      remember(undefined)
      set({ ...empty(), page: next })
    }
    go(next)
  }
  function choose(pitch: Pitch) {
    if (d.selected?.name === pitch.name && d.selected.premise === pitch.premise) {
      update({ page: 'idea' })
      go('idea')
      return
    }
    remember(undefined)
    update({
      page: 'idea',
      selected: pitch,
      brief: pitch.premise,
      name: pitch.name,
      plan: undefined,
      feedback: '',
      omit: [],
      look: undefined,
    })
    go('idea')
  }
  function back() {
    if (page === 'review') {
      update({ page: 'idea' })
      go('idea')
    } else if (page === 'idea' && d.selected) {
      update({ page: 'explore' })
      go('explore')
    } else go('pick')
  }
  function create() {
    if (
      busy ||
      taken ||
      (page === 'idea' && plan) ||
      (!blankPage && !d.brief.trim()) ||
      (page === 'review' && d.feedback.trim())
    )
      return
    const next = projectFrom(blankPage ? empty() : d, suggested, project?.mode)
    if (!blankPage) keep()
    launch(next)
  }
  const avoid = d.pitches?.map((p) => p.name) || []
  async function propose() {
    if (!online || op.current) return
    const discover = page === 'explore'
    const refine = page === 'review'
    if (!discover && (!d.brief.trim() || (refine && !d.feedback.trim()))) return
    const controller = new AbortController()
    op.current = controller
    wait(discover ? 'Exploring three ideas…' : refine ? 'Revising your workspace…' : 'Designing your workspace…')
    warn('')
    try {
      const raw = await requestWorkspace(
        discover
          ? { action: 'explore', preferences: d.preferences.trim(), avoid }
          : {
              action: 'develop',
              name: d.name.trim(),
              brief: d.brief.trim(),
              ...(d.selected ? { preferences: d.preferences.trim() } : {}),
              ...(refine ? { prior: plan, feedback: d.feedback.trim() } : {}),
            },
        controller.signal,
      )
      if (controller.signal.aborted) return
      if (discover) {
        const pitches = readPitches(raw)
        if (!pitches) throw Error('The ideas were incomplete. Try again or browse local ideas.')
        update({ pitches, source: provider })
        body.current?.scrollTo(0, 0)
      } else {
        const draft = readBlueprint(raw)
        if (!draft) throw Error('The workspace was incomplete. Try again or keep your own brief.')
        remember(refine ? { ...d, feedback: '' } : undefined)
        update({
          page: 'review',
          name: d.name.trim() || draft.name,
          plan: draft,
          feedback: '',
          omit: refine ? d.omit : [],
        })
        show('review')
        body.current?.scrollTo(0, 0)
      }
    } catch (e) {
      if (!controller.signal.aborted) warn((e as Error).message)
    } finally {
      if (op.current === controller) {
        wait('')
        op.current = null
      }
    }
  }
  function refinePlan() {
    const field = body.current?.querySelector<HTMLTextAreaElement>('.np-refine textarea')
    field?.focus({ preventScroll: true })
    field?.closest('.np-refine')?.scrollIntoView({ block: 'center' })
  }
  const browse = () => update({ pitches: localPitches(d.preferences, avoid), source: 'local' })
  const nameField = (
    <label className="np-field">
      Project name
      <input
        data-focus={blankPage ? '' : undefined}
        placeholder={freeName('', names)}
        maxLength={85}
        value={name}
        onChange={(e) => (blankPage ? titleBlank(e.target.value) : update({ name: e.target.value }))}
      />
      {taken && (
        <small role="alert">
          That name is in your library.{' '}
          <button
            type="button"
            className="ml-link"
            onClick={() => (blankPage ? titleBlank(suggested) : update({ name: suggested }))}
          >
            Use {suggested}
          </button>
        </small>
      )}
    </label>
  )
  const style = <StylePicker name={name || 'Studio'} look={look} change={(style) => update({ look: style })} />
  const disconnected = !online && !blankPage && page !== 'pick' && (
    <div className="np-local">
      {portableStudio
        ? 'Offline studio. Use the local launcher to work with Codex.'
        : status.checking
          ? 'Checking your connection…'
          : 'Codex is offline. You can still create a project locally.'}
      {!portableStudio && !status.checking && (
        <button type="button" className="ml-link" onClick={refresh}>
          Check connection
        </button>
      )}
    </div>
  )
  const liveAction = online && (
    <button
      type="button"
      className="ml-btn primary"
      disabled={page !== 'explore' && (!d.brief.trim() || (page === 'review' && !d.feedback.trim()))}
      onClick={propose}
    >
      <CodexLogo size={17} />
      {page === 'explore'
        ? d.pitches
          ? 'More ideas with ' + provider
          : 'Explore with ' + provider
        : page === 'review'
          ? 'Revise with ' + provider
          : 'Develop with ' + provider}
    </button>
  )
  const commit = (
    <button
      type="button"
      onClick={create}
      className={'ml-btn' + (page === 'idea' && online ? '' : ' primary')}
      disabled={taken || (!blankPage && !d.brief.trim())}
    >
      Create project <ArrowRight />
    </button>
  )
  return (
    <Modal
      title="New project"
      wide
      close={() => {
        stop()
        close()
      }}
    >
      <form
        className="np-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (blankPage) create()
        }}
      >
        <div className="np-body" ref={body} tabIndex={-1}>
          <fieldset disabled={!!busy}>
            {page === 'pick' && (
              <>
                <h3 data-focus tabIndex={-1}>
                  Where would you like to start?
                </h3>
                {saved && (
                  <div className="np-resume">
                    <button
                      type="button"
                      onClick={() => {
                        set(saved)
                        go(saved.page)
                      }}
                    >
                      <span>Resume draft</span>
                      <b>{saved.name || saved.brief || saved.preferences || 'Explore ideas'}</b>
                      <ArrowUpRight size={16} />
                    </button>
                    <button type="button" onClick={() => keep()}>
                      Discard
                    </button>
                  </div>
                )}
                <div className="np-choices">
                  {starts.map((s) => (
                    <button type="button" key={s.page} aria-label={s.title} onClick={() => start(s.page)}>
                      <Picture scene={s.scene} name={s.title} />
                      <span className="np-label">{s.title}</span>
                      <span className="np-sub">{s.subtitle}</span>
                      <ArrowRight size={19} />
                    </button>
                  ))}
                </div>
                {saved && (
                  <small>Editing another idea replaces this tab’s draft. A blank workspace keeps it.</small>
                )}
              </>
            )}
            {blankPage && (
              <>
                <h3 className="np-blank">A blank workspace</h3>
                <p>Start with an empty canvas. You can name it now or later in Studio settings.</p>
                {nameField}
              </>
            )}
            {page === 'explore' && (
              <>
                <h3>Let’s find a game you’d love to make.</h3>
                <label className="np-field">
                  What are you drawn to?{' '}
                  <textarea
                    data-focus
                    rows={2}
                    maxLength={1200}
                    placeholder="A place, a mood, something you love doing… or leave this empty for a surprise."
                    value={d.preferences}
                    onChange={(e) => update({ preferences: e.target.value })}
                  />
                </label>
                <div className="np-options">
                  {['Cozy', 'Mystery', 'Fast', 'Explore', 'Build', 'Puzzle'].map((option) => {
                    const words = d.preferences.split(', ').filter(Boolean)
                    const chosen = words.includes(option)
                    return (
                      <button
                        aria-pressed={chosen}
                        type="button"
                        key={option}
                        onClick={() =>
                          update({
                            preferences: (chosen ? words.filter((s) => s !== option) : [...words, option])
                              .join(', ')
                              .slice(0, 1200),
                          })
                        }
                      >
                        {option}
                      </button>
                    )
                  })}
                </div>
                {online && <small>{provider} receives these preferences and the last three titles, if any.</small>}
                {!!d.pitches && (
                  <div className="np-ideas" aria-live="polite">
                    <strong>{d.source === 'local' ? 'Local ideas' : 'Ideas from ' + d.source}</strong>
                    {d.pitches.map((p) => (
                      <button type="button" key={p.name} onClick={() => choose(p)}>
                        <Picture scene={p.scene} name={p.name} />
                        <span>
                          <b>
                            {p.name}
                            {d.selected?.name === p.name && d.selected.premise === p.premise
                              ? ' · Return to draft'
                              : ''}
                          </b>
                          {p.premise}
                        </span>
                        <ArrowRight size={16} />
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            {page === 'idea' && (
              <>
                <h3>What’s your idea?</h3>
                <label className="np-field">
                  Describe your game
                  <textarea
                    data-focus
                    rows={4}
                    placeholder="I want to run a night market where the things you sell change the town…"
                    maxLength={4000}
                    value={d.brief}
                    onChange={(e) => update({ brief: e.target.value, plan: undefined, feedback: '', omit: [] })}
                  />
                </label>
                {d.selected && d.preferences.trim() && <small>Creative preferences · {d.preferences}</small>}
                {nameField}
                {style}
                <p>
                  {online
                    ? provider +
                      ' will use your brief, title and any creative preferences to suggest design notes, a first task and tools. Review everything before creating.'
                    : 'Create a project with your brief on the canvas and in the design doc.'}
                </p>
              </>
            )}
            {page === 'review' && plan && (
              <>
                <div className="np-heading">
                  <h3 tabIndex={-1} data-focus>
                    Review your workspace
                  </h3>
                  {previous && (
                    <button
                      type="button"
                      className="ml-link"
                      onClick={() => {
                        set({ ...previous, name: d.name, look: d.look })
                        remember(undefined)
                        warn('')
                        body.current?.scrollTo(0, 0)
                      }}
                    >
                      Undo last revision
                    </button>
                  )}
                </div>
                {nameField}
                <div className="np-review">
                  <section>
                    <strong>Canvas &amp; design doc</strong>
                    <p>{plan.premise}</p>
                    <p>
                      <b>Core loop</b> {plan.loop}
                    </p>
                    <p>
                      <b>Game feel</b> {plan.feel}
                    </p>
                    <p>
                      <b>Art direction</b> {plan.art}
                    </p>
                  </section>
                  <section>
                    <strong>Project tools</strong>
                    <small>Choose editor plans to include. Connect them to gameplay later in Build game.</small>
                    {plan.editors.map((e) => (
                      <div key={e.key} className="np-tool">
                        <label>
                          <input
                            type="checkbox"
                            aria-label={'Include ' + e.title}
                            checked={!d.omit.includes(e.key)}
                            onChange={(ev) =>
                              update({
                                omit: ev.target.checked ? d.omit.filter((k) => k !== e.key) : [...d.omit, e.key],
                              })
                            }
                          />
                          <span>
                            <b>{e.title}</b>
                            <small>
                              {planKinds.find((t) => t.kind === e.kind)?.title} · {systemSummary(e)}
                            </small>
                            {e.description}
                          </span>
                        </label>
                        <StarterData editor={e} />
                      </div>
                    ))}
                    <strong>First task</strong>
                    <p>
                      <b>{plan.first.title}</b> {plan.first.details}
                    </p>
                    <small>
                      <b>Test goal</b> {plan.first.goal}
                    </small>
                  </section>
                </div>
                {style}
                {(online || d.feedback) && (
                  <div className="np-refine">
                    <label className="np-field">
                      {plan.question}
                      <textarea
                        rows={2}
                        aria-label="Revision notes"
                        maxLength={1400}
                        value={d.feedback}
                        placeholder="Answer this question or describe any changes you want…"
                        onChange={(e) => update({ feedback: e.target.value })}
                      />
                    </label>
                    {online && <small>Revising shares the current proposal and your notes with {provider}.</small>}
                    <div className="np-options">
                      {plan.options.map((s, i) => (
                        <button
                          type="button"
                          key={i}
                          aria-pressed={d.feedback === s}
                          onClick={() => update({ feedback: d.feedback === s ? '' : s })}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
            {!blankPage && <ModelOptions status={status} key={page} />}
            {disconnected}
            {limited && (
              <small role="alert">
                This browser couldn’t keep your draft. Leave this window open until you finish.
              </small>
            )}
          </fieldset>
        </div>
        {error && (
          <p role="alert" className="np-error">
            {error}
          </p>
        )}
        <div className="np-footer">
          {busy ? (
            <>
              <span role="status">
                <LoaderCircle className="np-spin" size={16} />
                {busy}
              </span>
              <button type="button" className="ml-btn" onClick={stop}>
                Stop
              </button>
            </>
          ) : page === 'pick' ? (
            <>
              <span>
                <CodexLogo size={17} />
                {online ? provider + ' connected' : status.checking ? 'Checking connection…' : 'Local mode'}
              </span>
              <button className="ml-btn" type="button" onClick={close}>
                Cancel
              </button>
            </>
          ) : (
            <>
              <button type="button" className="ml-btn np-back" onClick={back}>
                <ArrowLeft /> Back
              </button>
              {page === 'explore' ? (
                <>
                  <button type="button" className={'ml-btn' + (!online ? ' primary' : '')} onClick={browse}>
                    {d.pitches ? 'More local ideas' : 'Browse local ideas'}
                  </button>
                  {liveAction}
                </>
              ) : page === 'idea' ? (
                <>
                  {d.plan ? (
                    <button
                      type="button"
                      className="ml-btn primary"
                      onClick={() => {
                        update({ page: 'review' })
                        go('review')
                      }}
                    >
                      Return to review
                    </button>
                  ) : (
                    <>
                      {commit}
                      {liveAction}
                    </>
                  )}
                </>
              ) : page === 'review' && d.feedback.trim() ? (
                <>
                  <button type="button" className="ml-btn" onClick={() => update({ feedback: '' })}>
                    Clear notes
                  </button>
                  {liveAction}
                </>
              ) : (
                <>
                  {page === 'review' && online && (
                    <button type="button" className="ml-btn" onClick={refinePlan}>
                      Refine with {provider}
                    </button>
                  )}
                  {commit}
                </>
              )}
            </>
          )}
        </div>
      </form>
    </Modal>
  )
}
