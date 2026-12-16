import { useDialog } from '../navigation'
import { LinkedChecks, DecisionLinks } from './LinkedChecks'
import { names, roles } from '../art/palette'
import { requirement } from '../director/mission'
import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Globe2,
  History,
  Image as ImageIcon,
  Link2,
  ListChecks,
  LockKeyhole,
  LockKeyholeOpen,
  PanelsTopLeft,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { PanelProps, Project, Section } from '../types'
import type { Cartridge } from '../engine/cartridge/guide'
import { describeBeat, sameWorld } from '../director/types'
import { currentGame, sectionName, uid } from '../model'
import {
  cardLabel,
  coverFor,
  exportBook,
  gameFields,
  intro,
  linkedField,
  linkedTitles,
  liveValues,
  referencesFor,
  sectionText,
  toolDetails,
} from './model'
import './book.css'
import { readingIssues, ReviewDialog } from './ReviewDialog'
import { Directory } from './Directory'
import { Production } from './ProductionPlan'
import { WorldGuide } from './WorldGuide'

const tabs = ['Design', 'Production', 'References', 'World', 'Game', 'History'] as const
const tabIcons = [BookOpen, ListChecks, ImageIcon, Globe2, PanelsTopLeft, History]
const statuses = ['Proposed', 'Approved', 'Implemented', 'Verified'] as const
const index = (i: number) => String(i + 1).padStart(2, '0')

const toggle = (list: string[], item: string) =>
  list.includes(item) ? list.filter((s) => s !== item) : [...list, item]

function SectionEditor({
  project,
  section,
  onSave,
  onClose,
  onDelete,
}: {
  project: Project
  section: Section
  onSave: (s: Section) => void
  onClose: () => void
  onDelete: () => void
}) {
  const ref = useDialog()
  const [title, setTitle] = useState(section.title)
  const [body, setBody] = useState(section.body)
  const [factKeys, setFacts] = useState(section.factKeys || [])
  const [cardIds, setCards] = useState(section.cardIds || [])
  const [confirm, setConfirm] = useState(false)
  const fields = gameFields(project)
  const tests = fields.filter((f) => f.id.startsWith('check/'))
  const unavailable = factKeys.filter((key) => !fields.some((field) => linkedField([key], field)))
  const duplicate = project.sections.some(
    (s) => s.id !== section.id && sectionName(s.title) === sectionName(title),
  )
  const changed = section.body !== body.trim() || section.title !== title.trim()
  const invalidate = changed && section.status !== 'Proposed'
  return (
    <dialog className="gd-modal" aria-labelledby="gd-edit-heading" ref={ref} onCancel={onClose}>
      <div className="gd-row">
        <h2 id="gd-edit-heading">
          {confirm ? 'Remove this section?' : section.id ? 'Edit section' : 'New section'}
        </h2>
        <button title="Close" aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      {confirm ? (
        <>
          <p>{section.title} will be removed from your design document.</p>
          <div className="gd-actions">
            <button onClick={() => setConfirm(false)}>Cancel</button>
            <button className="gd-remove" onClick={onDelete}>
              Remove section
            </button>
          </div>
        </>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (title.trim() && !duplicate)
              onSave({
                ...section,
                title: title.trim(),
                body: body.trim(),
                factKeys,
                cardIds,
                status: invalidate ? 'Proposed' : section.status,
              })
          }}
        >
          <label>
            Title
            <input
              required
              value={title}
              maxLength={180}
              autoFocus
              placeholder="e.g. Creative rules"
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          {duplicate && <small role="alert">Another section already has this title.</small>}
          <label>
            Design notes
            <textarea
              rows={6}
              value={body}
              placeholder="What should the player experience?"
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') e.currentTarget.form?.requestSubmit()
              }}
            />
          </label>
          {(!project.concept || project.cards.length > 0) && (
            <details className="gd-link-editor">
              <summary>
                {project.concept ? 'Link canvas references' : 'Link game settings and references'} (
                {(project.concept ? 0 : factKeys.filter((id) => !tests.some((f) => f.id === id)).length) +
                  cardIds.length}
                )
              </summary>
              {!project.concept && (
                <>
                  <small>These values stay in sync with the game.</small>
                  <div>
                    {fields
                      .filter((f) => !f.id.startsWith('check/'))
                      .map((field) => (
                        <button
                          type="button"
                          key={field.id}
                          aria-pressed={linkedField(factKeys, field)}
                          onClick={() =>
                            setFacts(
                              linkedField(factKeys, field)
                                ? factKeys.filter((k) => k !== field.id && k !== field.label)
                                : [...factKeys, field.id],
                            )
                          }
                        >
                          {field.label} <b>{field.value}</b>
                        </button>
                      ))}
                  </div>
                  {unavailable.length > 0 && (
                    <>
                      <small>Inactive settings from a previous version. Select one to unlink it.</small>
                      <div>
                        {unavailable.map((key) => (
                          <button type="button" key={key} onClick={() => setFacts(toggle(factKeys, key))}>
                            {key.startsWith('control/') ? key.split('/').at(-1) : key} <X />
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
              {!!project.cards.length && (
                <>
                  <small>Canvas references</small>
                  <div>
                    {project.cards.map((c) => (
                      <button
                        type="button"
                        key={c.id}
                        aria-pressed={cardIds.includes(c.id)}
                        onClick={() => setCards(toggle(cardIds, c.id))}
                      >
                        {c.image && <img alt="" src={c.image} />} {cardLabel(c)}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </details>
          )}
          {!!tests.length && (
            <details className="gd-link-editor">
              <summary>Link playtest checks ({tests.filter((f) => factKeys.includes(f.id)).length})</summary>
              <small>
                Replay these checks to test the decision. You can record a result without changing its status.
              </small>
              <div className="dc-targets">
                {tests.map((f) => (
                  <button
                    type="button"
                    key={f.id}
                    aria-pressed={factKeys.includes(f.id)}
                    aria-label={'Link ' + f.label}
                    onClick={() => setFacts(toggle(factKeys, f.id))}
                  >
                    {f.label}
                    <b>{f.value}</b>
                  </button>
                ))}
              </div>
            </details>
          )}
          {invalidate && <small>Saving revised text will return this section to Proposed.</small>}
          <div className="gd-actions">
            {section.id && (
              <button
                type="button"
                className="gd-trash"
                title="Delete section"
                aria-label="Delete section"
                onClick={() => setConfirm(true)}
              >
                <Trash2 />
              </button>
            )}
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <button className="gd-fill" disabled={!title.trim() || duplicate}>
              <Check /> {section.id ? 'Save' : 'Add section'}
            </button>
          </div>
        </form>
      )}
    </dialog>
  )
}

function Design({
  project: p,
  update,
  ask,
  jump,
  navigate,
  review,
  inspectCheck,
}: PanelProps & { review: () => void; inspectCheck: (id: string) => void }) {
  const alerts = readingIssues(p)
  const [editor, edit] = useState<Section | null>(null)
  const [stage, setStage] = useState('')
  useEffect(() => {
    if (!jump) return
    setStage('')
    const frame = requestAnimationFrame(() => {
      const chapter = document.getElementById('gd-' + jump.id)
      chapter?.scrollIntoView({ block: 'center' })
      chapter?.focus({ preventScroll: true })
    })
    return () => cancelAnimationFrame(frame)
  }, [jump])
  const art = coverFor(p)
  const values = gameFields(p)
  const sections = p.sections.filter((s) => !stage || s.status === stage)
  const modify = (s: Section, reason: string) =>
    update({ sections: p.sections.map((x) => (x.id === s.id ? s : x)) }, reason)
  function move(s: Section, delta: number) {
    const from = p.sections.indexOf(s),
      target = from + delta
    if (target < 0 || target >= p.sections.length) return
    const list = p.sections.slice()
    list.splice(from, 1)
    list.splice(target, 0, s)
    update({ sections: list }, 'Moved “' + s.title + '” in the design document')
  }
  function save(s: Section) {
    if (s.id) modify(s, 'Edited “' + s.title + '”')
    else {
      const id = uid()
      update({ sections: [...p.sections, { ...s, id }] }, 'Added “' + s.title + '” to the design document')
      setStage('')
      requestAnimationFrame(() => document.getElementById('gd-' + id)?.scrollIntoView({ block: 'center' }))
    }
    edit(null)
  }
  return (
    <>
      <header className="gd-intro">
        <div>
          <div className="gd-kicker">{p.concept ? 'Concept brief' : 'Game design document'}</div>
          <h1>{p.name}</h1>
          {intro(p) && <p>{intro(p)}</p>}
        </div>
        {art && (
          <figure>
            <img src={art} alt={p.name + ' cover'} />
          </figure>
        )}
      </header>
      <div className="gd-row gd-sections-bar">
        <label className="gd-status">
          {stage || 'All sections'} <span>{sections.length}</span>
          <ChevronDown />
          <select value={stage} aria-label="Filter sections by status" onChange={(e) => setStage(e.target.value)}>
            <option value="">All sections</option>
            {statuses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <LinkedChecks project={p} update={update} inspect={inspectCheck} />
        <button className="gd-outline" onClick={review}>
          <Sparkles /> Design review{alerts.length ? ' (' + alerts.length + ')' : ''}
        </button>
        <button className="gd-outline" onClick={() => edit({ id: '', title: '', body: '', status: 'Proposed' })}>
          <Plus /> Add section
        </button>
      </div>
      {!sections.length && (
        <p className="gd-empty">
          {stage ? 'No sections with this status.' : 'Add a section to record a rule, mechanic or idea.'}
        </p>
      )}
      {sections.map((s) => {
        const i = p.sections.indexOf(s)
        const lock = s.locked ? 'Unlock' : 'Lock'
        const delta = alerts.find((a) => a.section === s)
        const links = liveValues(s, values)
        const facts = links.filter((f) => !f.id.startsWith('check/'))
        const cards = referencesFor(s, p)
        return (
          <section tabIndex={-1} key={s.id} className="gd-chapter" id={'gd-' + s.id}>
            <div className="gd-chapter-head">
              <div className="gd-number">{index(i)}</div>
              <h2>{s.title}</h2>
              <div className="gd-controls">
                <label
                  className={'gd-status gd-tag gd-' + s.status}
                  title={s.locked ? 'Unlock this section to change its status' : 'Set review status'}
                >
                  {s.status}
                  {!s.locked && <ChevronDown />}
                  <select
                    aria-label={s.title + ' status'}
                    value={s.status}
                    disabled={s.locked}
                    onChange={(e) =>
                      modify(
                        { ...s, status: e.target.value as Section['status'] },
                        'Marked “' + s.title + '” as ' + e.target.value.toLowerCase(),
                      )
                    }
                  >
                    {statuses.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <button
                  aria-label={lock + ' ' + s.title}
                  title={lock + ' section'}
                  onClick={() => modify({ ...s, locked: !s.locked }, lock + 'ed “' + s.title + '”')}
                >
                  {s.locked ? <LockKeyhole /> : <LockKeyholeOpen />}
                </button>
                <button
                  disabled={s.locked}
                  aria-label={'Edit ' + s.title}
                  title="Edit section"
                  onClick={() => edit(s)}
                >
                  <Pencil />
                </button>
              </div>
            </div>
            {s.body && <p>{sectionText(s, p)}</p>}
            {!!facts.length && (
              <div className="gd-live" title="Live game settings">
                {facts.map(({ id, label, value }) => (
                  <span key={id}>
                    {label} <b>{value}</b>
                  </span>
                ))}
              </div>
            )}
            <DecisionLinks project={p} section={s} inspect={inspectCheck} />
            {delta && (
              <button className="dr-flag" onClick={review}>
                <Link2 />
                Needs review · {[...delta.changed, ...delta.missing][0]}
                <ArrowUpRight />
              </button>
            )}
            {cards.map((card) => (
              <details key={card.id} className="gd-pin">
                <summary>
                  {card.image && <img alt="" src={card.image} />} {cardLabel(card)} <ChevronDown />
                </summary>
                {card.image && <img src={card.image} alt={cardLabel(card)} />}
                {card.text && <div>{card.text}</div>}
                {card.colors && <div>{card.colors.join(' · ')}</div>}
              </details>
            ))}
            <div className="gd-row gd-ask">
              <button
                onClick={() =>
                  ask(
                    'Review “' +
                      s.title +
                      '” and suggest what to test next.\n' +
                      s.body +
                      links.map(({ label, value }) => '\n' + label + ' ' + value).join(''),
                    cards.find((c) => c.image)?.image,
                  )
                }
              >
                <Sparkles /> Ask Codex
              </button>
              <button
                aria-label={'Plan a task for ' + s.title}
                onClick={() => navigate('doc', undefined, 'production/new/section/' + s.id)}
              >
                <ListChecks /> Plan a task
              </button>
              {!stage && p.sections.length > 1 && (
                <div className="gd-controls">
                  <button
                    title="Move up"
                    aria-label={'Move ' + s.title + ' up'}
                    disabled={!i}
                    onClick={() => move(s, -1)}
                  >
                    <ArrowUp />
                  </button>
                  <button
                    title="Move down"
                    aria-label={'Move ' + s.title + ' down'}
                    disabled={i === p.sections.length - 1}
                    onClick={() => move(s, 1)}
                  >
                    <ArrowDown />
                  </button>
                </div>
              )}
            </div>
          </section>
        )
      })}
      {editor && (
        <SectionEditor
          project={p}
          section={editor}
          onClose={() => edit(null)}
          onSave={save}
          onDelete={() => {
            update({ sections: p.sections.filter((s) => s.id !== editor.id) }, 'Deleted “' + editor.title + '”')
            edit(null)
          }}
        />
      )}
    </>
  )
}

function References({ project, navigate, ask }: PanelProps) {
  return (
    <>
      <div className="gd-row">
        <h2>Canvas references</h2>
        <button className="gd-outline" onClick={() => navigate('canvas')}>
          Canvas <ArrowUpRight />
        </button>
      </div>
      {!project.cards.length && (
        <p className="gd-empty">Images, notes and palettes on the canvas will appear here.</p>
      )}
      <div className="gd-grid">
        {project.cards.map((card) => {
          const linked = linkedTitles(project, card)
          return (
            <article key={card.id}>
              {card.image && <img src={card.image} alt={cardLabel(card)} />}
              {card.colors && (
                <div className="gd-palette">
                  {card.colors.map((color, i) => (
                    <span key={i} style={{ backgroundColor: color }} title={color} />
                  ))}
                </div>
              )}
              <div>
                <div className="gd-row">
                  <h3>{cardLabel(card)}</h3>
                  <button
                    title="Ask Codex about this reference"
                    aria-label={'Ask Codex about ' + cardLabel(card)}
                    onClick={() =>
                      ask(
                        'How would you bring “' +
                          cardLabel(card) +
                          '” into the game?\n' +
                          (card.text || card.colors?.join(' ') || ''),
                        card.image,
                      )
                    }
                  >
                    <Sparkles />
                  </button>
                </div>
                {card.kind === 'drawing' ? (
                  <svg viewBox="0 0 1000 1000" width="100%" height={115}>
                    <polyline
                      points={card.text}
                      stroke={card.color}
                      fill="none"
                      strokeWidth="16"
                      strokeLinecap="round"
                    />
                  </svg>
                ) : (
                  card.text && <p>{card.text}</p>
                )}
                {card.colors && <small>{card.colors.join(' · ')}</small>}
                {!!linked.length && (
                  <small>
                    <Link2 /> {linked.join(', ')}
                  </small>
                )}
              </div>
            </article>
          )
        })}
      </div>
    </>
  )
}

function Artwork({ assets, label }: { assets: Cartridge['assets']; label: string }) {
  if (!assets?.length) return null
  return (
    <section className="gd-artwork">
      <h3>{label}</h3>
      <div>
        {assets.map((art) => (
          <figure key={art.key}>
            <img loading="lazy" src={art.image} alt={art.title} />
            <figcaption>
              {art.title} <code>{art.key}</code>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  )
}

function Game({ project: p, ask, navigate }: PanelProps) {
  const steps = p.beats.filter((b) => b.objective)
  const game = currentGame(p)
  const tools = toolDetails(p)
  const changes = p.log
    .slice()
    .sort((a, b) => b.at - a.at)
    .slice(0, 3)
  const decisions = p.sections.filter((s) => s.locked || s.status !== 'Proposed')
  return (
    <>
      {p.concept ? (
        <>
          <div className="gd-row">
            <h2>First prototype</h2>
            <button className="gd-outline" onClick={() => navigate('play')}>
              Start building <ArrowUpRight />
            </button>
          </div>
          <p className="gd-brief">
            {p.description || 'Describe the main action a player should try and what changes when they do it.'}
          </p>
          <button
            className="gd-outline"
            onClick={() =>
              ask(
                'Plan the smallest playable version of ' +
                  p.name +
                  '. Describe what the player does, what changes and how we will test it. Respect the decisions in the design document.',
              )
            }
          >
            <Sparkles /> Plan with Codex
          </button>
        </>
      ) : (
        <>
          <div className="gd-row">
            <h2>Current game</h2>
            <button className="gd-outline" onClick={() => navigate('play')}>
              Playtest <ArrowUpRight />
            </button>
          </div>
          {game ? <p>{game.description}</p> : p.game.objective && <p>{p.game.objective}</p>}
          <dl className="gd-specs">
            {gameFields(p).map(({ id, label, value }) => (
              <div key={id}>
                <dt>{label}</dt>
                <dd>
                  {value.startsWith('#') && <i style={{ backgroundColor: value }} />} {value}
                </dd>
              </div>
            ))}
          </dl>
          {!!game?.systems?.length && (
            <div className="gd-editors">
              {game.systems.map((s) => (
                <button key={s.key} className="gd-outline" onClick={() => navigate('tools', 'system/' + s.key)}>
                  Edit {s.title}
                  <ArrowUpRight />
                </button>
              ))}
            </div>
          )}
          {game && <Directory project={p} navigate={navigate} />}
          <Artwork assets={game?.assets} label="Game artwork" />
          <button className="gd-outline" onClick={() => navigate('tools')}>
            Tool workshop <ArrowUpRight />
          </button>
        </>
      )}
      {decisions.length > 0 && (
        <section>
          <h2 className="gd-beats">Design decisions</h2>
          {decisions.map((s) => (
            <details className="gd-pin gd-decision" key={s.id}>
              <summary>
                {s.locked && <LockKeyhole />} {s.title} <small>{s.status}</small> <ChevronDown />
              </summary>
              <p>{s.body}</p>
            </details>
          ))}
        </section>
      )}
      {(p.artNotes || p.gamePalette) && (
        <section>
          <h2 className="gd-beats">Art direction</h2>
          {p.artNotes && <p>{p.artNotes}</p>}
          {p.gamePalette && (
            <>
              <div className="gd-live" aria-label="Game palette">
                {roles.map((r) => (
                  <span key={r}>
                    <i
                      style={{
                        display: 'inline-block',
                        width: 12,
                        height: 12,
                        borderRadius: 4,
                        background: p.gamePalette![r],
                        boxShadow: 'inset 0 0 0 1px #191e251c',
                      }}
                    />{' '}
                    {names[r]} {p.gamePalette![r]}
                  </span>
                ))}
              </div>
              <button className="gd-outline" onClick={() => navigate('art', undefined, 'palette/game')}>
                Edit game palette <ArrowUpRight />
              </button>
            </>
          )}
        </section>
      )}
      {tools.length ? (
        <>
          <div className="gd-row gd-beats">
            <h2>Custom tools</h2>
          </div>
          {tools.map(({ tool: c, connections }) => (
            <article className="gd-beat" key={c.id}>
              <div>
                <div className="gd-kicker">Visual tool</div>
                <h3>{c.title}</h3>
                <p>{c.description}</p>
                <small>{c.controls.map((k) => k.label + ' ' + k.value).join(' · ')}</small>
                <Artwork assets={c.assets} label="Tool artwork" />
                {!!connections.length && (
                  <div className="gd-live gd-links" aria-label="Linked controls">
                    {connections.map((text, i) => (
                      <span key={i}>
                        <Link2 />
                        {text}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
        </>
      ) : null}
      <div className="gd-row gd-beats">
        <h2>Storyboard</h2>
        <button className="gd-outline" onClick={() => navigate('storyboard')}>
          Open <ArrowUpRight />
        </button>
      </div>
      {!p.beats.length && (
        <p className="gd-empty">
          {p.concept
            ? 'Add a sketch or a note to outline the first scene.'
            : 'Capture a moment during playtesting to start your storyboard.'}
        </p>
      )}
      {p.beats.map((b, i) => (
        <article className="gd-beat" key={b.id}>
          {b.image && <img src={b.image} alt={b.title} />}
          <div>
            <div className="gd-kicker">
              Beat {index(i)}
              {!p.concept && !game && b.waypoint && sameWorld(b, p.game) && ' · Waypoint'}
            </div>
            <h3>{b.title}</h3>
            {b.objective && (
              <div className="dr-objective">
                <b>{b.objective.goal}</b>
                <span>{requirement(steps, steps.indexOf(b))}</span>
                <span>When {b.objective.trigger}</span>
                {b.objective.outcome && <span>Then {b.objective.outcome}</span>}
                {b.objective.target && <small>Target · {b.objective.target}</small>}
              </div>
            )}
            <p>{b.notes}</p>
            <button onClick={() => ask(describeBeat(b), b.image)}>
              <Sparkles /> Ask Codex
            </button>
          </div>
        </article>
      ))}
      {changes.length > 0 && (
        <section>
          <h2 className="gd-beats">Latest changes</h2>
          {changes.map((event, i) => (
            <div className="gd-event" key={i}>
              <time dateTime={new Date(event.at).toISOString()}>
                {new Date(event.at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
              </time>
              <div>
                {event.reason}
                {event.details?.length ? <small className="gd-summary">{event.details[0]}</small> : null}
              </div>
            </div>
          ))}
        </section>
      )}
    </>
  )
}

function Log({ project }: { project: Project }) {
  const [search, setSearch] = useState('')
  const entries = project.log
    .filter((e) =>
      [e.reason, ...(e.details || [])].some((value) => value.toLowerCase().includes(search.trim().toLowerCase())),
    )
    .sort((a, b) => b.at - a.at)
  return (
    <>
      <h2>Project history</h2>
      <label className="gd-find">
        <Search />
        <input
          type="search"
          aria-label="Search project history"
          placeholder="Find a change…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {!entries.length && (
        <p className="gd-empty">{search ? 'No matching changes.' : 'Changes to the project will appear here.'}</p>
      )}
      {entries.map((item, i) => {
        const date = new Date(item.at)
        return (
          <div key={item.at + '-' + i}>
            {(!i || date.toDateString() !== new Date(entries[i - 1].at).toDateString()) && (
              <h3 className="gd-date">{date.toLocaleDateString(undefined, { dateStyle: 'long' })}</h3>
            )}
            <div className="gd-event">
              <time dateTime={date.toISOString()}>
                {date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
              </time>
              <div>
                {item.reason}
                {!!item.details?.length && (
                  <ul className="gd-changes">
                    {item.details.map((text, i) => (
                      <li key={i}>{text}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        )
      })}
    </>
  )
}

export function DesignDoc(
  props: PanelProps & {
    connected: boolean
    connect: () => void
    inspectCheck: (id: string) => void
    prepare: (prompt: string, task: import('./tasks').Task) => void
    openTool: (id: string) => void
    openExperiment: (id: string) => void
    pending: boolean
  },
) {
  const [review, open] = useState(false)
  const [tab, setTab] = useState<(typeof tabs)[number]>('Design')
  const [productionLink, follow] = useState<PanelProps['jump']>()
  useEffect(() => {
    if (props.jump) {
      const production = props.jump.id.startsWith('production/')
      follow(production ? props.jump : undefined)
      setTab(production ? 'Production' : props.jump.id.startsWith('world/') ? 'World' : 'Design')
    }
  }, [props.jump])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const scroll = useRef<HTMLDivElement>(null)
  async function download() {
    setBusy(true)
    setMessage('')
    try {
      const missing = await exportBook(props.project)
      if (missing)
        setMessage('Markdown exported with ' + missing + ' unavailable image' + (missing === 1 ? '' : 's') + '.')
    } catch {
      setMessage('Export failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="gd-book" key={props.project.id}>
        <div className="gd-nav">
          {tabs.map((t, i) => {
            const Icon = tabIcons[i]
            return (
              <button
                key={t}
                aria-pressed={tab === t}
                onClick={() => {
                  follow(undefined)
                  setTab(t)
                  scroll.current?.scrollTo({ top: 0 })
                }}
              >
                <Icon />
                {t === 'Game' && props.project.concept ? 'Game brief' : t}
              </button>
            )
          })}
          <button
            className="gd-outline"
            title="Download the design document as Markdown"
            aria-label="Export Markdown"
            onClick={download}
            disabled={busy}
          >
            <Download />
            <span>{busy ? 'Exporting…' : 'Export .md'}</span>
          </button>
        </div>
        {message && (
          <div role="status" className="gd-row gd-message">
            {message}
            <button aria-label="Dismiss" onClick={() => setMessage('')}>
              <X />
            </button>
          </div>
        )}
        <div className="gd-scroll" ref={scroll}>
          <div className={'gd-body' + (tab === 'World' ? ' gd-world' : '')}>
            {tab === 'World' && <WorldGuide {...props} />}
            {tab === 'Production' && <Production {...props} jump={productionLink} />}
            {tab === 'Design' && <Design {...props} review={() => open(true)} />}
            {tab === 'References' && <References {...props} />}
            {tab === 'Game' && <Game {...props} />}
            {tab === 'History' && <Log project={props.project} />}
          </div>
        </div>
      </div>
      {review && (
        <ReviewDialog
          {...props}
          close={() => open(false)}
          connect={() => {
            open(false)
            props.connect()
          }}
        />
      )}
    </>
  )
}
