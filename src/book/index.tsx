import { useEffect, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  History,
  Image as ImageIcon,
  Link2,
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
import { describeBeat, sameWorld } from '../director/types'
import { uid } from '../model'
import {
  cardLabel,
  coverFor,
  exportBook,
  gameFacts,
  intro,
  linkedTitles,
  liveValues,
  referencesFor,
  sectionText,
} from './model'
import './book.css'

const tabs = ['Design', 'References', 'Game', 'History'] as const
const tabIcons = [BookOpen, ImageIcon, PanelsTopLeft, History]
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
  const ref = useRef<HTMLDialogElement>(null)
  const [title, setTitle] = useState(section.title)
  const [body, setBody] = useState(section.body)
  const [factKeys, setFacts] = useState(section.factKeys || [])
  const [cardIds, setCards] = useState(section.cardIds || [])
  const [confirm, setConfirm] = useState(false)
  const duplicate = project.sections.some(
    (s) => s.id !== section.id && s.title.toLowerCase() === title.trim().toLowerCase(),
  )
  const changed = section.body !== body.trim() || section.title !== title.trim()
  const invalidate = changed && section.status !== 'Proposed'
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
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
          <details className="gd-link-editor">
            <summary>Link game settings and references ({factKeys.length + cardIds.length})</summary>
            <small>These values stay in sync with the game.</small>
            <div>
              {Object.entries(gameFacts(project)).map(([key, value]) => (
                <button
                  type="button"
                  key={key}
                  aria-pressed={factKeys.includes(key)}
                  onClick={() => setFacts(toggle(factKeys, key))}
                >
                  {key} <b>{value}</b>
                </button>
              ))}
            </div>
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

function Design({ project: p, update, ask }: PanelProps) {
  const [editor, edit] = useState<Section | null>(null)
  const [stage, setStage] = useState('')
  const art = coverFor(p)
  const values = gameFacts(p)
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
          <div className="gd-kicker">Game design document</div>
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
        const facts = liveValues(s, values)
        const cards = referencesFor(s, p)
        return (
          <section key={s.id} className="gd-chapter" id={'gd-' + s.id}>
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
                {facts.map(([key, value]) => (
                  <span key={key}>
                    {key} <b>{value}</b>
                  </span>
                ))}
              </div>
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
                      facts.map(([key, v]) => '\n' + key + ' ' + v).join(''),
                    cards.find((c) => c.image)?.image,
                  )
                }
              >
                <Sparkles /> Ask Codex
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

function Game({ project: p, ask, navigate }: PanelProps) {
  return (
    <>
      <div className="gd-row">
        <h2>Current game</h2>
        <button className="gd-outline" onClick={() => navigate('play')}>
          Playtest <ArrowUpRight />
        </button>
      </div>
      {p.game.objective && <p>{p.game.objective}</p>}
      <dl className="gd-specs">
        {Object.entries(gameFacts(p)).map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>
              {v.startsWith('#') && <i style={{ backgroundColor: v }} />} {v}
            </dd>
          </div>
        ))}
      </dl>
      <button className="gd-outline" onClick={() => navigate('tools')}>
        Tune settings <ArrowUpRight />
      </button>
      {p.cartridges?.length ? (
        <>
          <div className="gd-row gd-beats">
            <h2>Codex builds</h2>
          </div>
          {p.cartridges.map((c) => (
            <article className="gd-beat" key={c.id}>
              <div>
                <div className="gd-kicker">{c.kind === 'game' ? 'Custom game' : 'Visual tool'}</div>
                <h3>{c.title}</h3>
                <p>{c.description}</p>
                <small>{c.controls.map((k) => k.label + ' ' + k.value).join(' · ')}</small>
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
        <p className="gd-empty">Capture a moment during playtesting to start your storyboard.</p>
      )}
      {p.beats.map((b, i) => (
        <article className="gd-beat" key={b.id}>
          {b.image && <img src={b.image} alt={b.title} />}
          <div>
            <div className="gd-kicker">
              Beat {index(i)}
              {b.waypoint && sameWorld(b, p.game) && ' · Waypoint'}
            </div>
            <h3>{b.title}</h3>
            <p>{b.notes}</p>
            <button onClick={() => ask(describeBeat(b), b.image)}>
              <Sparkles /> Ask Codex
            </button>
          </div>
        </article>
      ))}
    </>
  )
}

function Log({ project }: { project: Project }) {
  const [search, setSearch] = useState('')
  const entries = project.log
    .filter((e) => e.reason.toLowerCase().includes(search.trim().toLowerCase()))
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
              {item.reason}
            </div>
          </div>
        )
      })}
    </>
  )
}

export function DesignDoc(props: PanelProps) {
  const [tab, setTab] = useState<(typeof tabs)[number]>('Design')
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
    <div className="gd-book" key={props.project.id}>
      <div className="gd-nav">
        {tabs.map((t, i) => {
          const Icon = tabIcons[i]
          return (
            <button
              key={t}
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t)
                scroll.current?.scrollTo({ top: 0 })
              }}
            >
              <Icon />
              {t}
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
        <div className="gd-body">
          {tab === 'Design' && <Design {...props} />}
          {tab === 'References' && <References {...props} />}
          {tab === 'Game' && <Game {...props} />}
          {tab === 'History' && <Log project={props.project} />}
        </div>
      </div>
    </div>
  )
}
