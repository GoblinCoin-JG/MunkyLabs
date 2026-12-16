import { useMemo, useState, Fragment, useId } from 'react'
import { ArrowUpRight, Link2, Eye, PencilLine, CircleAlert, Wrench, Search } from 'lucide-react'
import type { Project } from '../types'
import type { GameSystem } from '../engine/cartridge/systems'
import { toolConnections, relatedTools } from './connections'
import './connections.css'

type ToolsProps = { project: Project; open: (id: string) => void }
export function ToolCatalog({ project, open }: ToolsProps) {
  const [filter, search] = useState('')
  const id = useId()
  const items = useMemo(
    () =>
      project.cartridges
        ?.filter((t) => t.kind === 'tool')
        .map((tool) => ({ tool, ...toolConnections(project, tool) })) || [],
    [project],
  )
  if (!items.length) return null
  const terms = filter.trim().toLocaleLowerCase().split(/\s+/)
  const filtered =
    items.length < 5
      ? items
      : items.filter(({ tool, state, access }) => {
          const text = [tool.title, tool.description, state, ...access].join(' ').toLocaleLowerCase()
          return terms.every((t) => text.includes(t))
        })
  return (
    <>
      {items.length >= 5 && (
        <label className="wc-search">
          <Search />
          <input
            type="search"
            aria-label="Filter custom tools"
            placeholder="Find a tool by name, purpose or connection"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          <span aria-live="polite">
            {filtered.length} / {items.length}
          </span>
        </label>
      )}
      <div className="ws-custom-list">
        {!filtered.length && <small>No matching tools. Try the name of a game editor.</small>}
        {filtered.map(({ tool, state, problem, revisit, access }) => {
          const Status = problem || revisit ? CircleAlert : state === 'Connected' ? Link2 : Wrench
          return (
            <button
              type="button"
              key={tool.id}
              aria-label={tool.title}
              aria-describedby={id + tool.id}
              className="wc-item"
              onClick={() => open(tool.id)}
            >
              <span className="wc-name">
                {tool.title}
                <ArrowUpRight />
              </span>
              <span id={id + tool.id} className="wc-content">
                <span className="wc-intent">{tool.description}</span>
                <span className={'wc-links' + (problem || revisit ? ' wc-issue' : '')}>
                  <strong>
                    <Status />
                    {state}
                  </strong>
                  {access.map((a) => (
                    <span key={a}>{a}</span>
                  ))}
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </>
  )
}

export function RelatedTools({
  project,
  open,
  system,
  dirty,
  temporary,
}: ToolsProps & { system: GameSystem; dirty: boolean; temporary: boolean }) {
  const items = useMemo(() => relatedTools(project, system.key), [project, system.key])
  if (!items.length) return null
  return (
    <div className="wc-related">
      <b>Connected tools</b>
      {items.map(({ tool, editable, revisit }) => {
        const Glyph = editable ? PencilLine : Eye
        const label = editable ? 'Can edit' : 'Read only'
        return (
          <button
            key={tool.id}
            className="ml-btn"
            disabled={dirty && temporary}
            aria-label={'Open tool · ' + tool.title}
            title={label + ' · ' + system.title}
            onClick={() => open(tool.id)}
          >
            <Glyph />
            {tool.title}
            <span>{label}</span>
            {revisit && <span>Check calculations</span>}
          </button>
        )
      })}
      {dirty && (
        <small>
          {temporary
            ? 'Apply or reset your draft before switching tools.'
            : 'These tools use saved values. Your draft will stay here.'}
        </small>
      )}
    </div>
  )
}

export function EditorLinks({ items, open }: { items: GameSystem[]; open?: (key: string) => void }) {
  return (
    <>
      {items.map(({ key, title }, i) => (
        <Fragment key={key}>
          {i > 0 ? ', ' : ''}
          {open ? (
            <button className="wc-inline" aria-label={'Open editor · ' + title} onClick={() => open(key)}>
              {title}
            </button>
          ) : (
            title
          )}
        </Fragment>
      ))}
    </>
  )
}
