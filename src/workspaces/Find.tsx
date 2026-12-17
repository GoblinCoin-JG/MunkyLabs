import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowUpRight,
  BookOpen,
  Box,
  Clapperboard,
  CircleHelp,
  Columns2,
  FlaskConical,
  ListFilter,
  NotebookPen,
  Plug,
  File,
  FolderOpen,
  Globe2,
  Gamepad2,
  History,
  MessageCircle,
  Palette,
  Search,
  Settings2,
  Shapes,
  Sparkles,
  Table2,
  Wrench,
} from 'lucide-react'
import type { Project } from '../types'
import { Modal } from '../ui'
import { findResults, projectIndex, type Result } from './search'
import './find.css'

const icons = {
  overview: BookOpen,
  canvas: Shapes,
  doc: BookOpen,
  tools: Wrench,
  organize: ListFilter,
  storyboard: Clapperboard,
  art: Palette,
  play: Gamepad2,
  visual: Wrench,
  game: Gamepad2,
  settings: Settings2,
  interview: MessageCircle,
  files: FolderOpen,
  export: File,
  history: History,
  progress: NotebookPen,
  'fresh-tool': Sparkles,
  player: Gamepad2,
  preview: Sparkles,
  lab: Columns2,
  checks: FlaskConical,
  help: CircleHelp,
  projects: FolderOpen,
  connection: Plug,
  world: Globe2,
}

export function Find({
  project,
  preview,
  go,
  close,
}: {
  project: Project
  preview?: { toolId?: string }
  go: (result: Result) => void
  close: () => void
}) {
  const [query, search] = useState('')
  const [current, select] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const items = useRef<HTMLDivElement>(null)
  const index = useMemo(() => projectIndex(project, preview), [project, preview])
  const matches = useMemo(() => findResults(index, query), [index, query])
  const results = matches.slice(0, 60)
  const chosen = Math.min(current, results.length - 1)
  useEffect(() => {
    input.current?.focus()
  }, [])
  useEffect(() => {
    items.current?.children[chosen]?.scrollIntoView({ block: 'nearest' })
  }, [chosen, query])
  return (
    <Modal wide title="Find in project" close={close}>
      <div className="mf-root">
        <div className="mf-input">
          <Search />
          <input
            ref={input}
            type="text"
            autoComplete="off"
            value={query}
            maxLength={120}
            role="combobox"
            aria-label="Search this project"
            aria-expanded="true"
            aria-controls="mf-items"
            aria-autocomplete="list"
            aria-activedescendant={chosen >= 0 ? 'mf-' + chosen : undefined}
            placeholder="Find a scene, object, tool, note or action…"
            onChange={(e) => {
              search(e.target.value)
              select(0)
            }}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing || !results.length) return
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault()
                select((chosen + (e.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length)
              } else if (e.key === 'Enter') {
                e.preventDefault()
                go(results[chosen])
              }
            }}
          />
        </div>
        <div className="mf-sub">
          <b>{project.name}</b>
          <span role="status">
            {query.trim()
              ? matches.length > 60
                ? 'First 60 of ' + matches.length
                : matches.length + ' found'
              : 'Quick access'}
          </span>
        </div>
        <div id="mf-items" ref={items} role="listbox" aria-label="Project results">
          {results.map((r, i) => {
            const Icon = r.picture
              ? null
              : r.group === 'Scene object'
                ? Box
                : r.group === 'Table row'
                  ? Table2
                  : icons[r.view]
            return (
              <button
                key={i}
                role="option"
                id={'mf-' + i}
                tabIndex={-1}
                aria-selected={i === chosen}
                onClick={() => go(r)}
                onMouseDown={(e) => e.preventDefault()}
              >
                {Icon ? (
                  <i>
                    <Icon />
                  </i>
                ) : (
                  <img src={r.picture} alt="" />
                )}
                <span>
                  {r.label}
                  {r.info && <small>{r.info}</small>}
                </span>
                <em>{r.group}</em>
                <ArrowUpRight />
              </button>
            )
          })}
        </div>
        {!matches.length && <p>No matches here. Try an object name, a design detail or a tool.</p>}
        <div className="mf-keys">
          <kbd>↑</kbd>
          <kbd>↓</kbd> Move <kbd>Enter</kbd> Open <kbd>Esc</kbd> Close
        </div>
      </div>
    </Modal>
  )
}
