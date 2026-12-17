import { createPortal } from 'react-dom'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  Waypoints,
  ArrowRight,
  BadgeAlert,
  BookOpen,
  Boxes,
  FileText,
  Globe2,
  Image as Picture,
  Link2,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Unlink2,
  UserRound,
} from 'lucide-react'
import type { PanelProps } from '../types'
import { Modal } from '../ui'
import { uid } from '../model'
import { asset } from '../assets'
import {
  worldIndex,
  worldNotes,
  emptyWorld,
  own,
  subject,
  reconnect,
  addRelationship,
  type World,
  type Item,
  type WorldIndex,
  type WorldNote,
} from './world'
import { TraceView } from './TraceView'
import './world.css'

type Action = 'add' | 'note' | 'link' | 'repair'
const categories = ['Character', 'Place', 'Item', 'Group', 'Event', 'Mechanic', 'Other']
const directions = [
  'Lives in',
  'Requires',
  'Leads to',
  'Unlocks',
  'Belongs to',
  'Protects',
  'Appears in',
  'Related to',
]
const lower = (s: string) => s.normalize('NFKC').trim().toLowerCase()
const highlight = (item: Item) =>
  item.missing
    ? BadgeAlert
    : item.kind === 'Character'
      ? UserRound
      : item.kind === 'Decision'
        ? FileText
        : item.open?.[0] === 'tools'
          ? Boxes
          : item.kind === 'Artwork'
            ? Picture
            : BookOpen
const labels = {
  overview: 'Open overview',
  canvas: 'Show on canvas',
  tools: 'Open editor',
  doc: 'Read decision',
  art: 'See artwork',
  storyboard: 'Open beat',
  play: 'Playtest',
}
function Thumbnail({ item, index }: { item: Item; index: WorldIndex }) {
  const source = index.covers.get(item.id) || item.picture
  const Glyph = highlight(item)
  return (
    <span className="wg-thumb">
      {source ? <img src={asset(source)} alt="" loading="lazy" /> : <Glyph style={{ color: item.color }} />}
    </span>
  )
}

type DialogProps = {
  item?: Item
  world: World
  index: WorldIndex
  close: () => void
  commit: (data: World, why: string, focus?: string, checkpoint?: string) => void
}
function NoteForm({ item, world, index, close, commit }: DialogProps) {
  const original = item?.note
  const personal = !item || own(item.id)
  const [title, rename] = useState(item?.title || '')
  const [kind, choose] = useState(original?.kind || item?.kind || categories[0])
  const [body, write] = useState(original?.body || '')
  const [picture, show] = useState(original?.picture?.id || '')
  const art = index.all.filter((a) => a.picture && a.id !== item?.id && !a.ambiguous)
  const selected = index.items.get(picture)
  const blocked = !original && world.notes.length >= worldNotes
  const active = personal ? title.trim() : body.trim() || picture
  const name = personal
    ? item
      ? 'Edit entry'
      : 'New world entry'
    : original
      ? 'Edit world note'
      : 'Add world note'
  function save() {
    if (!active || blocked) return
    const note: WorldNote = {
      id: item?.id || 'own/' + uid(),
      title: title.trim(),
      kind,
      body: body.trim(),
      ...(selected ? { picture: subject(selected) } : {}),
    }
    const notes = original ? world.notes.map((n) => (n === original ? note : n)) : [note, ...world.notes]
    commit({ ...world, notes }, (original ? 'Updated ' : 'Added ') + note.title + ' in the world guide', note.id)
  }
  function remove() {
    if (!original) return
    const links = personal
      ? world.links.filter((l) => l.from.id !== original.id && l.to.id !== original.id)
      : world.links
    const message = personal
      ? 'Remove this entry and ' + (world.links.length - links.length) + ' relationships?'
      : 'Remove this note and keep its subject and relationships?'
    if (!window.confirm(message)) return
    commit(
      { links, notes: world.notes.filter((n) => n !== original) },
      'Removed ' + title + ' from the world guide',
      personal ? undefined : original.id,
      'Before removing world notes',
    )
  }
  return (
    <Modal title={name} close={close}>
      <form
        className="ml-stack wg-form"
        onSubmit={(e) => {
          e.preventDefault()
          save()
        }}
      >
        {personal ? (
          <>
            <label>
              Name
              <input
                autoFocus
                required
                maxLength={180}
                value={title}
                onChange={(e) => rename(e.target.value)}
                placeholder="Name this subject"
              />
            </label>
            <label>
              Category
              <select aria-label="Category" value={kind} onChange={(e) => choose(e.target.value)}>
                {[...new Set([...categories, kind])].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <strong>{item?.title}</strong>
        )}
        <label>
          World notes
          <textarea
            autoFocus={!personal}
            rows={5}
            maxLength={4000}
            value={body}
            onChange={(e) => write(e.target.value)}
            placeholder="What matters about this subject?"
          />
        </label>
        {(art.length > 0 || picture) && (
          <label>
            Illustration
            <select aria-label="Illustration" value={picture} onChange={(e) => show(e.target.value)}>
              <option value="">Use default</option>
              {selected?.missing && <option value={picture}>{selected.title} · Unavailable</option>}
              {art.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title} · {a.kind}
                </option>
              ))}
            </select>
          </label>
        )}
        {selected?.picture && <img className="wg-sample" src={asset(selected.picture)} alt={selected.title} />}
        <small>These notes inform the design document and Codex. Changing them leaves gameplay as it is.</small>
        {blocked && <small role="alert">This world already has {worldNotes} entries with notes.</small>}
        <div className="ml-actions">
          {original && (
            <button type="button" className="ml-link" onClick={remove}>
              <Trash2 size={14} /> {personal ? 'Remove entry' : 'Remove note'}
            </button>
          )}
          <button type="button" className="ml-btn" onClick={close}>
            Cancel
          </button>
          <button className="ml-btn primary" disabled={blocked || !active}>
            {personal ? 'Save entry' : 'Save note'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
function LinkForm({ item, world, index, close, commit, repair }: DialogProps & { item: Item; repair: boolean }) {
  const [target, select] = useState('')
  const [label, write] = useState('')
  const [filter, search] = useState('')
  const [error, fail] = useState('')
  const candidates = index.all.filter((other) => !other.missing && !other.ambiguous && item.id !== other.id)
  const filtered = candidates.filter((other) =>
    lower([other.title, other.kind, other.group].join(' ')).includes(lower(filter)),
  )
  const other = candidates.find((a) => a.id === target)
  function submit() {
    if (!other) return
    try {
      if (repair)
        commit(
          reconnect(world, item.id, other),
          'Reconnected ' + item.title + ' to ' + other.title,
          other.id,
          'Before reconnecting world links',
        )
      else
        commit(addRelationship(world, item, label, other), 'Linked ' + item.title + ' to ' + other.title, item.id)
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <Modal title={repair ? 'Reconnect subject' : 'Add relationship'} close={close}>
      <form
        className="ml-stack wg-form"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <strong>{item.title}</strong>
        {repair ? (
          <p>Choose a replacement for this unavailable subject. Its notes and manual relationships will follow.</p>
        ) : (
          <label>
            Relationship
            <input
              required
              autoFocus
              maxLength={72}
              value={label}
              aria-label="Relationship"
              list="wg-relationships"
              onChange={(e) => write(e.target.value)}
              placeholder="Lives in, requires, unlocks…"
            />
            <datalist id="wg-relationships">
              {directions.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </datalist>
          </label>
        )}
        {candidates.length > 12 && (
          <input
            type="search"
            aria-label="Filter subjects"
            value={filter}
            onChange={(e) => {
              search(e.target.value)
              select('')
            }}
            placeholder="Filter subjects…"
          />
        )}
        <label>
          {repair ? 'Replacement' : 'Related subject'}
          <select
            required
            aria-label={repair ? 'Replacement' : 'Related subject'}
            value={target}
            onChange={(e) => {
              select(e.target.value)
              fail('')
            }}
          >
            <option value="">{filtered.length ? 'Choose a subject' : 'No matches'}</option>
            {filtered.map((o) => (
              <option value={o.id} key={o.id}>
                {o.title} · {o.group || o.kind}
              </option>
            ))}
          </select>
        </label>
        {other && (
          <div className="wg-preview">
            <Thumbnail item={other} index={index} />
            <span>
              {other.title}
              <small>{other.summary.slice(0, 180)}</small>
            </span>
          </div>
        )}
        {error && <p role="alert">{error}</p>}
        <div className="ml-actions">
          <button className="ml-btn" type="button" onClick={close}>
            Cancel
          </button>
          <button className="ml-btn primary" disabled={!other || (!repair && !label.trim())}>
            {repair ? 'Reconnect' : 'Save relationship'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
type Props = PanelProps & {
  inspectCheck: (id: string) => void
  openTool: (id: string) => void
  openExperiment: (id: string) => void
}
export function WorldGuide({
  project,
  update,
  navigate,
  jump,
  ask,
  inspectCheck,
  openTool,
  openExperiment,
}: Props) {
  const [start, trace] = useState('')
  function openSource(subject: Item) {
    trace('')
    const destination = subject.destination
    if (destination?.kind === 'check') inspectCheck(destination.id)
    else if (destination?.kind === 'tool') openTool(destination.id)
    else if (destination?.kind === 'experiment') openExperiment(destination.id)
    else if (subject.open) navigate(...subject.open)
  }
  const index = useMemo(() => worldIndex(project), [project])
  const world = project.world || emptyWorld
  const [filter, search] = useState('')
  const [category, group] = useState('')
  const [chosen, pick] = useState('')
  const [dialog, show] = useState<{ action: Action; id?: string }>()
  const [count, limit] = useState(60)
  const detail = useRef<HTMLElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const matches = useMemo(() => {
    const phrase = lower(filter)
    return index.all.filter(
      (a) =>
        (!category ||
          (category === 'missing' ? a.missing : category === 'notes' ? a.note : category === a.kind)) &&
        (!phrase || lower([a.title, a.kind, a.summary, a.group, a.note?.body].join(' ')).includes(phrase)),
    )
  }, [index, category, filter])
  const item = matches.find((a) => a.id === chosen) || matches[0]
  const edges = index.edges
    .filter((e) => e.from === item?.id || e.to === item?.id)
    .sort((a, b) => Number(a.custom === undefined) - Number(b.custom === undefined))
  const picture = item && (index.covers.get(item.id) || item.picture)
  const open = dialog?.id ? index.items.get(dialog.id) : undefined
  const visit = (id: string, reset = true) => {
    if (reset) {
      search('')
      group('')
      limit(Math.max(60, index.all.findIndex((n) => n.id === id) + 1))
    }
    pick(id)
    requestAnimationFrame(() => {
      detail.current?.focus({ preventScroll: true })
      const page = detail.current?.closest('.gd-scroll')
      if (page && detail.current) {
        const bounds = detail.current.getBoundingClientRect()
        if (
          bounds.top < page.getBoundingClientRect().top ||
          bounds.top > page.getBoundingClientRect().bottom - 140
        )
          detail.current.scrollIntoView({ block: 'start' })
        else detail.current.closest('.gd-scroll')?.scrollTo({ top: 0 })
      }
      const button = list.current?.querySelector('button[aria-pressed="true"]')
      if (button instanceof HTMLElement && list.current) {
        const box = list.current.getBoundingClientRect(),
          row = button.getBoundingClientRect()
        if (row.bottom > box.bottom || row.top < box.top) list.current.scrollTop += row.top - box.top
      }
    })
  }
  useEffect(() => {
    const openTrace = jump?.id.startsWith('world/trace/')
    if (jump?.id.startsWith('world/')) {
      const id = jump.id.slice(openTrace ? 12 : 6)
      visit(id)
      trace(openTrace ? id : '')
    }
  }, [jump])
  const origin = index.items.get(start)
  const props: DialogProps = {
    item: open,
    world,
    index,
    close: () => show(undefined),
    commit: (next, reason, focus, before) => {
      update({ world: next.notes.length || next.links.length ? next : undefined }, reason, before)
      show(undefined)
      visit(focus || '')
    },
  }
  function discuss() {
    const list = edges
      .slice(0, 12)
      .map((e) => [index.items.get(e.from)?.title, e.label, index.items.get(e.to)?.title].join(' → '))
    const request = [
      'Develop “' + item.title + '” in ' + project.name + '. How could this affect what the player does?',
      item.summary.slice(0, 500),
      item.note?.body.slice(0, 1400),
      ...list,
    ]
      .filter(Boolean)
      .join('\n')
    ask(request.slice(0, 3900))
  }
  return (
    <div className="wg-guide">
      <header>
        <div>
          <h2>World guide</h2>
          <small>
            {index.all.length} subjects · {index.edges.length} connections
          </small>
        </div>
        <button className="gd-fill" onClick={() => show({ action: 'add' })}>
          <Plus />
          New entry
        </button>
      </header>
      <p>Explore the people, places and rules behind your game. Follow a connection or add your own.</p>
      {!!index.missing.length && (
        <button
          className="wg-missing"
          onClick={() => {
            search('')
            group('missing')
            pick('')
          }}
        >
          <BadgeAlert />
          {index.missing.length} unavailable {index.missing.length === 1 ? 'subject' : 'subjects'} · Review links
        </button>
      )}
      {!index.all.length ? (
        <div className="wg-empty">
          <Globe2 />
          <strong>Who lives here?</strong>
          <p>
            Start with a character or a place. Canvas items, decisions, storyboards and game data will appear as
            you add them.
          </p>
        </div>
      ) : (
        <>
          <div className="wg-filters">
            <label>
              <Search />
              <input
                type="search"
                aria-label="Search world guide"
                value={filter}
                placeholder="Search this world…"
                onChange={(e) => {
                  search(e.target.value)
                  pick('')
                  limit(60)
                  list.current?.scrollTo({ top: 0 })
                }}
              />
            </label>
            <select
              aria-label="World category"
              value={category}
              onChange={(e) => {
                group(e.target.value)
                pick('')
                limit(60)
                list.current?.scrollTo({ top: 0 })
              }}
            >
              <option value="">All subjects</option>
              <option value="notes">With notes</option>
              {!!index.missing.length && <option value="missing">Unavailable</option>}
              {[...new Set(index.all.filter((a) => !a.missing).map((a) => a.kind))].sort().map((kind) => (
                <option key={kind}>{kind}</option>
              ))}
            </select>
          </div>
          {item ? (
            <div className="wg-grid">
              <div ref={list} className="wg-list" aria-label="World subjects">
                {matches.slice(0, count).map((a) => (
                  <button key={a.id} aria-pressed={a === item} onClick={() => visit(a.id, false)}>
                    <Thumbnail item={a} index={index} />
                    <span>
                      {a.title}
                      <small>{a.missing ? 'Unavailable' : a.group || a.kind}</small>
                    </span>
                  </button>
                ))}
                {count < matches.length && (
                  <button onClick={() => limit((n) => n + 60)}>Show more · {matches.length - count} left</button>
                )}
              </div>
              <article tabIndex={-1} className="wg-detail" ref={detail}>
                {picture && <img className="wg-cover" alt={item.title} src={asset(picture)} />}
                <div className="wg-about">
                  <small>
                    {item.kind}
                    {item.group ? ' · ' + item.group : ''}
                  </small>
                  <h2>{item.title}</h2>
                  {item.summary && <p className="wg-copy">{item.summary}</p>}
                  {item.note?.body && <p className="wg-lore">{item.note.body}</p>}
                  <div className="wg-actions">
                    {item.missing && (
                      <button className="gd-outline" onClick={() => show({ action: 'repair', id: item.id })}>
                        <Link2 />
                        Reconnect subject
                      </button>
                    )}
                    {item.open && (
                      <button className="gd-outline" onClick={() => navigate(...item.open!)}>
                        {item.kind === 'Production task' ? 'Open task' : labels[item.open[0]]}
                        <ArrowUpRight />
                      </button>
                    )}
                    {item.destination && (
                      <button className="gd-outline" onClick={() => openSource(item)}>
                        Open {item.destination.kind}
                        <ArrowUpRight />
                      </button>
                    )}
                    {!!edges.length && (
                      <button className="gd-outline" onClick={() => trace(item.id)}>
                        <Waypoints /> Trace connections
                      </button>
                    )}
                    {!item.ambiguous && (!item.missing || item.note) && (
                      <button className="gd-outline" onClick={() => show({ action: 'note', id: item.id })}>
                        <Pencil />
                        {own(item.id) ? 'Edit entry' : item.note ? 'Edit note' : 'Add note'}
                      </button>
                    )}
                    {!item.missing && (
                      <button onClick={discuss}>
                        <Sparkles />
                        Discuss in Codex
                      </button>
                    )}
                  </div>
                  {item.ambiguous && (
                    <small>Add a unique name or ID in the editor before attaching notes or relationships.</small>
                  )}
                </div>
                <section>
                  <div className="wg-edges">
                    <h3>Connections</h3>
                    {!item.missing && !item.ambiguous && index.all.length > 1 && (
                      <button onClick={() => show({ action: 'link', id: item.id })}>
                        <Plus />
                        Add relationship
                      </button>
                    )}
                  </div>
                  {!edges.length && (
                    <small>Connect this subject to another entry, scene or design decision.</small>
                  )}
                  {edges.map((edge, i) => {
                    const forward = edge.from === item.id
                    const other = index.items.get(forward ? edge.to : edge.from)!
                    return (
                      <div className="wg-edge" key={i}>
                        <button onClick={() => visit(other.id)}>
                          <Thumbnail item={other} index={index} />
                          <span>
                            {forward ? (
                              <>
                                <small>{edge.label}</small>
                                {other.title}
                              </>
                            ) : (
                              <>
                                {other.title}
                                <small>
                                  {edge.label} → {item.title}
                                </small>
                              </>
                            )}
                          </span>
                          <ArrowRight />
                        </button>
                        {edge.custom !== undefined && (
                          <button
                            aria-label={'Remove relationship with ' + other.title}
                            onClick={() => {
                              if (window.confirm('Remove this relationship?'))
                                props.commit(
                                  { ...world, links: world.links.filter((_, n) => n !== edge.custom) },
                                  'Removed relationship with ' + other.title,
                                  item.id,
                                )
                            }}
                          >
                            <Unlink2 />
                          </button>
                        )}
                      </div>
                    )
                  })}
                </section>
              </article>
            </div>
          ) : (
            <p>No matches. Try a different category or a shorter name.</p>
          )}
        </>
      )}
      {origin &&
        createPortal(
          <TraceView
            index={index}
            origin={origin}
            close={() => trace('')}
            visit={(id) => {
              trace('')
              visit(id)
            }}
            open={openSource}
            ask={(text) => {
              trace('')
              ask(text)
            }}
          />,
          document.body,
        )}
      {(dialog?.action === 'add' || (dialog?.action === 'note' && open)) && <NoteForm {...props} />}
      {open && (dialog?.action === 'link' || dialog?.action === 'repair') && (
        <LinkForm {...props} item={open} repair={dialog.action === 'repair'} />
      )}
    </div>
  )
}
