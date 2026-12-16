import { playerLook } from '../engine/presentation'
import { useMemo, useState } from 'react'
import { ArrowRight, History, Play, Square, ShieldCheck } from 'lucide-react'
import { describeChange } from '../book/continuity'
import { mission } from '../director/types'
import { currentGame, gameLabel } from '../model'
import type { Project } from '../types'
import { Modal } from '../ui'
import type { Backup } from './archive'
import type { Checkpoint } from './types'
import { stable } from './recovery'
import './history.css'

export async function playableHTML(p: Project) {
  const game = currentGame(p)
  if (p.concept) throw Error('This version has no game to play yet.')
  return game
    ? (await import('../engine/cartridge')).cartridgeHTML(game, playerLook(p))
    : (await import('../engine')).gameHTML({ ...p.game, waypoints: mission(p.beats, p.game) }, playerLook(p))
}

export type Version = Omit<Checkpoint, 'id'> &
  ({ id: string; project?: undefined } | { id?: undefined; project: Project })
export type Match = { id: string; name: string; archived?: boolean }

function amount(n: number, noun: string) {
  return n + ' ' + noun + (n === 1 ? '' : 's')
}

function summary(p: Project) {
  const game = currentGame(p)
  const count =
    (game?.systems?.length || 0) +
    (p.cartridges?.filter((c) => c.kind === 'tool').length || 0) +
    (game || p.concept ? 0 : p.tools.length + 1)
  return (
    <div className="vh-summary">
      <strong>{p.name}</strong>
      <span>{game && game.title !== p.name ? game.title : gameLabel(p)}</span>
      <small>
        {amount(p.cards.length, 'card')} · {amount(p.sections.length, 'section')} ·{' '}
        {amount(p.beats.length, 'beat')}
      </small>
      <small>
        {amount(count, 'tool')} · {amount(p.playtests?.length || 0, 'check')} ·{' '}
        {amount(p.messages.length, 'message')}
      </small>
    </div>
  )
}

export function ReviewImport({
  backup,
  match,
  accept,
  open,
  close,
}: {
  backup: Backup
  match?: Match
  accept: (name: string) => void
  open: () => void
  close: () => void
}) {
  const { project, versions } = backup
  const [name, rename] = useState(match ? project.name.slice(0, 89) + ' · Import' : project.name)
  return (
    <Modal title="Review import" close={close}>
      <div className="ml-stack vh-review">
        {summary(project)}
        {!!versions.length && (
          <details>
            <summary>
              <ShieldCheck size={17} /> Verified backup · {versions.length} saved{' '}
              {versions.length === 1 ? 'version' : 'versions'}
            </summary>
            <ul>
              {versions.map((v) => (
                <li key={v.time + '-' + v.label}>
                  {v.label} · {new Date(v.time).toLocaleString()}
                </li>
              ))}
            </ul>
          </details>
        )}
        {match ? (
          <>
            <p>
              A matching project, <b>{match.name}</b>, is {match.archived ? 'archived' : 'already in your library'}
              . Open it to keep working there. Importing separately leaves it untouched.
            </p>
            <button className="ml-btn primary" onClick={open}>
              {match.archived ? 'Restore existing project' : 'Open existing project'}
            </button>
            <label>
              New project name
              <input maxLength={100} value={name} onChange={(e) => rename(e.target.value)} />
            </label>
          </>
        ) : (
          <p>Import the current project and its history into one workspace. Your other projects stay unchanged.</p>
        )}
        <div className="ml-actions">
          <button className="ml-btn" onClick={close}>
            Cancel
          </button>
          <button
            className={'ml-btn' + (match ? '' : ' primary')}
            disabled={!name.trim() || (!!match && match.name.trim().toLowerCase() === name.trim().toLowerCase())}
            onClick={() => accept(name.trim())}
          >
            {match ? 'Import separately' : 'Import project'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function difference(a: Project, b: Project) {
  const details = describeChange(a, b) || []
  if (a.name !== b.name) details.unshift('Project name · ' + a.name + ' → ' + b.name)
  if (a.description !== b.description) details.push('Changed the project brief')
  if (
    a.cover !== b.cover ||
    a.board !== b.board ||
    a.accent !== b.accent ||
    a.font !== b.font ||
    a.theme !== b.theme ||
    a.backdrop !== b.backdrop ||
    a.coverFocus?.x !== b.coverFocus?.x ||
    a.coverFocus?.y !== b.coverFocus?.y
  )
    details.push('Changed the cover or studio theme')
  if (a.activeGameId !== b.activeGameId || a.concept !== b.concept || a.game.kind !== b.game.kind)
    details.unshift(gameLabel(a) + ' → ' + gameLabel(b))
  for (const [key, label] of [
    ['cards', 'Canvas cards'],
    ['links', 'Canvas connections'],
    ['beats', 'Storyboard'],
    ['references', 'Art references'],
    ['playtests', 'Playtest checks'],
    ['tasks', 'Production plan'],
    ['toolBindings', 'Tool connections'],
    ['tools', 'Built-in tools'],
    ['messages', 'Conversation'],
  ] as const) {
    const left = a[key] || [],
      right = b[key] || []
    if (left.length !== right.length) details.push(label + ' · ' + left.length + ' → ' + right.length)
    else if (stable(left) !== stable(right)) details.push('Updated ' + label.toLowerCase())
  }
  if (stable(a.game.level ?? null) !== stable(b.game.level ?? null)) details.push('Changed the template level')
  if (stable(a.players || []) !== stable(b.players || [])) details.push('Changed the exported player')
  if (stable(a.toolLayout ?? {}) !== stable(b.toolLayout ?? {})) details.push('Changed the project tools sidebar')
  if (stable(a.gamePalette || {}) !== stable(b.gamePalette || {})) details.push('Changed the game palette')
  if (stable(a.mediaLibrary ?? {}) !== stable(b.mediaLibrary ?? {}))
    details.push('Updated the model and sound library')
  if (a.artNotes !== b.artNotes) details.push('Changed art direction')
  const tools = b.cartridges || []
  for (const entry of a.cartridges || [])
    if (!tools.find((c) => c.id === entry.id)) details.push('Removed ' + entry.kind + ' · ' + entry.title)
  return details
}

function Comparison({ current, snapshot }: { current: Project; snapshot: Project }) {
  const [html, show] = useState(''),
    [busy, setBusy] = useState(false),
    [error, fail] = useState('')
  const details = useMemo(() => difference(current, snapshot), [current, snapshot])
  async function play() {
    if (html) {
      show('')
      return
    }
    setBusy(true)
    fail('')
    try {
      show(await playableHTML(snapshot))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <>
      <div className="vh-columns">
        <div>
          <b>Current</b>
          {summary(current)}
        </div>
        <ArrowRight size={16} />
        <div>
          <b>Selected version</b>
          {summary(snapshot)}
        </div>
      </div>
      {!snapshot.concept && (
        <button className="ml-btn vh-play" disabled={busy} onClick={play}>
          {html ? (
            <>
              <Square /> Stop preview
            </>
          ) : (
            <>
              <Play />
              {busy ? 'Preparing game…' : 'Play saved version'}
            </>
          )}
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {html && <iframe title="Saved game preview" className="vh-player" sandbox="allow-scripts" srcDoc={html} />}
      <div>
        <strong>What restoring would change</strong>
        {details.length ? (
          <ul>
            {details.map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        ) : (
          <p>No major differences in game settings or project content detected.</p>
        )}
        <small>
          This summary highlights changes. Restore replaces the whole project and saves your current work in
          history.
        </small>
      </div>
      {!!snapshot.sections.length && (
        <details>
          <summary>Read saved design decisions</summary>
          {snapshot.sections.map((s) => (
            <section key={s.id}>
              <strong>{s.title}</strong> · {s.locked ? 'Locked' : s.status}
              <p>{s.body}</p>
            </section>
          ))}
        </details>
      )}
      {!!snapshot.beats.length && (
        <details>
          <summary>Review saved storyboard</summary>
          {snapshot.beats.map((s) => (
            <section key={s.id}>
              <strong>{s.title}</strong>
              <p>{s.notes}</p>
            </section>
          ))}
        </details>
      )}
    </>
  )
}

// Only fetch the snapshot when the user explicitly inspects this entry.
// Loading a version must never advance the current workspace revision.
export function Compare({
  current,
  version,
  load,
  restore,
  ready,
}: {
  current: Project
  version: Version
  load: () => Promise<Project>
  restore: () => Promise<void>
  ready: boolean
}) {
  const [opened, open] = useState(false),
    [snapshot, select] = useState<Project>(),
    [error, fail] = useState(''),
    [busy, setBusy] = useState(false)
  async function inspect() {
    open(true)
    fail('')
    setBusy(true)
    try {
      select(await load())
    } catch (e) {
      fail((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  function close() {
    select(undefined)
    open(false)
  }
  return (
    <>
      <button className="ml-btn" disabled={busy} onClick={inspect}>
        Compare
      </button>
      {opened && (
        <Modal title="Compare version" wide close={close}>
          <div className="ml-stack vh-review">
            <div>
              <History size={16} /> <strong>{version.label}</strong> · {new Date(version.time).toLocaleString()}
            </div>
            {busy && <p role="status">Reading saved version…</p>}
            {error && <p role="alert">{error}</p>}
            {snapshot && <Comparison current={current} snapshot={snapshot} />}
            <div className="ml-actions">
              <button className="ml-btn" onClick={close}>
                Back to history
              </button>
              <button disabled={!snapshot || !ready || busy} onClick={restore} className="ml-btn primary">
                Restore version
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  )
}
