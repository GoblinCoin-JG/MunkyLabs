import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/caveat'
import './base.css'
import { StudioStorage, type Studio } from './workspaces/storage'
import { ProjectFiles } from './workspaces/Files'
import { useEffect, useState, useRef, lazy, Suspense } from 'react'
import type { CSSProperties } from 'react'
import {
  Palette,
  BookOpen,
  Clapperboard,
  Play,
  Undo2,
  Redo2,
  Plus,
  ChevronsUpDown,
  Settings2,
  History,
  CloudCheck,
  X,
  PanelLeft,
  CircleHelp,
  Square,
  SlidersHorizontal,
  Download,
  Wind,
  Mountain,
  Wrench,
  Import,
  Check,
  ArrowRight,
  Sparkles,
  Orbit,
  Menu,
  Gamepad2,
  Boxes,
  Shapes,
  HardDrive,
  FolderOpen,
  ArchiveRestore,
} from 'lucide-react'
import { type View, type Project, type PanelProps } from './types'
import { kinds, uid, views, windward, createProject, download } from './model'
import { type GameKind, getAIStatus, type AIStatus } from './ai'
import { Icon, Modal, CodexLogo } from './ui'
import { mission } from './director/types'
import Board from './Board'
import { Interview } from './Interview'
import { asset } from './assets'
import { extract, hex } from './art/colors'
import { Chat, type Draft } from './Chat'
import { Connection } from './Connection'
const Art = lazy(() => import('./Art'))
import './shell.css'
const Custom = lazy(() => import('./Custom'))
const DesignDoc = lazy(() => import('./book').then((c) => ({ default: c.DesignDoc })))
const Playtest = lazy(() => import('./director').then((c) => ({ default: c.Playtest })))
const Storyboard = lazy(() => import('./director').then((c) => ({ default: c.Storyboard })))
const Workshop = lazy(() => import('./workshop').then((c) => ({ default: c.Workshop })))
const pages = [
  ['canvas', Shapes],
  ['doc', BookOpen],
  ['art', Palette],
  ['storyboard', Clapperboard],
] as const
type Pop =
  | 'interview'
  | 'projects'
  | 'settings'
  | 'new'
  | 'help'
  | 'connection'
  | 'history'
  | 'files'
  | 'export'
  | 'delete'
  | 'profile'
  | null
type Entry = { project: Project; desc: string }
const storage = new StudioStorage()

function Main({ initial }: { initial: Studio }) {
  const [studio, setStudio] = useState(initial),
    [space, view] = useState<View>('canvas'),
    [tool, pick] = useState<string>(),
    [selected, select] = useState('')
  const [custom, customize] = useState<string | null>(null),
    [brief, prefill] = useState('')
  const customBuild = studio.projects.find((t) => t.id === studio.id)?.cartridges?.find((c) => c.id === custom)
  const [collapsed, collapse] = useState(false),
    [drawer, show] = useState(false),
    [mobile, narrow] = useState(innerWidth < 1000)
  const [chat, talk] = useState(innerWidth >= 1000),
    [draft, write] = useState<Draft>({ text: '' }),
    [pop, modal] = useState<Pop>(null)
  const [status, setStatus] = useState<AIStatus>({ available: false, checking: true }),
    [notice, notify] = useState(storage.warning),
    [saved, saving] = useState('Saving…'),
    [saveError, setSaveError] = useState(''),
    [attempt, retry] = useState(0)
  const [label, version] = useState('')
  const [exporting, working] = useState(false)
  const [previous, remember] = useState<View>('canvas')
  const [past, back] = useState<Entry[]>([]),
    [future, forward] = useState<Entry[]>([])
  const importFile = useRef<HTMLInputElement>(null)
  const p = studio.projects.find((t) => t.id === studio.id) || studio.projects[0]
  const workspace = storage.library.get(p.id)
  const archived = [...storage.library.values()].filter((w) => w.archived)
  const unopened = [...storage.library.values()].filter(
    (w) => !w.archived && !studio.projects.some((q) => q.id === w.id),
  )
  const versions = [
    ...(workspace?.versions || []).map((v) => ({ ...v, project: undefined })),
    ...(studio.versions || [])
      .filter((v) => v.project.id === p.id && !storage.hasVersion(p.id, v.time))
      .map((v) => ({ ...v, id: undefined })),
  ].sort((a, b) => b.time - a.time)
  const opened = space === 'play'
  const close = () => modal(null)
  const active = p.tools.find((t) => t.id === tool)
  const check = () => getAIStatus().then(setStatus)
  useEffect(() => {
    check()
    const mq = window.matchMedia('(max-width:999px)')
    function responsive() {
      narrow(mq.matches)
      talk(!mq.matches)
      show(false)
    }
    mq.addEventListener('change', responsive)
    return () => mq.removeEventListener('change', responsive)
  }, [])
  useEffect(() => {
    document.title = p.name + ' · ' + (custom !== null ? 'Codex builds' : views[space]) + ' · MunkyLabs'
  }, [p.name, space, custom])
  useEffect(() => {
    let live = true
    saving('Saving…')
    setSaveError('')
    storage
      .persist(studio)
      .then(() => {
        if (!live) return
        saving('Saved')
        if (storage.disk && studio.versions?.some((v) => storage.hasVersion(v.project.id, v.time)))
          setStudio((s) => ({
            ...s,
            versions: s.versions?.filter((v) => !storage.hasVersion(v.project.id, v.time)),
          }))
      })
      .catch((e) => {
        if (live) {
          saving(storage.disk ? 'Disk save failed' : 'Unable to save')
          setSaveError(e.message)
          notify('Save failed. Open Project files for details.')
        }
      })
    return () => {
      live = false
    }
  }, [studio, attempt])
  useEffect(() => {
    if (saved === 'Saved') return
    const leaving = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', leaving)
    return () => window.removeEventListener('beforeunload', leaving)
  }, [saved])
  useEffect(() => {
    if (notice) {
      const to = window.setTimeout(() => notify(''), 3200)
      return () => clearTimeout(to)
    }
  }, [notice])
  function replace(next: Project) {
    setStudio((s) => ({ ...s, projects: s.projects.map((q) => (q.id === next.id ? next : q)) }))
  }
  function update(patch: Partial<Project>, reason: string) {
    if (reason) {
      back((stack) => [...stack.slice(-39), { project: p, desc: reason }])
      forward([])
    }
    setStudio((s) => ({
      ...s,
      projects: s.projects.map((q) => {
        if (q.id !== p.id) return q
        const r = { ...q, ...patch }
        if (patch.game || patch.beats) {
          const targets = mission(r.beats, r.game)
          if (targets.length || r.game.waypoints?.length) r.game = { ...r.game, waypoints: targets }
        }
        if (reason) r.log = [{ reason, at: Date.now() }, ...q.log.slice(0, 249)]
        return r
      }),
    }))
  }
  function travel(dir: number) {
    const stack = dir < 0 ? past : future,
      last = stack.at(-1)
    if (!last) return
    const a = dir < 0 ? back : forward,
      b = dir < 0 ? forward : back
    a(stack.slice(0, -1))
    b((old) => [...old, { project: p, desc: last.desc }])
    replace(last.project)
    select('')
    notify((dir < 0 ? 'Undid ' : 'Redid ') + last.desc)
  }
  function navigate(v: View, id?: string) {
    customize(null)
    prefill('')
    view(v)
    select('')
    close()
    show(false)
    if (v === 'tools') pick(id)
    if (v === 'play') {
      if (!opened) remember(space)
      talk(false)
    } else if (mobile) talk(false)
    else if (opened) talk(true)
  }
  function build(id = '', prompt = '') {
    show(false)
    close()
    view('tools')
    pick(undefined)
    select('')
    customize(id)
    prefill(prompt)
    talk(false)
  }
  function openTool(id: string) {
    navigate('tools', id)
  }
  function ask(text: string, image?: string) {
    write({ text, image })
    talk(true)
    show(false)
    close()
  }
  function launch(project: Project, remove = false) {
    setStudio((s) => ({
      ...s,
      id: project.id,
      versions: remove ? s.versions?.filter((v) => v.project.id !== p.id) : s.versions,
      projects: remove
        ? [...s.projects.filter((q) => q.id !== p.id && q.id !== project.id), project]
        : s.projects.some((q) => q.id === project.id)
          ? s.projects
          : [...s.projects, project],
    }))
    write({ text: '' })
    pick(undefined)
    back([])
    forward([])
    navigate('canvas')
    talk(!mobile)
  }
  async function openVersion(v: (typeof versions)[number], restore: boolean) {
    if (restore && !confirm('Restore this version? Your current work will be saved as a separate version.')) return
    try {
      const snapshot =
        v.project || (restore && v.id ? await storage.restore(p.id, v.id) : await storage.load(p.id, v.id))
      if (restore) {
        const before = { project: p, label: 'Before restore', time: Date.now() }
        setStudio((s) => ({
          ...s,
          versions: v.id ? s.versions : [before, ...(s.versions || [])],
          projects: s.projects.map((q) => (q.id === p.id ? snapshot : q)),
        }))
        back([])
        forward([])
        write({ text: '' })
        navigate('canvas')
      } else {
        const name = (snapshot.name + ' · ' + v.label).slice(0, 100)
        launch({ ...snapshot, id: uid(), name, game: { ...snapshot.game, title: name } })
      }
    } catch (e) {
      close()
      notify((e as Error).message)
    }
  }
  async function removeProject() {
    try {
      const other =
        studio.projects.find((q) => q.id !== p.id) || (unopened[0] && (await storage.load(unopened[0].id)))
      if (storage.disk) await storage.manage(p.id, 'archive')
      launch(other ?? { ...windward(), id: uid() }, true)
    } catch (e) {
      close()
      notify((e as Error).message)
    }
  }
  async function keepBoth() {
    try {
      const older = await storage.load(p.id)
      const name = p.name + ' · Browser copy'
      const copy = { ...p, id: uid(), name, game: { ...p.game, title: name } }
      replace(older)
      launch(copy)
    } catch (e) {
      close()
      notify((e as Error).message)
    }
  }
  async function loadFile(file?: File) {
    if (!file) return
    try {
      if (file.size > 100 * 1024 * 1024) throw Error('The project is over 100 MB.')
      const { parseProject } = await import('./ai/backup')
      const data = parseProject(await file.text())
      launch({ ...data, id: uid() })
      notify('Imported ' + data.name)
    } catch (e) {
      notify('Import failed. ' + (e as Error).message)
    }
  }
  async function exportHTML() {
    working(true)
    try {
      const { gameHTML } = await import('./engine')
      download(await gameHTML({ ...p.game, waypoints: mission(p.beats, p.game) }), p.name + '.html', 'text/html')
      close()
      notify('Game exported')
    } catch (e) {
      notify((e as Error).message)
    } finally {
      working(false)
    }
  }
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        close()
        show(false)
        if (mobile) talk(false)
      }
      if ((e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')) return
      if (e.metaKey || e.ctrlKey) {
        if (e.key.toLowerCase() === 'z') {
          e.preventDefault()
          travel(e.shiftKey ? 1 : -1)
        }
        if (e.key.toLowerCase() === 'y') {
          e.preventDefault()
          travel(1)
        }
        if (e.key === '\\') {
          e.preventDefault()
          collapse(!collapsed)
        }
      } else if (e.key === '?') modal('help')
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  })
  const panel: PanelProps = { project: p, update, navigate, ask }
  const accent = p.accent,
    rgb = accent
      .slice(1)
      .match(/../g)!
      .map((hex) => parseInt(hex, 16))
  const dark = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 163
  const vars = {
    '--accent': accent,
    '--board': p.board,
    '--accent-ink': dark ? '#25241c' : 'white',
    '--accent-text': dark
      ? 'color-mix(in srgb,var(--accent) 50%,black)'
      : 'color-mix(in srgb,var(--accent) 93%,black)',
  } as CSSProperties
  const sidebar = (
    <nav
      className={'sidebar' + (drawer ? ' mobile-open' : '') + ' ' + (collapsed ? 'minimized' : '')}
      aria-label="Main navigation"
    >
      <div className="brand">
        <img src={asset('/munky.svg')} alt="" />
        <span>MunkyLabs</span>
        {mobile && (
          <Icon title="Close menu" onClick={() => show(false)}>
            <X />
          </Icon>
        )}
      </div>
      <button className="project-pick" onClick={() => modal('projects')} title="Switch project">
        {p.cover ? (
          <img src={p.cover} alt="" />
        ) : (
          <i>
            <Boxes />
          </i>
        )}
        <span>
          {p.name}
          <small>{kinds[p.game.kind]}</small>
        </span>
        <ChevronsUpDown />
      </button>
      <div className="side-scroll">
        <div className="side-section">Workspace</div>
        <div className="nav-buttons">
          {pages.map(([key, Glyph]) => (
            <button
              key={key}
              title={views[key]}
              aria-current={space === key ? 'page' : undefined}
              onClick={() => navigate(key)}
            >
              <Glyph />
              <span>{views[key]}</span>
            </button>
          ))}
        </div>
        <div className="side-section tools-group">
          Project tools
          <Icon title="New tool" onClick={() => openTool('create-tool')}>
            <Plus />
          </Icon>
        </div>
        <div className="nav-buttons">
          {p.tools.map(({ id, title }, i) => {
            const Glyph =
              id === 'flight' ? Wind : id === 'scenery' ? Mountain : [SlidersHorizontal, Orbit, Wrench][i % 3]
            return (
              <button
                key={id}
                title={title}
                aria-current={space === 'tools' && id === tool ? 'page' : undefined}
                onClick={() => openTool(id)}
              >
                <Glyph />
                <span>{title}</span>
              </button>
            )
          })}
          <button
            title="Tool workshop"
            aria-current={space === 'tools' && !active && custom === null ? 'page' : undefined}
            onClick={() => navigate('tools')}
          >
            <Boxes />
            <span>Tool workshop</span>
          </button>
          <button title="Codex builds" aria-current={custom !== null ? 'page' : undefined} onClick={() => build()}>
            <Sparkles />
            <span>Codex builds</span>
          </button>
          {p.cartridges?.map((c) => (
            <button
              key={c.id}
              title={c.title}
              aria-current={custom === c.id ? 'page' : undefined}
              onClick={() => build(c.id)}
            >
              {c.kind === 'tool' ? <Wrench /> : <Gamepad2 />}
              <span>{c.title}</span>
            </button>
          ))}
        </div>
      </div>
      {p.cover && p.theme !== 'plain' && (
        <div
          className={'nav-scene ' + (p.cover === asset('/art/isles.webp') ? 'sample' : '')}
          style={{
            backgroundImage:
              'url("' + (p.cover === asset('/art/isles.webp') ? asset('/art/sky.webp') : p.cover) + '")',
          }}
        />
      )}
      <div className="nav-buttons nav-bottom">
        <button onClick={() => modal('files')} title="Project files">
          <FolderOpen />
          <span>Project files</span>
        </button>
        <button onClick={() => modal('settings')} title="Studio settings">
          <Settings2 />
          <span>Studio settings</span>
        </button>
        <button className="compact-history" onClick={() => modal('history')}>
          <History />
          <span>Project history</span>
        </button>
        <button onClick={() => modal('help')} title="Help & shortcuts">
          <CircleHelp />
          <span>Help & shortcuts</span>
        </button>
      </div>
      <button className="profile" title="Edit profile" onClick={() => modal('profile')}>
        <i>{studio.profile.initials}</i>
        <span>{studio.profile.name}</span>
        <ChevronsUpDown />
      </button>
    </nav>
  )
  return (
    <div className={'studio' + (p.font === 'Georgia' ? ' editorial' : '')} style={vars}>
      {((mobile && chat) || drawer) && (
        <div
          className="ml-shield mobile-shield"
          onClick={() => {
            show(false)
            talk(false)
          }}
        />
      )}
      {sidebar}
      <div className="work">
        <header className="top">
          <Icon title="Toggle sidebar" onClick={() => (mobile ? show(!drawer) : collapse(!collapsed))}>
            {mobile ? <Menu /> : <PanelLeft />}
          </Icon>
          <span className="divider" />
          <h1>
            {custom !== null
              ? customBuild?.title || 'Codex builds'
              : space === 'tools' && active
                ? active.title
                : views[space]}
          </h1>
          <button
            className={'saved ' + (saveError ? 'danger' : '')}
            onClick={() => modal('files')}
            title={saveError || workspace?.folder || 'Projects save to this browser'}
          >
            {saved === 'Saved' && !storage.disk ? <CloudCheck /> : <HardDrive />}
            <span>{saved}</span>
          </button>
          <span style={{ flex: 1 }} />
          <div className="history-btns">
            <Icon title="Undo" disabled={!past.length} onClick={() => travel(-1)}>
              <Undo2 />
            </Icon>
            <Icon title="Redo" disabled={!future.length} onClick={() => travel(1)}>
              <Redo2 />
            </Icon>
            <Icon title="Project history" onClick={() => modal('history')}>
              <History />
            </Icon>
          </div>
          <span className="divider right" />
          <button className="ml-btn export" aria-label="Export" title="Export" onClick={() => modal('export')}>
            <Download />
            <span>Export</span>
          </button>
          {custom !== null ? (
            <button className="ml-btn primary" onClick={() => navigate('canvas')}>
              <Shapes />
              Canvas
            </button>
          ) : (
            <button className="ml-btn primary play" onClick={() => navigate(opened ? previous : 'play')}>
              {opened ? <Square fill="currentColor" /> : <Play fill="currentColor" />}
              {opened ? 'Stop' : 'Playtest'}
            </button>
          )}
          {!chat && (
            <Icon title="Open Codex" className="chat-open" onClick={() => talk(true)}>
              <CodexLogo />
            </Icon>
          )}
        </header>
        <main key={p.id} className={'stage stage-' + space}>
          <Suspense fallback={<div className="loading">Opening {views[space]}…</div>}>
            {custom !== null ? (
              <Custom
                {...panel}
                initial={custom}
                initialPrompt={brief}
                onSelect={(id) => {
                  customize(id)
                  prefill('')
                }}
                connect={() => modal('connection')}
                status={status}
              />
            ) : space === 'canvas' ? (
              <Board {...panel} selected={selected} select={select} />
            ) : space === 'art' ? (
              <Art {...panel} status={status} connect={() => modal('connection')} />
            ) : space === 'play' ? (
              <Playtest {...panel} />
            ) : space === 'doc' ? (
              <DesignDoc {...panel} />
            ) : space === 'tools' ? (
              <Workshop {...panel} onSelect={pick} initialTool={tool} />
            ) : (
              <Storyboard {...panel} />
            )}
          </Suspense>
        </main>
      </div>
      <Chat
        {...panel}
        build={build}
        key={p.id}
        visible={chat}
        selected={selected}
        clear={() => select('')}
        space={space}
        close={() => talk(false)}
        settings={() => modal('connection')}
        status={status}
        draft={draft}
        onTool={openTool}
      />
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      <input
        type="file"
        hidden
        accept=".json"
        ref={importFile}
        onChange={(e) => {
          loadFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {pop === 'interview' && <Interview {...panel} close={close} />}
      {pop === 'files' && (
        <ProjectFiles
          workspace={workspace}
          disk={storage.disk}
          status={saved}
          error={saveError}
          warning={storage.warning}
          close={close}
          history={() => modal('history')}
          retry={() => retry((t) => t + 1)}
          recover={keepBoth}
        />
      )}
      {pop === 'projects' && (
        <Modal title="Your projects" close={close}>
          <div className="ml-list project-list">
            {studio.projects.map((q) => (
              <button key={q.id} onClick={() => (q.id === p.id ? close() : launch(q))}>
                {q.cover ? <img src={q.cover} alt="" /> : <Boxes />}
                <span>
                  {q.name}
                  <small>
                    {kinds[q.game.kind]} · {storage.library.has(q.id) ? 'On disk' : 'Browser'}
                  </small>
                </span>
                {q.id === p.id && <Check />}
              </button>
            ))}
            {unopened.map((w) => (
              <button
                key={w.id}
                onClick={async () => {
                  try {
                    launch(await storage.load(w.id))
                  } catch (e) {
                    close()
                    notify((e as Error).message)
                  }
                }}
              >
                <FolderOpen />
                <span>
                  {w.name}
                  <small>{kinds[w.kind]} · On disk</small>
                </span>
              </button>
            ))}
            {archived.length > 0 && <strong className="archived-title">Archived projects</strong>}
            {archived.map((w) => (
              <button
                key={w.id}
                onClick={async () => {
                  try {
                    const project = await storage.load(w.id)
                    await storage.manage(w.id, 'unarchive')
                    launch(project)
                  } catch (e) {
                    close()
                    notify((e as Error).message)
                  }
                }}
              >
                <ArchiveRestore />
                <span>
                  {w.name}
                  <small>Restore project and versions</small>
                </span>
              </button>
            ))}
          </div>
          <div className="ml-actions">
            <button className="ml-btn" onClick={() => importFile.current?.click()}>
              <Import />
              Import
            </button>
            <button className="ml-btn primary" onClick={() => modal('new')}>
              <Plus />
              New project
            </button>
          </div>
        </Modal>
      )}
      {(pop === 'new' || pop === 'settings') && (
        <ProjectEditor
          key={pop}
          p={p}
          creating={pop === 'new'}
          close={close}
          launch={launch}
          modal={modal}
          update={update}
        />
      )}
      {pop === 'connection' && <Connection status={status} check={check} close={close} />}
      {pop === 'history' && (
        <Modal title="Project history" close={close}>
          <div className="ml-stack versions">
            <p>
              Save a version before experimenting. Restore it here or open an independent copy.
              {storage.disk && ' Versions are stored in your project folder.'}
            </p>
            <form
              className="row"
              onSubmit={(e) => {
                e.preventDefault()
                if (!label.trim()) return
                setStudio((s) => ({
                  ...s,
                  versions: [{ project: p, label: label.trim(), time: Date.now() }, ...(s.versions || [])],
                }))
                version('')
              }}
            >
              <input
                placeholder="Version name"
                aria-label="Version name"
                value={label}
                maxLength={40}
                onChange={(e) => version(e.target.value)}
              />
              <button className="ml-btn primary" disabled={!label.trim()}>
                Save version
              </button>
            </form>
            {versions.length > 0 && (
              <div className="ml-list">
                {versions.map((v) => (
                  <div className="row version-entry" key={v.id || v.time}>
                    <span style={{ flex: 1, overflowWrap: 'anywhere' }}>
                      {v.label}
                      <small>{new Date(v.time).toLocaleString()}</small>
                    </span>
                    <button className="ml-btn" disabled={saved !== 'Saved'} onClick={() => openVersion(v, true)}>
                      Restore
                    </button>
                    <button className="ml-btn" onClick={() => openVersion(v, false)}>
                      Open copy
                    </button>
                    <Icon
                      title="Delete version"
                      onClick={async () => {
                        if (!confirm('Remove this saved version?')) return
                        try {
                          if (v.id) await storage.manage(p.id, 'removeVersion', v.id)
                          setStudio((s) => ({
                            ...s,
                            versions: s.versions?.filter((x) => x.project.id !== p.id || x.time !== v.time),
                          }))
                        } catch (e) {
                          close()
                          notify((e as Error).message)
                        }
                      }}
                    >
                      <X />
                    </Icon>
                  </div>
                ))}
              </div>
            )}
            <strong>Recent changes</strong>
          </div>
          <div className="ml-list change-log">
            {p.log.map((q, i) => (
              <div key={i}>
                {q.reason}
                <small>{new Date(q.at).toLocaleString()}</small>
              </div>
            ))}
          </div>
          <div className="ml-actions">
            <button className="ml-btn" disabled={!past.length} onClick={() => travel(-1)}>
              <Undo2 />
              Undo
            </button>
            <button className="ml-btn" disabled={!future.length} onClick={() => travel(1)}>
              <Redo2 />
              Redo
            </button>
          </div>
        </Modal>
      )}
      {pop === 'export' && (
        <Modal title={'Export ' + p.name} close={close}>
          <div className="ml-list export-list">
            {p.cartridges
              ?.filter((c) => c.kind === 'game')
              .map((c) => (
                <button
                  key={c.id}
                  disabled={exporting}
                  onClick={async () => {
                    working(true)
                    try {
                      const { cartridgeHTML } = await import('./engine/cartridge')
                      download(await cartridgeHTML(c), c.title + '.html', 'text/html')
                      close()
                    } catch (e) {
                      notify((e as Error).message)
                    } finally {
                      working(false)
                    }
                  }}
                >
                  <Gamepad2 />
                  <span>
                    {c.title}
                    <small>Custom game · standalone HTML</small>
                  </span>
                  <Download />
                </button>
              ))}
            <button disabled={exporting} onClick={exportHTML}>
              <Gamepad2 />
              <span>
                {exporting ? 'Building game…' : 'Playable game · ' + kinds[p.game.kind]}
                <small>Standalone HTML, ready to play offline</small>
              </span>
              <Download />
            </button>
            <button
              onClick={() => {
                download(JSON.stringify(p), p.name + '.munky.json')
                close()
              }}
            >
              <Boxes />
              <span>
                Studio project<small>Editable JSON including chat and images</small>
              </span>
              <Download />
            </button>
            <button
              onClick={() => {
                import('./book/model')
                  .then(({ exportBook }) => exportBook(p))
                  .then((n) => notify(n ? 'Exported with ' + n + ' unavailable images' : 'Design doc exported'))
                  .catch(() => notify('Unable to export design doc'))
                close()
              }}
            >
              <BookOpen />
              <span>
                Design document<small>Markdown with live references</small>
              </span>
              <Download />
            </button>
          </div>
        </Modal>
      )}
      {pop === 'delete' && (
        <Modal title={storage.disk ? 'Archive this project?' : 'Delete this project?'} close={close}>
          <p>
            {storage.disk
              ? 'Keep all files and versions on disk. Restore this project from the project menu at any time.'
              : 'This removes ' + p.name + ' from this browser. Export a backup first if you want to keep it.'}
          </p>
          <div className="ml-actions">
            <button className="ml-btn" onClick={close}>
              Cancel
            </button>
            <button
              className="ml-btn primary"
              disabled={storage.disk && saved !== 'Saved'}
              onClick={removeProject}
            >
              {storage.disk ? 'Archive project' : 'Delete project'}
            </button>
          </div>
        </Modal>
      )}
      {pop === 'help' && (
        <Modal title="Help & shortcuts" close={close}>
          <div className="ml-stack help">
            <p>
              <strong>Codex builds</strong> creates custom 2D games and visual tools. Playtest runs your selected
              starting prototype. Use C to capture a frame and P to pause.
            </p>
            <p>
              Use the project menu to start fresh or import a backup. Open Project files to check where your work
              is saved. Export your studio project to take it with you.
            </p>
            <p>
              Double-click a card to edit it. Select it to resize or discuss with Codex. Drop or paste images
              directly onto the canvas.
            </p>
            {[
              'Select · V',
              'Pan · H or hold Space',
              'Draw · D',
              'New note · N',
              'Zoom · + / − or scroll',
              'Fit board · 0',
              'Delete selection · Delete',
              'Undo / redo · Ctrl / ⌘ Z / Shift Z',
            ].map((s) => (
              <div key={s}>
                {s.split(' · ')[0]}
                <kbd>{s.split(' · ')[1]}</kbd>
              </div>
            ))}
            <p>
              Open Playtest to capture and mark up a moment. In Storyboard, arrange saved frames and turn marked
              locations into a playable route.
            </p>
            <button className="ml-btn" onClick={() => modal('connection')}>
              <CodexLogo />
              Codex connection
            </button>
          </div>
        </Modal>
      )}
      {pop === 'profile' && (
        <Modal title="Creator profile" close={close}>
          <form
            className="ml-stack"
            onSubmit={(e) => {
              e.preventDefault()
              const name = String(new FormData(e.currentTarget).get('name')).trim()
              if (name) {
                setStudio({
                  ...studio,
                  profile: {
                    name,
                    initials: name
                      .split(/\s+/)
                      .map((i) => i[0])
                      .join('')
                      .slice(0, 2)
                      .toUpperCase(),
                  },
                })
                close()
              }
            }}
          >
            <label>
              Display name
              <input name="name" required autoFocus defaultValue={studio.profile.name} maxLength={40} />
            </label>
            <p>This local profile stays on this device.</p>
            <button className="ml-btn primary">Save profile</button>
          </form>
        </Modal>
      )}
    </div>
  )
}

const themes = [
  { name: 'Daylight', accent: '#f26036', board: '#f7f7f4', font: 'Inter' },
  { name: 'Tide', accent: '#167d91', board: '#eff6f7', font: 'Inter' },
  { name: 'Orchard', accent: '#4a7b53', board: '#f0f5e9', font: 'Georgia' },
  { name: 'Nebula', accent: '#7357bb', board: '#f2effa', font: 'Inter' },
  { name: 'Journal', accent: '#b55c32', board: '#faf1de', font: 'Georgia' },
]
function ProjectEditor({
  p,
  creating,
  close,
  launch,
  update,
  modal,
}: {
  p: Project
  creating: boolean
  close: () => void
  launch: (p: Project) => void
  update: PanelProps['update']
  modal: (p: Pop) => void
}) {
  const [guided, guide] = useState(false)
  const [suggested, style] = useState(true)
  const [name, set] = useState(creating ? '' : p.name),
    [desc, describe] = useState(creating ? '' : p.description)
  const [kind, choose] = useState<GameKind>(creating ? 'flight3d' : p.game.kind)
  const [manual, select] = useState(!creating)
  const [accent, paint] = useState(creating ? themes[0].accent : p.accent),
    [board, tint] = useState(creating ? themes[0].board : p.board)
  const [font, type] = useState(creating ? 'Inter' : p.font),
    [plain, hide] = useState(!creating && p.theme === 'plain')
  function guess(v: string) {
    describe(v)
    if (suggested) {
      useTheme(
        themes[
          /forest|farm|cozy|garden|plant/i.test(v)
            ? 2
            : /space|night|galax|star/i.test(v)
              ? 3
              : /ocean|underwater|sea|snow|ice/i.test(v)
                ? 1
                : /history|medieval|ancient|castle|fantasy/i.test(v)
                  ? 4
                  : 0
        ],
      )
    }
    if (manual) return
    choose(
      /puzzle|tiles|logic|grid|pattern|match/i.test(v)
        ? 'puzzle'
        : /platform|jump|hopp?ing/i.test(v)
          ? 'platformer'
          : /2d|side.?scroll/i.test(v)
            ? 'flight2d'
            : 'flight3d',
    )
  }
  function useTheme(t: (typeof themes)[number]) {
    paint(t.accent)
    tint(t.board)
    type(t.font)
  }
  async function matchCover() {
    const colors = await extract(p.cover)
    const sorted = colors
      .map((s) =>
        s
          .slice(1)
          .match(/../g)!
          .map((h) => parseInt(h, 16)),
      )
      .sort((a, b) => Math.max(...b) - Math.min(...b) - (Math.max(...a) - Math.min(...a)))
    const target = sorted[0]
    if (!target) return
    const [r, g, b] = target.map((v) => v * 0.08 + 255 * 0.92)
    paint(hex(target[0], target[1], target[2]))
    tint(hex(r, g, b))
    hide(false)
  }
  function submit() {
    const title = name.trim() || 'Untitled project'
    if (creating) {
      const project = createProject(title, desc.trim(), kind, accent, board, p.mode)
      launch({ ...project, font })
      if (guided) modal('interview')
    } else {
      update(
        {
          name: title,
          description: desc.trim(),
          board,
          accent,
          font,
          theme: plain ? 'plain' : 'art',
          game: { ...p.game, kind, title },
        },
        'Updated studio settings',
      )
      close()
    }
  }
  return (
    <Modal title={creating ? 'New project' : 'Studio settings'} close={close}>
      <form
        className="ml-stack"
        onSubmit={(e) => {
          e.preventDefault()
          submit()
        }}
      >
        <label>
          Project name
          <input
            placeholder="Untitled project"
            maxLength={85}
            autoFocus
            value={name}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <label>
          {creating ? 'What are you imagining?' : 'Game concept'}
          <textarea
            rows={3}
            placeholder="Start with a feeling, a mechanic, or a story…"
            maxLength={4000}
            value={desc}
            onChange={(e) => guess(e.target.value)}
          />
        </label>
        <label>
          Playable prototype
          <select
            value={kind}
            onChange={(e) => {
              choose(e.target.value as GameKind)
              select(true)
            }}
          >
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <small>
            {creating
              ? 'A starting point for playtests. Change it anytime.'
              : 'Captured routes stay attached to their original game type and world seed.'}
          </small>
        </label>
        <div className="ml-stack identity">
          <strong>Studio style</strong>
          <div className="themes">
            {themes.map((t) => (
              <button
                key={t.name}
                type="button"
                title={t.name}
                onClick={() => {
                  style(false)
                  useTheme(t)
                }}
              >
                <span
                  style={{
                    background: t.board,
                    color: t.accent,
                    borderColor: accent === t.accent ? t.accent : undefined,
                    fontFamily: t.font === 'Georgia' ? 'Georgia,serif' : 'inherit',
                  }}
                >
                  Aa
                </span>
                {t.name}
              </button>
            ))}
          </div>
          <div className="theme-edits">
            <label>
              Accent
              <input
                type="color"
                value={accent}
                onChange={(e) => {
                  style(false)
                  paint(e.target.value)
                }}
              />
            </label>
            <label>
              Canvas
              <input
                type="color"
                value={board}
                onChange={(e) => {
                  style(false)
                  tint(e.target.value)
                }}
              />
            </label>
            {!creating && (
              <label>
                <input type="checkbox" checked={!plain} onChange={() => hide(!plain)} /> Sidebar art
              </label>
            )}
          </div>
        </div>
        {!creating && p.cover && (
          <button type="button" className="ml-btn" onClick={matchCover}>
            <Palette />
            Match studio colors to cover art
          </button>
        )}
        {creating ? (
          <div className="row">
            <input type="checkbox" id="guided" checked={guided} onChange={() => guide(!guided)} />
            <label htmlFor="guided">Start with a short design interview</label>
          </div>
        ) : (
          <button type="button" className="ml-btn" onClick={() => modal('interview')}>
            Start a design interview
          </button>
        )}
        {!creating && (
          <div className="row">
            <button className="ml-link" type="button" onClick={() => modal('connection')}>
              Codex settings
            </button>
            <span style={{ flex: 1 }} />
            <button
              className="ml-link"
              type="button"
              onClick={() =>
                launch({ ...p, id: uid(), name: p.name + ' copy', game: { ...p.game, title: p.name + ' copy' } })
              }
            >
              Duplicate
            </button>
            <button type="button" className="ml-link danger" onClick={() => modal('delete')}>
              {storage.disk ? 'Archive' : 'Delete'}
            </button>
          </div>
        )}
        <div className="ml-actions">
          <button className="ml-btn" type="button" onClick={close}>
            Cancel
          </button>
          <button className="ml-btn primary">
            {creating ? 'Create project' : 'Save changes'} <ArrowRight />
          </button>
        </div>
      </form>
    </Modal>
  )
}
const root = createRoot(document.getElementById('root')!)
root.render(<div className="loading">Opening projects…</div>)
storage.start().then(
  (initial) => root.render(<Main initial={initial} />),
  () => root.render(<p>Could not open your projects. Reload the studio to retry.</p>),
)
