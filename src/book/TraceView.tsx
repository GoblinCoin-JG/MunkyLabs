import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, ArrowLeft, ArrowUpRight, Search, Sparkles, Waypoints } from 'lucide-react'
import { Modal } from '../ui'
import { trace, describePath, type Direction } from './trace'
import type { WorldIndex, Item } from './world'
import './trace.css'

type Props = {
  index: WorldIndex
  origin: Item
  visit: (id: string) => void
  open: (item: Item) => void
  ask: (text: string) => void
  close: () => void
}

const contains = (item: Item, term: string) =>
  [item.title, item.kind, item.group, item.summary].join(' ').toLowerCase().includes(term)
export function TraceView({ index, origin, close, visit, open, ask }: Props) {
  const [source, set] = useState(origin)
  const [direction, follow] = useState<Direction>('both')
  const [custom, include] = useState(true)
  const [category, group] = useState('')
  const [query, search] = useState('')
  const [id, pick] = useState('')
  const [limit, more] = useState(80)
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const current = index.items.get(source.id) || origin
  const { results, path } = useMemo(
    () => trace(index, current.id, direction, custom),
    [index, current.id, direction, custom],
  )
  const kinds = [...new Set(results.map(({ item }) => item.kind))].sort()
  const matches = results.filter(
    ({ item }) => (!category || category === item.kind) && contains(item, query.trim().toLowerCase()),
  )
  const choice = matches.find(({ item }) => item.id === id) || matches[0]
  const target = choice?.item
  const steps = target ? path(target.id) : []
  function reset() {
    search('')
    group('')
    pick('')
    more(80)
    list.current?.scrollTo({ top: 0 })
  }
  function pivot(next: Item) {
    set(next)
    reset()
    follow('both')
    panel.current?.closest('dialog')?.scrollTo({ top: 0 })
  }
  useEffect(() => {
    panel.current?.scrollTo({ top: 0 })
  }, [target?.id, source])
  useEffect(() => {
    list.current?.scrollTo({ top: 0 })
    more(80)
  }, [query, category])
  function node(item: Item, first = false) {
    return (
      <button type="button" className={'trc-node' + (first ? ' trc-first' : '')} onClick={() => visit(item.id)}>
        <span>
          <small>
            {item.kind}
            {item.group ? ' · ' + item.group : ''}
          </small>
          <b>{item.title}</b>
        </span>
        <ArrowUpRight />
      </button>
    )
  }
  return (
    <Modal title="Trace connections" wide close={close}>
      <div className="trc-root">
        <div className="trc-title">
          <Waypoints />
          <span>
            <small>Starting from</small>
            <b>{current.title}</b>
          </span>
          {origin.id !== current.id && (
            <button className="ml-link" onClick={() => pivot(origin)}>
              <ArrowLeft />
              Back to start
            </button>
          )}
        </div>
        <div className="trc-settings">
          <label>
            Follow links
            <select
              value={direction}
              onChange={(e) => {
                follow(e.currentTarget.value as Direction)
                reset()
              }}
            >
              <option value="both">Either way</option>
              <option value="incoming">Incoming</option>
              <option value="outgoing">Outgoing</option>
            </select>
          </label>
          <label>
            Subject type
            <select
              value={category}
              onChange={(e) => {
                pick('')
                group(e.target.value)
              }}
            >
              <option value="">All subjects</option>
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            <input
              type="checkbox"
              checked={custom}
              onChange={(e) => {
                include(e.target.checked)
                reset()
              }}
            />
            Include author relationships
          </label>
        </div>
        <div className="trc-columns">
          <div className="trc-find">
            <label>
              <Search />
              <input
                type="search"
                value={query}
                aria-label="Find a connected subject"
                placeholder="Find a connected subject"
                onChange={(e) => {
                  pick('')
                  search(e.target.value)
                }}
              />
            </label>
            <small>
              {matches.length} of {results.length} reachable subjects
            </small>
            <div ref={list} className="trc-list">
              {matches.slice(0, limit).map(({ item, depth }) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={target?.id === item.id}
                  onClick={() => pick(item.id)}
                >
                  <span>
                    <b>{item.title}</b>
                    <small>
                      {item.kind}
                      {item.group ? ' · ' + item.group : ''}
                    </small>
                  </span>
                  <small>{depth === 1 ? 'Direct' : depth + ' links'}</small>
                </button>
              ))}
              {limit < matches.length && (
                <button type="button" onClick={() => more((n) => n + 80)}>
                  Show more
                </button>
              )}
            </div>
          </div>
          <div className="trc-steps">
            {target ? (
              <>
                <div className="trc-path" ref={panel} aria-label="Connection path">
                  {node(current, true)}
                  {steps.map(({ edge, to, source }) => (
                    <div key={to}>
                      <div className="trc-edge">
                        {edge.from === source ? (
                          <ArrowDown aria-label="From the subject above" />
                        ) : (
                          <ArrowUp aria-label="Toward the subject above" />
                        )}
                        <b>{edge.label}</b>
                        {edge.custom !== undefined && <small>Author relationship</small>}
                      </div>
                      {node(index.items.get(to)!)}
                    </div>
                  ))}
                  {target.summary && <p>{target.summary}</p>}
                </div>
                <div className="trc-buttons">
                  <button className="ml-btn" onClick={() => pivot(target)}>
                    <Waypoints />
                    Trace from here
                  </button>
                  {(target.open || target.destination) && (
                    <button className="ml-btn primary" onClick={() => open(target)}>
                      Open {target.kind.toLowerCase()} <ArrowUpRight />
                    </button>
                  )}
                  <button className="ml-link" onClick={() => ask(describePath(index, steps))}>
                    <Sparkles />
                    Discuss path in Codex
                  </button>
                </div>
              </>
            ) : (
              <div className="trc-empty">
                <Waypoints />
                <b>{results.length ? 'No subjects match' : 'No links in this direction'}</b>
                <p>
                  {results.length
                    ? 'Change the filters or search for a different subject.'
                    : 'Try either direction or add a relationship in the World guide.'}
                </p>
              </div>
            )}
          </div>
        </div>
        <p className="trc-note">
          One shortest path through saved links. Arrows show how each link is defined. Select any step to see its
          details in the World guide.
        </p>
      </div>
    </Modal>
  )
}
