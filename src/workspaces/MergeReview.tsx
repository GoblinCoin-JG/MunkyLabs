import { createContext, useContext, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Check, GitMerge, RefreshCw } from 'lucide-react'
import { Modal } from '../ui'
import { describeChange, impact } from '../book/continuity'
import type { Project } from '../types'
import { spreadNotes } from './mergeNotes'

import { projectMerge, type Side, type Choices, type Difference } from './merge'
import { compareValues, type FieldView } from './mergeDetails'
import { playableHTML } from './History'
import './merge.css'

type SavedView = { project: Project; workspace: { revision: string; updated: number } }
type Review = {
  tab: Project
  browser: boolean
  existing?: Set<string>
  disk: SavedView
  plan: ReturnType<typeof projectMerge>
  tabDetails: string[]
  savedDetails: string[]
}
type Props = {
  project: Project
  inspect: () => Promise<{ base?: Project; disk: SavedView; browser?: boolean }>
  publish: (revision: string, choices: Choices, separate?: string[]) => Promise<void>
  close: () => void
}

const sides: Side[] = ['tab', 'disk']
const savedLabel = createContext('On disk')
function useLabel() {
  const saved = useContext(savedLabel)
  return (s: Side) => (s === 'tab' ? 'This tab' : saved)
}
function Field({ item, other }: { item: FieldView; other: FieldView }) {
  if (item.picture) return <img loading="lazy" src={item.picture} alt="Project artwork" />
  const value = item.text
  const against = other.text
  let start = 0,
    end = 0
  if (value !== against && (value.length > 90 || against.length > 90)) {
    while (start < value.length && value[start] === against[start]) start++
    while (
      end < Math.min(value.length, against.length) - start &&
      value[value.length - 1 - end] === against[against.length - 1 - end]
    )
      end++
  }
  return (
    <span>
      {item.color && <i aria-hidden style={{ background: item.color }} />}
      {start || end ? (
        <>
          {value.slice(0, start)}
          <mark>{value.slice(start, value.length - end) || '…'}</mark>
          {value.slice(value.length - end)}
        </>
      ) : (
        value
      )}
    </span>
  )
}

function ChangedFields({ row }: { row: Difference }) {
  const label = useLabel()
  const { fields, more } = useMemo(() => compareValues(row), [row])
  return (
    <div className="wm-fields">
      {fields.map((field, i) => (
        <div key={i}>
          <b>{field.name}</b>
          {sides.map((side) => (
            <div key={side}>
              <small>{label(side)}</small>
              <Field item={field[side]} other={field[side === 'disk' ? 'tab' : 'disk']} />
            </div>
          ))}
        </div>
      ))}
      {more && (
        <small>
          Showing the first {fields.length} changes. Both complete versions will be in Project history.
        </small>
      )}
    </div>
  )
}

function More({ row }: { row: Difference }) {
  const [open, toggle] = useState(row.tab === row.disk)
  return (
    <details className="wm-more" open={open} onToggle={(e) => toggle(e.currentTarget.open)}>
      <summary>Compare fields</summary>
      {open && <ChangedFields row={row} />}
    </details>
  )
}

function PlayVersions({ tab, disk, next }: { tab: Project; disk: Project; next?: Project }) {
  const label = useLabel()
  const [preview, show] = useState<{ html: string; side: string }>()
  const [preparing, prepare] = useState<string>()
  const [error, report] = useState('')
  const versions = [
    { side: 'This tab', project: tab },
    { side: label('disk'), project: disk },
    { side: 'Combined game', project: next },
  ]
  async function play(side: string, project: Project) {
    show(undefined)
    report('')
    if (preview?.side === side) return
    prepare(side)
    try {
      show({ side, html: await playableHTML(project) })
    } catch (e) {
      report((e as Error).message)
    } finally {
      prepare(undefined)
    }
  }
  return (
    <div className="wm-play">
      <div>
        {versions.map(({ side, project }) => {
          if (!project || project.concept) return null
          return (
            <button
              type="button"
              key={side}
              className="ml-btn"
              onClick={() => play(side, project)}
              disabled={!!preparing}
            >
              {preview?.side === side ? 'Stop preview' : preparing === side ? 'Preparing game…' : 'Play · ' + side}
            </button>
          )
        })}
      </div>
      {preview && (
        <iframe
          key={preview.side}
          title={'Preview · ' + preview.side}
          className="vh-player"
          sandbox="allow-scripts"
          srcDoc={preview.html}
        />
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  )
}
function Editor({
  review,
  project,
  refresh,
  close,
  publish,
}: Pick<Props, 'project' | 'close' | 'publish'> & { review: Review; refresh: () => void }) {
  const { tab, disk, plan, browser, existing } = review
  const [separate, spread] = useState(true)
  const label = useLabel()
  const [choices, choose] = useState<Choices>(plan.initial)
  const [error, report] = useState('')
  const [busy, save] = useState(false)
  const [all, expand] = useState(false)
  const manual = plan.differences.filter((d) => !d.suggested)
  const independent = plan.differences.filter((d) => d.suggested)
  const unresolved = manual.filter((d) => !choices[d.key]).length
  const stale = project !== tab
  const result = useMemo(() => {
    if (unresolved || stale) return
    try {
      const next = plan.assemble(choices, Date.now())
      const notes = new Set(
        [...impact(tab, next), ...impact(disk.project, next)].map(
          (i) => i.kind + ' · ' + i.name + ' · ' + i.detail,
        ),
      )
      const additions = new Set(next.cards.filter((c) => existing && !existing.has(c.id)).map((c) => c.id))
      const { moves } = spreadNotes(next.cards, tab.cards, disk.project.cards, additions)
      return { notes: [...notes], next, moves }
    } catch (e) {
      return {
        error:
          'These choices cannot be saved together. Check connected items and project limits, or select all from one side. ' +
          (e as Error).message,
      }
    }
  }, [choices, stale, unresolved, plan, disk, tab, existing])
  async function combine() {
    if (busy || stale || !result?.notes) return
    save(true)
    try {
      const cards =
        separate && result.moves?.length
          ? [...new Set(result.moves.flatMap((m) => [m.note.id, m.anchor.id]))]
          : undefined
      await publish(disk.workspace.revision, choices, cards)
    } catch (e) {
      report((e as Error).message)
      save(false)
    }
  }
  function render(row: Difference) {
    return (
      <div className="wm-pair" key={row.key} role="group" aria-label={row.title}>
        <div>
          <b>{row.title}</b>
          <small>
            {row.suggested ? 'Changed · ' + label(row.suggested) : choices[row.key] ? 'Choice made' : 'Choose one'}
          </small>
        </div>
        {sides.map((side) => (
          <button
            type="button"
            key={side}
            aria-pressed={choices[row.key] === side}
            aria-label={label(side) + ' · ' + row.title}
            onClick={() => choose({ ...choices, [row.key]: side })}
          >
            <b>
              {label(side)}
              {choices[row.key] === side && <Check />}
            </b>
            <span>{row[side]}</span>
            {row.key === 'group/concept' &&
              (side === 'tab' ? review.tabDetails : review.savedDetails).map((s, i) => <small key={i}>{s}</small>)}
          </button>
        ))}
        {(row.tab === row.disk ||
          (typeof row.values.tab === 'object' && typeof row.values.disk === 'object') ||
          row.tab.includes('…') ||
          row.disk.includes('…')) && <More row={row} />}
      </div>
    )
  }
  return (
    <Modal title="Combine workspace edits" wide close={busy ? undefined : close}>
      <div className="wm-root">
        <div className="wm-summary">
          <GitMerge />
          <div>
            <b>{tab.name}</b>
            <p>
              The saved project changed in another window. Keep the changes you want in one project. Both original
              versions will be available in Project history.
            </p>
            <small>
              {browser
                ? 'Review the version saved in this browser.'
                : 'Disk version saved ' + new Date(disk.workspace.updated).toLocaleString()}
            </small>
          </div>
        </div>
        <fieldset disabled={busy || stale || !!error}>
          <div className="wm-tools">
            <b>
              {unresolved
                ? unresolved + ' to choose'
                : plan.differences.length
                  ? 'Choices ready'
                  : 'No content differences'}
            </b>
            <button className="ml-link" onClick={() => choose(plan.initial)}>
              Reset choices
            </button>
            {sides.map((side) => (
              <button
                className="ml-link"
                key={side}
                onClick={() => choose(Object.fromEntries(plan.differences.map((d) => [d.key, side])))}
              >
                {side === 'tab'
                  ? 'Select all from this tab'
                  : browser
                    ? 'Select all from browser'
                    : 'Select all from disk'}
              </button>
            ))}
          </div>
          {manual.length > 0 && <p>Both versions changed these items. Choose which version of each to keep.</p>}
          {manual.map(render)}
          {independent.length > 0 && (
            <div className="wm-independent">
              <button className="ml-link" aria-expanded={all} onClick={() => expand(!all)}>
                {all ? 'Hide' : 'Review'} {independent.length} independent{' '}
                {independent.length === 1 ? 'change' : 'changes'}
              </button>
              {!all && (
                <small>
                  {independent
                    .slice(0, 6)
                    .map((d) => d.title + ' · ' + label(choices[d.key]))
                    .join('   /   ')}
                  {independent.length > 6 ? ' …' : ''}
                </small>
              )}
              {all && independent.map(render)}
            </div>
          )}
          {plan.differences.some((d) => /^(group\/(concept|players)$|data\/|control\/)/.test(d.key)) && (
            <PlayVersions key={JSON.stringify(choices)} tab={tab} disk={disk.project} next={result?.next} />
          )}
          {!!result?.moves?.length && (
            <div className="wm-separate">
              <label>
                <input type="checkbox" checked={separate} onChange={(e) => spread(e.target.checked)} />
                Separate new notes in the same spot
              </label>
              <small>
                {separate ? 'Only the combined canvas changes.' : 'The notes will stay on top of each other.'}
              </small>
              {result.moves.slice(0, 5).map(({ note, anchor, to }) => (
                <small key={note.id}>
                  <strong>{note.title || 'New note'}</strong>{' '}
                  {separate
                    ? 'moves to ' + Math.round(to.x) + ', ' + Math.round(to.y) + ' beside '
                    : 'shares a spot with '}
                  {anchor.title || 'another note'}
                </small>
              ))}
              {result.moves.length > 5 && <small>{result.moves.length - 5} more overlaps</small>}
            </div>
          )}
          {result?.error && <p role="alert">{result.error}</p>}
          {!!result?.notes?.length && (
            <details open className="wm-issues">
              <summary>Connected items to review ({result.notes.length})</summary>
              <ul>
                {result.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            </details>
          )}
        </fieldset>
        {(stale || error) && (
          <p role="alert">{stale ? 'Your edits changed during this review. Read both versions again.' : error}</p>
        )}
        <div className="wm-buttons">
          <button disabled={busy} className="ml-btn" onClick={close}>
            <ArrowLeft />
            Back to files
          </button>
          <button className="ml-btn" disabled={busy} onClick={refresh}>
            <RefreshCw />
            Refresh comparison
          </button>
          <button
            className="ml-btn primary"
            disabled={busy || !!error || stale || !result?.notes}
            onClick={combine}
          >
            <Check />
            {busy ? 'Combining…' : 'Save combined project'}
          </button>
        </div>
      </div>
    </Modal>
  )
}
export function MergeReview({ inspect, project, close, publish }: Props) {
  const [review, set] = useState<Review>()
  const [problem, warn] = useState('')
  const [attempt, read] = useState(0)
  function refresh() {
    set(undefined)
    warn('')
    read((n) => n + 1)
  }
  useEffect(() => {
    let live = true
    inspect()
      .then(({ base, disk, browser = false }) => {
        if (!live) return
        set({
          tab: project,
          disk,
          browser,
          existing: base ? new Set(base.cards.map((c) => c.id)) : undefined,
          plan: projectMerge(project, disk.project, base),
          tabDetails: base ? describeChange(base, project) || [] : [],
          savedDetails: base ? describeChange(base, disk.project) || [] : [],
        })
      })
      .catch((e) => {
        if (live) warn((e as Error).message)
      })
    return () => {
      live = false
    }
  }, [attempt])
  if (review)
    return (
      <savedLabel.Provider value={review.browser ? 'In browser' : 'On disk'}>
        <Editor review={review} project={project} publish={publish} close={close} refresh={refresh} />
      </savedLabel.Provider>
    )
  return (
    <Modal title="Combine workspace edits" close={close}>
      {problem ? (
        <>
          <p role="alert">{problem}</p>
          <button className="ml-btn" onClick={refresh}>
            Refresh comparison
          </button>
        </>
      ) : (
        <p role="status">Comparing this tab with the latest saved version…</p>
      )}
    </Modal>
  )
}
