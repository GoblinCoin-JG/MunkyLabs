import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArchiveRestore, Check, Search } from 'lucide-react'
import type { Project } from '../types'
import { asset } from '../assets'
import { gameLabel, kinds } from '../model'
import { Signature } from '../art/Signature'
import { studioColors } from '../art/identity'
import { previewFile, type Studio } from './storage'
import type { Workspace } from './types'
import './projects.css'

type Row = {
  name: string
  id: string
  label: string
  project?: Project
  workspace?: Workspace
  updated: number
  count: number
}

function Poster({ row }: { row: Row }) {
  const { project, workspace } = row
  const host = useRef<HTMLElement>(null)
  const [cover, show] = useState('')
  useEffect(() => {
    if (project || !workspace || !host.current || workspace.style?.theme === 'scene') return
    const file = workspace.files.find(
      (f) =>
        (f.title === 'Project cover' || f.aliases?.includes('Project cover')) &&
        f.path.startsWith('assets/image-') &&
        f.size <= 2500000,
    )
    if (!file) return
    let active = true
    const observer = new IntersectionObserver((items) => {
      if (!items.some((i) => i.isIntersecting)) return
      observer.disconnect()
      previewFile(workspace, file.path).then(
        (data) => {
          if (active) show(data.text)
        },
        () => {},
      )
    })
    observer.observe(host.current)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [project, workspace])
  const identity = project || workspace?.style
  const style = studioColors(identity?.accent || '#c56d44', identity?.board || '#fff7ed') as CSSProperties
  return (
    <i ref={host} className="project-art" style={style}>
      <Signature
        name={row.name}
        cover={identity?.theme === 'scene' ? undefined : project?.cover || cover}
        identity={identity}
      />
    </i>
  )
}

export function Projects({
  studio,
  library,
  open,
  demo,
}: {
  studio: Studio
  library: Map<string, Workspace>
  open: (id: string) => void
  demo?: () => void
}) {
  const [search, query] = useState(''),
    [sort, order] = useState('recent')
  const terms = search.toLowerCase().trim().split(/\s+/)
  const rows: Row[] = []
  const local = new Map(studio.projects.map((p) => [p.id, p]))
  const keys = new Set([...local.keys(), ...library.keys()])
  for (const id of keys) {
    const project = local.get(id),
      w = library.get(id)
    const name = project?.name || w!.name
    const label = project
      ? gameLabel(project)
      : w?.concept
        ? 'Concept'
        : w?.custom
          ? 'Custom game'
          : kinds[w!.kind]
    const count =
      (w?.versions.length || 0) +
      (studio.versions?.filter(
        (v) => v.project.id === id && !w?.versions.some((t) => t.time === v.time && t.label === v.label),
      ).length || 0)
    const updated = Math.max(w?.updated || 0, project?.log[0]?.at || 0)
    if (
      terms.every((term) => (name + ' ' + label + (w?.archived ? ' archived' : '')).toLowerCase().includes(term))
    )
      rows.push({ id, name, label, workspace: w, project, updated, count })
  }
  rows.sort((a, b) =>
    sort === 'recent' && a.updated !== b.updated ? b.updated - a.updated : a.name.localeCompare(b.name),
  )
  const archived = rows.filter((r) => r.workspace?.archived)
  function show(row: Row) {
    const { id, workspace: w } = row
    const current = studio.id === id
    return (
      <button key={id} onClick={() => open(id)} aria-current={current || undefined}>
        <Poster row={row} />
        <span>
          <strong>{row.name}</strong>
          <small>
            {row.label} · {w ? 'On disk' : 'Browser'} · {row.count} {row.count === 1 ? 'version' : 'versions'}
          </small>
          {w?.archived ? (
            <small>Restore project and versions</small>
          ) : (
            !!row.updated && <small>Updated {new Date(row.updated).toLocaleString()}</small>
          )}
        </span>
        {w?.archived ? <ArchiveRestore /> : current ? <Check /> : null}
      </button>
    )
  }
  return (
    <div className="ml-stack library-index">
      {keys.size > 1 && (
        <div className="library-filter">
          <label>
            <Search size={16} />
            <input
              type="search"
              value={search}
              placeholder="Find a project…"
              aria-label="Find a project"
              onChange={(e) => query(e.target.value)}
            />
          </label>
          <select aria-label="Project order" value={sort} onChange={(e) => order(e.target.value)}>
            <option value="recent">Last updated</option>
            <option value="name">Name</option>
          </select>
        </div>
      )}
      <div className="ml-list project-list">
        {rows.filter((r) => !r.workspace?.archived).map(show)}
        {!!archived.length && (
          <>
            <strong className="archived-title">Archived projects</strong>
            {archived.map(show)}
          </>
        )}
        {!rows.length && <small role="status">No projects match this search.</small>}
        {demo && !search && (
          <button aria-label="Open Windward demo" onClick={demo}>
            <i className="project-art">
              <Signature name="Windward" cover={asset('/art/isles.webp')} />
            </i>
            <span>
              <strong>Open Windward demo</strong>
              <small>Optional 3D flying game</small>
            </span>
          </button>
        )}
      </div>
    </div>
  )
}
