import { useMemo, useState, useLayoutEffect, useRef } from 'react'
import {
  Pin,
  PinOff,
  Eye,
  EyeOff,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  Search,
  Check,
  Boxes,
  Layers,
  ListFilter,
  Plus,
  Wind,
  Mountain,
  SlidersHorizontal,
  Orbit,
  Wrench,
  Grid3x3,
  Workflow,
  Route,
  ListChecks,
  Table2,
  ChartColumn,
} from 'lucide-react'
import type { PanelProps, Project } from '../types'
import { Icon, Modal } from '../ui'
import { shortcuts, organize, positionTool, type Shortcut, type Layout } from './sidebar'
import './projectTools.css'

const icons: Record<string, typeof Wrench> = {
  stage: Layers,
  behavior: Workflow,
  scene: Boxes,
  grid: Grid3x3,
  path: Route,
  fields: ListChecks,
  table: Table2,
  experiment: ChartColumn,
  flight: Wind,
  scenery: Mountain,
  controls: SlidersHorizontal,
  orbit: Orbit,
  tool: Wrench,
}

type MenuProps = {
  project: Project
  workshop: boolean
  active?: string
  custom?: string | null
  create: () => void
  organizeTools: () => void
  open: (id: string) => void
  visual: (id: string) => void
  home: () => void
}
export function ProjectTools({
  project,
  active,
  custom,
  workshop,
  create,
  organizeTools,
  open,
  visual,
  home,
}: MenuProps) {
  const items = useMemo(() => shortcuts(project), [project])
  const { pinned, shown, hidden } = organize(items, project.toolLayout)
  const current = ({ kind, id }: Shortcut) => (kind === 'visual' ? id === custom : id === active && !custom)
  function shortcut(item: Shortcut, marker?: 'hidden' | 'pinned') {
    const Glyph = icons[item.icon] || Wrench
    return (
      <button
        key={item.key}
        title={item.label}
        aria-current={current(item) ? 'page' : undefined}
        onClick={() => (item.kind === 'visual' ? visual(item.id) : open(item.id))}
      >
        <Glyph />
        <span>{item.label}</span>
        {marker === 'pinned' ? (
          <Pin className="pt-mark" aria-hidden="true" />
        ) : marker === 'hidden' ? (
          <EyeOff className="pt-mark" aria-hidden="true" />
        ) : null}
      </button>
    )
  }
  return (
    <>
      <div className="side-section tools-group">
        Project tools
        <div className="pt-menu">
          {!!items.length && (
            <Icon title="Arrange project tools" onClick={organizeTools}>
              <ListFilter />
            </Icon>
          )}
          <Icon title="New tool" onClick={create}>
            <Plus />
          </Icon>
        </div>
      </div>
      <div className="nav-buttons pt-shortcuts">
        {pinned.map((item) => shortcut(item, 'pinned'))}
        {shown.filter((item) => item.kind === 'built').map((item) => shortcut(item))}
        <button title="Tool workshop" aria-current={workshop ? 'page' : undefined} onClick={home}>
          <Boxes />
          <span>Tool workshop</span>
        </button>
        {shown.filter((item) => item.kind !== 'built').map((item) => shortcut(item))}
        {hidden.filter(current).map((item) => shortcut(item, 'hidden'))}
      </div>
    </>
  )
}

const empty: Layout = { hidden: [], pinned: [] }
export function ArrangeTools({
  project,
  update,
  close,
}: Pick<PanelProps, 'project' | 'update'> & { close: () => void }) {
  const items = useMemo(() => shortcuts(project, true), [project])
  const [layout, set] = useState(project.toolLayout || empty)
  const [query, search] = useState('')
  const [message, say] = useState('')
  const [start] = useState(project)
  const stale = start.id !== project.id || start.toolLayout !== project.toolLayout
  const grouped = organize(items, layout)
  const ref = useRef<HTMLDivElement>(null)
  const focus = useRef<string | null>(null)
  const terms = query.trim().toLocaleLowerCase().split(/\s+/)
  const filtered = (item: Shortcut) =>
    terms.every((w) => (item.label + ' ' + item.detail).toLocaleLowerCase().includes(w))
  const changed = JSON.stringify(layout) !== JSON.stringify(project.toolLayout || empty)
  useLayoutEffect(() => {
    if (focus.current) {
      const row = Array.from(ref.current?.querySelectorAll<HTMLDivElement>('[data-entry]') || []).find(
        (el) => el.dataset.entry === focus.current,
      )
      row?.focus({ preventScroll: true })
      row?.scrollIntoView({ block: 'nearest' })
      focus.current = null
    }
  }, [layout])
  function action(item: Shortcut, change: Parameters<typeof positionTool>[2]) {
    const next = positionTool(layout, item.key, change)
    const index = next.pinned.indexOf(item.key)
    set(next)
    focus.current = item.key
    say(
      item.label +
        (index >= 0
          ? ' pinned in position ' + (index + 1)
          : change === 'hide'
            ? ' hidden from the sidebar'
            : ' shown in the sidebar'),
    )
  }
  return (
    <Modal title="Arrange project tools" close={close}>
      <div className="pt-dialog">
        <p>
          Pin favorites at the top of this project. Hidden tools are still available in Tool workshop and Find in
          project.
        </p>
        {items.length > 5 && (
          <label className="pt-search">
            <Search />
            <input
              type="search"
              aria-label="Find a project tool"
              placeholder="Search tools and connections"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        )}
        <div ref={ref} className="pt-rows">
          {!items.some(filtered) && <small>No tools match your search.</small>}
          {(['pinned', 'shown', 'hidden'] as const).map((group) => {
            const entries = grouped[group].filter(filtered)
            if (!entries.length) return null
            const pinned = group === 'pinned'
            return (
              <section key={group}>
                <h3>
                  {{ pinned: 'Pinned', shown: 'In the sidebar', hidden: 'Hidden' }[group]} · {entries.length}
                </h3>
                {entries.map((item) => {
                  const index = grouped.pinned.indexOf(item)
                  const Glyph = icons[item.icon] || Wrench
                  return (
                    <div
                      key={item.key}
                      className="pt-row"
                      data-entry={item.key}
                      tabIndex={-1}
                      aria-label={item.label}
                      role="group"
                    >
                      <Glyph />
                      <div>
                        <b>{item.label}</b>
                        <small>{item.detail}</small>
                      </div>
                      <aside>
                        {pinned && (
                          <>
                            <Icon
                              title={'Move up · ' + item.label}
                              disabled={index <= 0 || !!query.trim()}
                              onClick={() => action(item, 'up')}
                            >
                              <ArrowUp />
                            </Icon>
                            <Icon
                              title={'Move down · ' + item.label}
                              disabled={index >= grouped.pinned.length - 1 || !!query.trim()}
                              onClick={() => action(item, 'down')}
                            >
                              <ArrowDown />
                            </Icon>
                          </>
                        )}
                        <Icon
                          title={(pinned ? 'Unpin' : 'Pin') + ' · ' + item.label}
                          onClick={() => action(item, pinned ? 'show' : 'pin')}
                        >
                          {pinned ? <PinOff /> : <Pin />}
                        </Icon>
                        {group === 'hidden' ? (
                          <Icon title={'Show · ' + item.label} onClick={() => action(item, 'show')}>
                            <Eye />
                          </Icon>
                        ) : (
                          <Icon title={'Hide · ' + item.label} onClick={() => action(item, 'hide')}>
                            <EyeOff />
                          </Icon>
                        )}
                      </aside>
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>
        <small role="status">
          {query.trim() && grouped.pinned.length > 1
            ? 'Clear search to reorder pinned tools.'
            : message || 'Tool workshop always stays visible.'}
        </small>
        {stale && <p role="alert">The project changed. Reopen this list to arrange your tools.</p>}
        <div className="ml-actions">
          <button
            className="ml-link"
            disabled={!layout.pinned.length && !layout.hidden.length}
            onClick={() => {
              set(empty)
              say('All tools shown in their original order.')
              search('')
            }}
          >
            <RotateCcw size={15} />
            Reset order and visibility
          </button>
          <button className="ml-btn" onClick={close}>
            Cancel
          </button>
          <button
            className="ml-btn primary"
            disabled={!changed || stale}
            onClick={() => {
              // Keep preferences for editors temporarily missing from the current revision.
              const toolLayout = layout.pinned.length || layout.hidden.length ? layout : undefined
              update({ toolLayout }, 'Arranged project tools')
              close()
            }}
          >
            <Check />
            Save layout
          </button>
        </div>
      </div>
    </Modal>
  )
}
