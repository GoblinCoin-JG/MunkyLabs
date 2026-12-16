import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/caveat'
import './base.css'
import { usePanelFocus } from './navigation'
import { onDemandDialog } from './workspaces/onDemandDialog'
import { PanelBoundary } from './workspaces/PanelBoundary'
import { FileHealth } from './workspaces/FileHealth'
import type { Workspace } from './workspaces/types'
import { StudioStorage, unreadable, type Studio, type HistoryWrite } from './workspaces/storage'
import { copyName, isDemo, sameProject } from './workspaces/recovery'
import type { Destination } from './workspaces/WorkInProgress'
import type { Result as SearchResult } from './workspaces/search'
import type { Backup } from './workspaces/archive'
import { Compare, ReviewImport, playableHTML, type Match, type Version } from './workspaces/History'
import { levelNames } from './engine/levels'
import { levelId } from './workshop/levelDesign'
import { ArrangeTools, ProjectTools } from './workshop/ProjectTools'
import { Projects } from './workspaces/Projects'
import { ProjectFiles, SavingHistory } from './workspaces/Files'
import { useEffect, useLayoutEffect, useState, useRef, lazy, Suspense } from 'react'
import type { CSSProperties } from 'react'
import {
  Search,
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
  Download,
  Import,
  Check,
  ArrowRight,
  ArrowLeft,
  LoaderCircle,
  Menu,
  Gamepad2,
  Boxes,
  Shapes,
  HardDrive,
  FolderOpen,
  ArchiveRestore,
  NotebookPen,
  MonitorPlay,
  ClipboardCheck,
} from 'lucide-react'
import { type View, type Project, type PanelProps } from './types'
import { taskTicket } from './book/taskTicket'
import type { GameEdit } from './custom/context'
import { exportBook } from './book/model'
import { gameFields } from './book/model'
import { preserveReadings } from './book/watch'
import { refreshSubjects } from './book/world'
import { describeChange } from './book/continuity'
import { expireStaging } from './custom/useStaging'
import { usePreviews, loadBackground } from './custom/previews'
import {
  currentGame,
  gamePatch,
  gameLabel,
  kinds,
  uid,
  views,
  windward,
  createProject,
  startingGame,
  createConcept,
  download,
} from './model'
import { type GameKind, getAIStatus, type AIStatus } from './ai'
import { Icon, Modal, CodexLogo } from './ui'
import { mission } from './director/types'
import Board from './Board'
import { Interview } from './Interview'
import { asset } from './assets'
import { extract } from './art/colors'
import { studioColors, coverColors } from './art/identity'
import { themes, suggestTheme, type Scenery } from './art/scenes'
import { FocusPicker } from './art/FocusPicker'
import { Signature } from './art/Signature'
import { Chat, type Draft } from './Chat'
import { Connection } from './Connection'
const Guide = onDemandDialog('Help & shortcuts', () => import('./workspaces/Guide').then((m) => m.Guide))
const WorkInProgress = onDemandDialog('Work in progress', () =>
  import('./workspaces/WorkInProgress').then((m) => m.WorkInProgress),
)
const Find = onDemandDialog('Project search', () => import('./workspaces/Find').then((m) => m.Find))
const PlayerSetup = onDemandDialog(
  'Player setup',
  () => import('./workspaces/PlayerSetup').then((m) => m.PlayerSetup),
  'Back to export',
)
const MergeReview = onDemandDialog(
  'Review changes',
  () => import('./workspaces/MergeReview').then((m) => m.MergeReview),
  'Back to files',
)
const ExportCheck = lazy(() => import('./workspaces/ExportCheck'))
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
  | 'export-check'
  | 'player'
  | 'progress'
  | 'organize'
  | 'find'
  | 'interview'
  | 'projects'
  | 'settings'
  | 'new'
  | 'help'
  | 'connection'
  | 'history'
  | 'combine'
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
    [jump, focusItem] = useState<{ id: string }>(),
    [selected, select] = useState('')
  const [custom, customize] = useState<string | null>(null),
    [brief, prefill] = useState(''),
    [reference, pin] = useState<string>()
  const [edit, setEdit] = useState<GameEdit>()
  const [initialReads, linkReads] = useState<string[]>()
  const [initialSystem, linkSystem] = useState<string>()
  const [toolProposal, planTool] = useState<string>()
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
  const [chatFocus, focusChat] = useState<{ project: string; message?: string }>()
  const [label, version] = useState('')
  const [exporting, working] = useState(false)
  const [historyWrite, showHistoryWrite] = useState<HistoryWrite>()
  const [operation, showOperation] = useState('')
  const changingWorkspace = useRef(false)
  const [restores, noteRestore] = useState(0)
  const transferring = useRef<AbortController | null>(null)
  const [transfer, progress] = useState('')
  const [transferError, report] = useState('')
  const [inspection, inspectFiles] = useState<Workspace>()
  const [incoming, reviewImport] = useState<{ backup: Backup; match?: Match }>()
  const [previous, remember] = useState<{
    view: View
    tool?: string
    visual?: string
    card?: string
    chat: boolean
  }>({ view: 'canvas', chat: true })
  const [runningPlayer, setRunningPlayer] = useState(false)
  const [playerVersion, resetPlayer] = useState(0)
  const [past, back] = useState<Entry[]>([]),
    [future, forward] = useState<Entry[]>([])
  const importFile = useRef<HTMLInputElement>(null)
  const sideNav = useRef<HTMLDivElement>(null)
  const p = studio.projects.find((t) => t.id === studio.id) || studio.projects[0]
  const overlay = mobile ? (drawer ? 'menu' : chat ? 'chat' : undefined) : undefined
  const studioRef = usePanelFocus(overlay, JSON.stringify([p?.id, space, tool, custom, edit?.id]))
  const workspace = storage.library.get(studio.id)
  const game = p && currentGame(p)
  const visualTools = p?.cartridges?.filter((c) => c.kind === 'tool') || []
  const customTool = visualTools.find((c) => c.id === custom)
  const earlier = p?.cartridges?.filter((c) => c.kind === 'game' && c.id !== game?.id) || []
  const archived = [...storage.library.values()].filter((w) => w.archived)
  const unopened = [...storage.library.values()].filter(
    (w) => !w.archived && !studio.projects.some((q) => q.id === w.id),
  )
  const versions: Version[] = [
    ...(workspace?.versions || []).map((v) => ({ ...v, project: undefined })),
    ...(studio.versions || [])
      .filter((v) => v.project.id === studio.id && !storage.hasVersion(studio.id, v.time, v.label))
      .map((v) => ({ ...v, id: undefined })),
  ].sort((a, b) => b.time - a.time)
  const opened = space === 'play'
  const jobs = usePreviews()
  const gameJob = jobs.find((row) => row.projectId === studio.id && !row.toolId)
  const nextJob = jobs.find(
    (row) =>
      row.projectId === studio.id &&
      (row.toolId
        ? row.toolId !== custom && (row.toolId === 'new-tool' || visualTools.some((t) => t.id === row.toolId))
        : !(opened && (edit || p?.concept))),
  )
  const pending = jobs.some((row) => row.saving || row.volatile || (row.abort && !row.background?.confirmed))
  // The custom player only executes after Start. A poster or game brief is
  // still a workspace, even if an unapplied version is available.
  const playing = opened && (runningPlayer || (!game && !edit && !p?.concept))
  const canReturn = opened && (playing || !!game || !!p?.concept || !!gameJob?.draft)
  const close = () => modal(null)
  const active = game
    ? game.systems?.find((s) => tool === 'system/' + s.key)
    : p && !p.concept && tool === levelId(p.game.kind)
      ? { title: levelNames[p.game.kind] }
      : p?.tools.find((t) => t.id === tool)
  const heading =
    customTool?.title ||
    (custom
      ? 'New custom tool'
      : edit
        ? p.concept
          ? 'Build game'
          : 'Current game'
        : space === 'tools' && active
          ? active.title
          : opened && p?.concept
            ? 'Build game'
            : views[space])
  useLayoutEffect(() => {
    const panel = sideNav.current
    const item = panel?.querySelector<HTMLElement>('[aria-current=page]')
    if (!panel || !item) return
    // A shortcut or search can open an editor below the visible tools.
    const reveal = () => {
      const scroll = panel.scrollHeight > panel.clientHeight ? panel : panel.parentElement
      if (!scroll || scroll.scrollHeight <= scroll.clientHeight) return
      const bounds = scroll.getBoundingClientRect()
      const rect = item.getBoundingClientRect()
      if (rect.top < bounds.top) scroll.scrollTop += rect.top - bounds.top - 4
      else if (rect.bottom > bounds.bottom) scroll.scrollTop += rect.bottom - bounds.bottom + 4
    }
    reveal()
    const observer = new ResizeObserver(reveal)
    observer.observe(panel)
    return () => observer.disconnect()
  }, [space, custom, tool, drawer, p?.id, collapsed, game?.systems?.length, visualTools.length, p?.toolLayout])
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
    document.title = p ? p.name + ' · ' + heading + ' · MunkyLabs' : 'Projects · MunkyLabs'
  }, [p?.name, heading])
  useLayoutEffect(() => {
    // A project switch or restore has exclusive use of the workspace queue.
    // Persist the resulting state once it has settled.
    if (operation) return
    let live = true
    saving('Saving…')
    setSaveError('')
    storage
      .persist(studio, showHistoryWrite)
      .then(() => {
        if (!live) return
        saving('Saved')
        if (storage.disk && studio.versions?.some((v) => storage.hasVersion(v.project.id, v.time, v.label)))
          setStudio((s) => ({
            ...s,
            versions: s.versions?.filter((v) => !storage.hasVersion(v.project.id, v.time, v.label)),
          }))
      })
      .catch((e) => {
        if (live) {
          saving(storage.disk ? 'Disk save failed' : 'Unable to save')
          setSaveError(e.message)
          notify('')
        }
      })
    return () => {
      live = false
    }
  }, [studio, attempt, operation])
  useEffect(() => {
    if (saved === 'Saved' && !pending && !operation) return
    const leaving = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = true
    }
    window.addEventListener('beforeunload', leaving)
    return () => window.removeEventListener('beforeunload', leaving)
  }, [saved, pending, operation])
  useEffect(() => {
    if (notice) {
      const to = window.setTimeout(() => notify(''), 3200)
      return () => clearTimeout(to)
    }
  }, [notice])
  function replace(next: Project) {
    setStudio((s) => ({ ...s, projects: s.projects.map((q) => (q.id === next.id ? next : q)) }))
  }
  function update(patch: Partial<Project>, reason: string, checkpoint?: string) {
    if (reason) {
      back((stack) => [...stack.slice(-39), { project: p, desc: reason }])
      forward([])
    }
    const time = Date.now()
    setStudio((s) => ({
      ...s,
      versions: checkpoint ? [{ project: p, label: checkpoint, time }, ...(s.versions || [])] : s.versions,
      projects: s.projects.map((q) => {
        if (q.id !== p.id) return q
        const r = { ...q, ...patch }
        if (!r.concept && !r.activeGameId && (patch.game || patch.beats)) {
          const targets = mission(r.beats, r.game)
          if (targets.length || r.game.waypoints?.length) r.game = { ...r.game, waypoints: targets }
        }
        if (
          patch.sections ||
          patch.playtests ||
          patch.cartridges ||
          patch.cards ||
          patch.game ||
          patch.beats ||
          'activeGameId' in patch
        )
          r.readings = preserveReadings(q, r, gameFields)
        if (
          r.world &&
          (patch.world ||
            patch.cartridges ||
            patch.sections ||
            patch.cards ||
            patch.beats ||
            patch.references ||
            'tasks' in patch ||
            'playtests' in patch ||
            'experiments' in patch ||
            'activeGameId' in patch)
        )
          r.world = refreshSubjects(r)
        if (reason) {
          const details = describeChange(q, r)
          r.log = [{ reason, at: time, ...(details ? { details } : {}) }, ...q.log.slice(0, 249)]
        }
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
    if (edit && !gameJob) setEdit(undefined)
    if (
      custom &&
      custom !== 'new-tool' &&
      !last.project.cartridges?.some((c) => c.id === custom && c.kind === 'tool')
    )
      customize(null)
    select('')
    notify((dir < 0 ? 'Undid ' : 'Redid ') + last.desc)
  }
  function navigate(v: View, id?: string, objectId?: string) {
    focusItem(objectId ? { id: objectId } : undefined)
    notify('')
    customize(null)
    linkSystem(undefined)
    linkReads(undefined)
    planTool(undefined)
    setEdit(undefined)
    prefill('')
    pin(undefined)
    view(v)
    select(v === 'canvas' && objectId ? objectId : '')
    close()
    show(false)
    if (v === 'tools') pick(id)
    if (v === 'play') {
      if (!opened)
        remember({
          view: space,
          chat,
          tool: space === 'tools' ? tool : undefined,
          visual: custom || undefined,
          card: space === 'canvas' ? selected : undefined,
        })
      talk(false)
    } else if (mobile) talk(false)
    else if (opened) talk(true)
  }
  function togglePlayer() {
    if (!canReturn) return navigate('play')
    if (playing && edit) {
      resetPlayer((v) => v + 1)
      setRunningPlayer(false)
      return
    }
    if (previous.visual && (previous.visual === 'new-tool' || visualTools.some((c) => c.id === previous.visual))) {
      visualTool(previous.visual)
    } else {
      const toolKey =
        previous.tool?.startsWith('system/') && !game?.systems?.some((s) => 'system/' + s.key === previous.tool)
          ? undefined
          : previous.tool
      const card = previous.card && p.cards.some((c) => c.id === previous.card) ? previous.card : undefined
      navigate(previous.view, toolKey, card)
    }
    talk(!mobile && previous.chat)
  }
  function editGame(prompt = '', proposal?: GameEdit, image?: string) {
    navigate('play')
    setEdit(proposal || { id: uid() })
    pin(image)
    prefill(prompt)
    if (!mobile && !game && !p.concept && !proposal && !prompt) talk(true)
  }
  function visualTool(
    id: string,
    prompt = '',
    image?: string,
    systemKey?: string,
    proposal?: string,
    inputs?: string[],
  ) {
    navigate('tools')
    customize(id || null)
    linkSystem(systemKey)
    linkReads(inputs)
    planTool(proposal)
    pin(image)
    prefill(prompt)
    if (id) talk(false)
  }
  function openIdea(card: Project['cards'][number]) {
    const plan = card.toolIdea
    if (!plan) return
    if (!game || plan.game !== game.id) {
      notify('This idea belongs to another game. Make it current to use this brief.')
      return
    }
    const message = card.text?.trim() || card.title
    if (!message.trim() || message.length > 6000) {
      notify('Edit the note to use a brief of 1–6,000 characters.')
      return
    }
    const pending = jobs.some(
      (row) => row.projectId === p.id && row.toolId === (plan.system ? 'new-tool' : undefined),
    )
    if (!plan.system) editGame(pending ? '' : message)
    else {
      const systems = new Set(game.systems?.map((s) => s.key))
      const ready = [plan.system, ...(plan.inputs || [])].every((key) => systems.has(key))
      visualTool(
        'new-tool',
        pending ? '' : message,
        undefined,
        !pending && ready ? plan.system : undefined,
        undefined,
        !pending && ready ? plan.inputs : undefined,
      )
      if (!pending && !ready) notify('The game data changed. Choose the data for this tool again.')
    }
    if (pending) notify('Review the existing preview first. Your brief is on the idea canvas.')
  }
  function resumeWork(target: Destination) {
    close()
    show(false)
    if (target.kind === 'chat') {
      talk(true)
      focusChat({ project: p.id, message: target.message })
      return
    }
    if (target.kind === 'level') return navigate('tools', levelId(p.game.kind))
    if (target.kind === 'editorPlan')
      return navigate('tools', undefined, target.describe ? 'action/describeEditor' : 'plan/')
    if (target.kind === 'data') return navigate('tools', 'system/' + target.key)
    if (target.kind === 'game') {
      if (!opened || !edit) editGame()
    } else if (custom !== target.tool) visualTool(target.tool!)
    if (target.brief) focusItem({ id: 'action/brief' })
  }
  function openResult(hit: SearchResult) {
    const { view, tool, item } = hit
    switch (view) {
      case 'world':
        return navigate('doc', undefined, 'world/' + (item || ''))
      case 'lab':
      case 'checks':
        if (!opened || custom) editGame()
        else {
          close()
          show(false)
          talk(false)
        }
        focusItem({ id: view === 'lab' && item ? 'action/experiment/' + item : 'action/' + view })
        return
      case 'player':
      case 'progress':
      case 'organize':
      case 'help':
      case 'projects':
      case 'connection':
      case 'settings':
      case 'interview':
      case 'files':
      case 'history':
      case 'export':
        show(false)
        modal(view)
        return
      case 'fresh-tool':
        return visualTool('new-tool')
      case 'game':
        return editGame()
      case 'visual':
        return visualTool(tool!)
      case 'preview':
        return tool ? visualTool(tool) : editGame()
      default:
        return navigate(view, tool, item)
    }
  }
  function openTool(id: string) {
    if (id.startsWith('experiment/')) {
      if (!opened || custom) editGame()
      else {
        close()
        show(false)
        talk(false)
      }
      focusItem({ id: 'action/' + id })
      return
    }
    navigate('tools', id)
  }
  function ask(text: string, image?: string) {
    write({ text, image })
    talk(true)
    show(false)
    close()
  }
  function launch(project: Project, remove = false, imported: Backup['versions'] = []) {
    setStudio((s) => ({
      ...s,
      id: project.id,
      demoOpened: s.demoOpened || project.id === 'windward',
      versions: remove
        ? s.versions?.filter((v) => v.project.id !== p.id)
        : imported.length
          ? [...imported, ...(s.versions || [])]
          : s.versions,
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
  async function workspaceAction(message: string, apply: () => Promise<void>) {
    if (changingWorkspace.current) return
    changingWorkspace.current = true
    showOperation(message)
    try {
      await apply()
    } catch (e) {
      close()
      notify((e as Error).message)
    } finally {
      changingWorkspace.current = false
      showOperation('')
    }
  }
  async function openWorkspace(id: string) {
    await workspaceAction('Opening project…', async () => {
      let project: Project
      try {
        project = await storage.load(id)
      } catch (e) {
        const workspace = storage.library.get(id)
        if (!workspace || !unreadable(e)) throw e
        close()
        inspectFiles(workspace)
        return
      }
      if (storage.library.get(id)?.archived) await storage.manage(id, 'unarchive')
      launch(project)
    })
  }
  function openDemo() {
    const existing = studio.projects.find((q) => q.id === 'windward')
    if (existing) launch(existing)
    else if (storage.library.has('windward')) void openWorkspace('windward')
    else launch(windward())
  }
  async function openVersion(v: (typeof versions)[number], restore: boolean) {
    if (restore && !confirm('Restore this version? Your current work will be saved as a separate version.')) return
    await workspaceAction(restore ? 'Restoring version…' : 'Opening a copy…', async () => {
      const snapshot =
        v.project || (restore && v.id ? await storage.restore(p.id, v.id) : await storage.load(p.id, v.id))
      if (restore) {
        const time = Date.now()
        setStudio((s) => {
          const outgoing = s.projects.find((q) => q.id === p.id) || p
          // A late chat reply can arrive while the server checkpoints the
          // outgoing game. Preserve that newer state alongside its disk copy.
          const before = { project: outgoing, label: v.id ? 'Changes during restore' : 'Before restore', time }
          return {
            ...s,
            versions: v.id && outgoing === p ? s.versions : [before, ...(s.versions || [])],
            projects: s.projects.map((q) => (q.id === p.id ? snapshot : q)),
          }
        })
        noteRestore((n) => n + 1)
        back([])
        forward([])
        write({ text: '' })
        navigate('canvas')
      } else {
        const name = (snapshot.name + ' · ' + v.label).slice(0, 100)
        launch({ ...snapshot, id: uid(), name, game: { ...snapshot.game, title: name } })
      }
    })
  }
  async function removeProject() {
    await workspaceAction(storage.disk ? 'Archiving project…' : 'Removing project…', async () => {
      const fallback = unopened.find((w) => !isDemo(w))
      const other = studio.projects.find((q) => q.id !== p.id) || (fallback && (await storage.load(fallback.id)))
      if (storage.disk) await storage.manage(p.id, 'archive')
      else await storage.removeBrowser(p, studio.versions || [])
      if (other) launch(other, true)
      else {
        setStudio((s) => ({
          ...s,
          id: '',
          projects: [],
          versions: s.versions?.filter((v) => v.project.id !== p.id),
        }))
        back([])
        forward([])
        write({ text: '' })
        pick(undefined)
        navigate('canvas')
      }
    })
  }
  async function publishCombined(
    revision: string,
    choices: import('./workspaces/merge').Choices,
    separate?: string[],
  ) {
    if (changingWorkspace.current) throw Error('Wait for the current project operation to finish.')
    changingWorkspace.current = true
    showOperation('Combining both versions…')
    try {
      const { project: combined, versions: browserVersions } = await storage.combine(
        p,
        revision,
        choices,
        separate,
      )
      const time = Date.now()
      setStudio((s) => {
        const current = s.projects.find((q) => q.id === p.id)
        return {
          ...s,
          projects: s.projects.map((q) => (q.id === p.id ? combined : q)),
          versions:
            current && current !== p
              ? [
                  { project: current, time, label: 'Changes during combine' },
                  ...(browserVersions || s.versions || []),
                ]
              : browserVersions || s.versions,
        }
      })
      noteRestore((n) => n + 1)
      back([])
      forward([])
      write({ text: '' })
      navigate('canvas')
      notify('Combined edits. Both originals are in Project history.')
    } finally {
      changingWorkspace.current = false
      showOperation('')
    }
  }
  async function keepBoth() {
    await workspaceAction('Keeping both copies…', async () => {
      const older = await storage.load(p.id)
      if (await sameProject(older, p)) {
        replace(older)
        close()
        notify('The disk copy already matches your edits.')
        return
      }
      const name = copyName(p.name)
      const copy = { ...p, id: uid(), name, game: { ...p.game, title: name } }
      // A failed checkpoint belongs to the recovered edit, never to the other writer.
      setStudio((s) => ({
        ...s,
        versions: s.versions?.map((v) =>
          v.project.id === p.id && !storage.hasVersion(p.id, v.time, v.label)
            ? { ...v, project: { ...v.project, id: copy.id } }
            : v,
        ),
      }))
      replace(older)
      launch(copy)
    })
  }
  function importProject(backup: Backup, name: string) {
    reviewImport(undefined)
    const id = uid()
    const project = { ...backup.project, id, name }
    if (project.name !== backup.project.name && project.game.title === backup.project.name)
      project.game = { ...project.game, title: name }
    const versions = backup.versions.map((v) => ({ ...v, project: { ...v.project, id } }))
    launch(project, false, versions)
    if (versions.length && storage.disk) notify('Keep this tab open until the project is saved.')
    else
      notify(
        'Imported ' +
          name +
          (versions.length
            ? ' with ' + versions.length + (versions.length === 1 ? ' saved version' : ' saved versions')
            : ''),
      )
  }
  function cancelTransfer() {
    transferring.current?.abort()
    transferring.current = null
    progress('')
  }
  async function runTransfer(action: string, status: string, execute: (signal: AbortSignal) => Promise<void>) {
    cancelTransfer()
    close()
    const op = new AbortController()
    transferring.current = op
    progress(status)
    try {
      await execute(op.signal)
    } catch (e) {
      if (!op.signal.aborted) report(action + ' failed. ' + (e as Error).message)
    } finally {
      if (transferring.current === op) cancelTransfer()
    }
  }
  function loadFile(file?: File) {
    if (!file) return
    return runTransfer('Import', 'Checking backup…', async (signal) => {
      const { readBackup, backupLimit } = await import('./workspaces/archive')
      if (file.size > backupLimit) throw Error('Choose a backup under 128 MB.')
      const backup = await readBackup(await file.text())
      signal.throwIfAborted()
      const list = [...studio.projects, ...storage.library.values()]
      const match =
        list.find((q) => q.id === backup.project.id) ||
        list.find((q) => q.name.trim().toLowerCase() === backup.project.name.trim().toLowerCase())
      if (match || backup.versions.length) reviewImport({ backup, match })
      else importProject(backup, backup.project.name)
    })
  }
  function exportHistory() {
    return runTransfer('Backup', 'Preparing full backup…', async (signal) => {
      const { archiveProject } = await import('./workspaces/archive')
      const json = await archiveProject(
        p,
        versions,
        async (v) => {
          signal.throwIfAborted()
          return v.project || storage.load(p.id, v.id)
        },
        (n) => {
          signal.throwIfAborted()
          progress('Reading saved versions · ' + n + ' of ' + versions.length)
        },
      )
      signal.throwIfAborted()
      download(json, p.name + '.munky.history.json')
      notify('Full project backup exported')
    })
  }
  async function exportHTML() {
    working(true)
    try {
      const html = await playableHTML(p)
      download(html, p.name + '.html', 'text/html')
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
      if (!p || document.querySelector('dialog[open]')) return
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        modal('find')
        return
      }
      if (e.key === 'Escape') {
        close()
        show(false)
        if (mobile) talk(false)
      }
      if (overlay || (e.target as HTMLElement).closest('input,textarea,select,[contenteditable=true]')) return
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
  const importer = (
    <>
      {inspection && (
        <FileHealth
          key={inspection.id}
          storage={storage}
          workspace={inspection}
          local={studio.projects.find((q) => q.id === inspection.id)}
          close={() => inspectFiles(undefined)}
          ready={() => {
            inspectFiles(undefined)
            if (inspection.id === p?.id) retry((t) => t + 1)
            else void openWorkspace(inspection.id)
          }}
          restored={(snapshot) => {
            inspectFiles(undefined)
            launch(snapshot)
            notify('Restored the saved version in its project folder.')
          }}
        />
      )}
      {operation && (
        <Modal title="Project files">
          <p role="status" aria-live="polite">
            {operation}
          </p>
        </Modal>
      )}
      {transfer && (
        <Modal title="Project transfer" close={cancelTransfer}>
          <div className="ml-stack">
            <p role="status">{transfer}</p>
            <div className="ml-actions">
              <button className="ml-btn" onClick={cancelTransfer}>
                Cancel
              </button>
            </div>
          </div>
        </Modal>
      )}
      {transferError && (
        <Modal title="Project transfer" close={() => report('')}>
          <p role="alert">{transferError}</p>
        </Modal>
      )}
      {incoming && (
        <ReviewImport
          {...incoming}
          close={() => reviewImport(undefined)}
          accept={(name) => importProject(incoming.backup, name)}
          open={() => {
            const id = incoming.match?.id
            reviewImport(undefined)
            if (!id || id === studio.id) return
            const known = studio.projects.find((q) => q.id === id)
            if (known) launch(known)
            else void openWorkspace(id)
          }}
        />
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
    </>
  )
  const newProject = pop === 'new' && (
    <ProjectEditor key="new" inheritedMode={p?.mode} close={close} launch={launch} modal={modal} update={update} />
  )
  const demo = storage.library.get('windward')
  const available = [...unopened, ...archived].filter((w) => !isDemo(w))
  if (!p)
    return (
      <main className="library-home">
        <header>
          <img src={asset('/munky.svg')} alt="" />
          MunkyLabs
          <div className="library-actions">
            <button className="ml-btn" aria-label="Codex connection" onClick={() => modal('connection')}>
              <i className={'status-light' + (status.available ? ' ready' : '')} />
              {status.checking
                ? 'Checking…'
                : status.available
                  ? status.provider === 'codex'
                    ? 'Codex connected'
                    : 'API connected'
                  : 'Local mode'}
            </button>
            <Icon title="Studio guide" onClick={() => modal('help')}>
              <CircleHelp />
            </Icon>
          </div>
        </header>
        <div className="library-body">
          <div className="library-intro">
            <Signature name="MunkyLabs" />
            <h1>Your projects</h1>
            <p>Start with a game idea. Sketch the world, build a playable scene and shape your own tools.</p>
          </div>
          <div className="library-options">
            <button aria-label="New project" className="library-choice" onClick={() => modal('new')}>
              <Plus />
              <strong>New project</strong>
              <span>Start with a blank canvas</span>
            </button>
            <button
              aria-label="Import project"
              className="library-choice"
              onClick={() => importFile.current?.click()}
            >
              <Import />
              <strong>Import project</strong>
              <span>Open a studio JSON backup</span>
            </button>
          </div>
          {(storage.warning || saveError || notice) && (
            <p role="alert">{saveError || notice || storage.warning}</p>
          )}
          {!!available.length && (
            <section className="ml-list project-list">
              {available.map((w) => (
                <button key={w.id} onClick={() => openWorkspace(w.id)}>
                  {w.archived ? <ArchiveRestore /> : <FolderOpen />}
                  <span>
                    {w.name}
                    <small>{w.archived ? 'Restore project and versions' : 'Open project'}</small>
                  </span>
                </button>
              ))}
            </section>
          )}
          {(!demo || isDemo(demo)) && (
            <button aria-label="Open Windward demo" className="library-demo" onClick={openDemo}>
              <img src={asset('/art/isles.webp')} alt="" />
              <span>
                <strong>Open Windward demo</strong>
                <small>{demo ? 'Reopen the saved demo and its history' : 'Explore a sample 3D flying game'}</small>
              </span>
              <ArrowRight />
            </button>
          )}
          <p className="library-meta">
            <HardDrive size={16} />
            {storage.disk
              ? 'Projects and versions save to folders on this computer.'
              : 'Work saves in this browser. Export a backup to take it with you.'}
          </p>
          {pop === 'connection' && <Connection status={status} check={check} close={close} />}
          {pop === 'help' && <Guide close={close} open={modal} disk={storage.disk} />}
          {importer}
          {newProject}
        </div>
      </main>
    )
  const panel: PanelProps = { project: p, update, navigate, ask, jump }
  const vars = studioColors(p.accent, p.board) as CSSProperties
  const sidebar = (
    <nav
      className={'sidebar' + (drawer ? ' mobile-open' : '') + ' ' + (collapsed ? 'minimized' : '')}
      aria-label="Main navigation"
      id="studio-menu"
    >
      <div className="brand">
        <img src={asset('/munky.svg')} alt="" />
        <span>MunkyLabs</span>
        {mobile && (
          <Icon title="Close menu" data-close-panel="" onClick={() => show(false)}>
            <X />
          </Icon>
        )}
      </div>
      <button
        className={'project-pick' + (p.theme !== 'plain' ? ' has-signature' : '')}
        onClick={() => modal('projects')}
        title="Switch project"
        aria-label={'Switch project · ' + p.name}
      >
        {p.theme !== 'plain' ? (
          <Signature name={p.name} cover={p.theme === 'scene' ? undefined : p.cover} identity={p} />
        ) : (
          <i>
            <Boxes />
          </i>
        )}
        <span>
          {p.name}
          <small>{gameLabel(p)}</small>
        </span>
        <ChevronsUpDown />
      </button>
      <button
        aria-label="Find in project"
        title="Find in project"
        className="mf-open"
        onClick={() => modal('find')}
      >
        <Search />
        <span>Find in project</span>
        <kbd>{navigator.platform.includes('Mac') ? '⌘' : 'Ctrl + '}K</kbd>
      </button>
      <div className="side-scroll" ref={sideNav}>
        <div className="side-section">Workspace</div>
        <div className="nav-buttons">
          <button
            title={p.concept ? 'Build game' : 'Current game'}
            aria-current={opened ? 'page' : undefined}
            onClick={() => {
              if (!opened || !edit) editGame()
            }}
          >
            <Gamepad2 />
            <span>{p.concept ? 'Build game' : 'Current game'}</span>
          </button>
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
        <ProjectTools
          project={p}
          workshop={space === 'tools' && !active && custom === null}
          active={space === 'tools' ? tool : undefined}
          custom={custom}
          organizeTools={() => modal('organize')}
          create={() => (game || p.concept ? visualTool('new-tool') : openTool('create-tool'))}
          open={openTool}
          home={() => navigate('tools')}
          visual={visualTool}
        />
      </div>
      <div className="nav-buttons nav-bottom">
        <button onClick={() => modal('progress')} title="Work in progress" aria-label="Work in progress">
          <NotebookPen />
          <span>Work in progress</span>
        </button>
        <button onClick={() => modal('files')} title="Project files">
          <FolderOpen />
          <span>Project files</span>
        </button>
        <button onClick={() => modal('settings')} title="Studio settings">
          <Settings2 />
          <span>Studio settings</span>
        </button>
        <button className="compact-history" title="Project history" onClick={() => modal('history')}>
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
    <div ref={studioRef} className={'studio' + (p.font === 'Georgia' ? ' editorial' : '')} style={vars}>
      {((mobile && chat) || drawer) && (
        <div
          className="ml-shield mobile-shield"
          onClick={() => {
            show(false)
            talk(false)
          }}
        />
      )}
      {!overlay && (
        <button
          className="ml-btn skip-work"
          onClick={() =>
            studioRef.current?.querySelector<HTMLElement>('main.stage')?.focus({ preventScroll: true })
          }
        >
          Skip to workspace
        </button>
      )}
      {sidebar}
      <div className="work" inert={!!overlay}>
        <header className="top">
          <Icon
            title="Toggle sidebar"
            data-open-panel="menu"
            aria-expanded={mobile ? drawer : !collapsed}
            aria-controls="studio-menu"
            onClick={() => (mobile ? show(!drawer) : collapse(!collapsed))}
          >
            {mobile ? <Menu /> : <PanelLeft />}
          </Icon>
          <span className="divider" />
          <h1>{heading}</h1>
          <button
            className={'saved ' + (saveError ? 'danger' : '')}
            onClick={() => modal('files')}
            title={saveError || workspace?.folder || 'Projects save to this browser'}
          >
            {saved === 'Saved' && !storage.disk ? <CloudCheck /> : <HardDrive />}
            <span>{saved}</span>
          </button>
          <span style={{ flex: 1 }} />
          {nextJob && (
            <button
              className="ml-btn generation-status"
              aria-label="View generation"
              title={
                nextJob.abort
                  ? 'Generation in progress'
                  : nextJob.failed
                    ? 'Review generation issue'
                    : 'Review preview'
              }
              onClick={() => (nextJob.toolId ? visualTool(nextJob.toolId) : editGame('', { id: uid() }))}
            >
              {nextJob.abort ? <LoaderCircle /> : nextJob.failed ? <CircleHelp /> : <Gamepad2 />}
              <span>{nextJob.abort ? 'Building…' : nextJob.failed ? 'Retry' : 'Preview ready'}</span>
            </button>
          )}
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
          <button className="ml-btn primary play" onClick={togglePlayer}>
            {playing ? <Square fill="currentColor" /> : canReturn ? <ArrowLeft /> : <Play fill="currentColor" />}
            {playing ? 'Stop' : canReturn ? 'Back' : p.concept ? 'Prototype' : 'Playtest'}
          </button>
          {!chat && (
            <Icon
              title="Open Codex"
              className="chat-open"
              data-open-panel="chat"
              onClick={(e) => {
                talk(true)
                if (!mobile || e.detail === 0) focusChat({ project: p.id })
              }}
            >
              <CodexLogo />
            </Icon>
          )}
        </header>
        {historyWrite && pop !== 'files' && <SavingHistory write={historyWrite} />}
        {saveError && (
          <aside className="save-issue" role="alert">
            <span>
              <strong>{saved}.</strong> {saveError}
            </span>
            <button className="ml-btn" onClick={() => modal('files')}>
              Review save
            </button>
          </aside>
        )}
        <main key={p.id} aria-label={heading} tabIndex={-1} className={'stage stage-' + space}>
          <PanelBoundary
            location={JSON.stringify([space, custom, tool, edit?.id])}
            title={heading}
            current={() => p}
            exit={
              space === 'canvas'
                ? { label: 'Open design doc', go: () => navigate('doc') }
                : { label: 'Back to idea canvas', go: () => navigate('canvas') }
            }
          >
            <Suspense
              fallback={
                <div className="loading" role="status">
                  Opening {views[space]}…
                </div>
              }
            >
              {custom !== null || (opened && (game || edit || p.concept)) ? (
                <Custom
                  {...panel}
                  toolId={custom || undefined}
                  edit={edit}
                  onPlaying={setRunningPlayer}
                  playerVersion={playerVersion}
                  initialPrompt={brief}
                  initialSystem={initialSystem}
                  initialReads={initialReads}
                  toolProposal={toolProposal}
                  reference={reference}
                  shelf={{
                    versions,
                    ready: saved === 'Saved',
                    issue: saveError,
                    load: async (v) => v.project || storage.load(p.id, v.id),
                    keep: (game, label) => {
                      const project = { ...p, ...gamePatch(p, game) }
                      const entry = { project, label, time: Date.now() }
                      setStudio((s) => ({ ...s, versions: [entry, ...(s.versions || [])] }))
                    },
                  }}
                  onSelect={
                    custom
                      ? visualTool
                      : () => {
                          setEdit(undefined)
                          pin(undefined)
                          prefill('')
                          notify('Game updated')
                        }
                  }
                  connect={() => modal('connection')}
                  status={status}
                />
              ) : space === 'canvas' ? (
                <Board
                  {...panel}
                  selected={selected}
                  select={select}
                  openIdea={openIdea}
                  pending={!!gameJob}
                  prepare={(brief) => editGame(brief, { id: uid() })}
                />
              ) : space === 'art' ? (
                <Art
                  {...panel}
                  status={status}
                  connect={() => modal('connection')}
                  hasPreview={!!gameJob}
                  prepare={(brief) => editGame(brief, { id: uid() })}
                />
              ) : space === 'play' ? (
                <Playtest {...panel} />
              ) : space === 'doc' ? (
                <DesignDoc
                  {...panel}
                  pending={!!gameJob}
                  prepare={(prompt, task) => editGame(prompt, { id: uid(), task: taskTicket(p, task) })}
                  openTool={(id) => visualTool(id)}
                  openExperiment={(id) => openTool('experiment/' + id)}
                  connected={!!status.available}
                  connect={() => modal('connection')}
                  inspectCheck={(id) => {
                    editGame()
                    focusItem({ id })
                  }}
                />
              ) : space === 'tools' ? (
                <Workshop
                  {...panel}
                  status={status}
                  connect={() => modal('connection')}
                  onSelect={pick}
                  initialTool={tool}
                  initialObject={jump?.id}
                  visualTool={visualTool}
                  editGame={editGame}
                  preparePlan={(message, plan) => editGame(message, { id: uid(), plan })}
                />
              ) : (
                <Storyboard
                  {...panel}
                  hasPreview={!!gameJob}
                  develop={(prompt, image) => editGame(prompt, { id: uid(), mission: true }, image)}
                />
              )}
            </Suspense>
          </PanelBoundary>
        </main>
      </div>
      <Chat
        {...panel}
        editGame={editGame}
        visualTool={(prompt, image, system, proposal, inputs) =>
          visualTool('new-tool', prompt, image, system, proposal, inputs)
        }
        key={JSON.stringify([p.id, restores])}
        visible={chat}
        focusRequest={chatFocus?.project === p.id ? chatFocus : undefined}
        selected={selected}
        clear={() => select('')}
        space={space}
        close={() => {
          talk(false)
          if (!mobile)
            requestAnimationFrame(() =>
              studioRef.current?.querySelector<HTMLButtonElement>('.chat-open')?.focus({ preventScroll: true }),
            )
        }}
        settings={() => modal('connection')}
        status={status}
        draft={draft}
        onTool={openTool}
        systemKey={tool?.startsWith('system/') && !custom ? tool.slice(7) : undefined}
      />
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
      {importer}
      {newProject}
      {pop === 'organize' && <ArrangeTools {...panel} close={close} />}
      {pop === 'progress' && (
        <WorkInProgress
          project={p}
          previews={jobs}
          go={resumeWork}
          close={close}
          history={() => modal('history')}
        />
      )}
      {pop === 'find' && <Find project={p} close={close} go={openResult} preview={nextJob || gameJob} />}
      {pop === 'interview' && <Interview {...panel} close={close} />}
      {pop === 'combine' && (
        <MergeReview
          key={p.id}
          project={p}
          inspect={() => storage.inspectConflict(p.id)}
          publish={publishCombined}
          close={() => modal('files')}
        />
      )}
      {pop === 'files' && (
        <ProjectFiles
          project={p}
          navigate={navigate}
          workspace={workspace}
          disk={storage.disk}
          status={saved}
          historyWrite={historyWrite}
          error={saveError}
          warning={storage.warning}
          close={close}
          history={() => modal('history')}
          retry={() => retry((t) => t + 1)}
          combine={storage.needsReview(p.id) ? () => modal('combine') : undefined}
          restoreBrowser={
            storage.removedElsewhere(p.id)
              ? () =>
                  workspaceAction('Saving in this browser…', async () => {
                    const result = await storage.restoreBrowser(p)
                    setStudio((s) => ({ ...s, versions: result.versions }))
                    close()
                  })
              : undefined
          }
          inspect={() => {
            close()
            inspectFiles(workspace)
          }}
          keepEdit={
            saved === 'Saved'
              ? async (entry) => {
                  if (changingWorkspace.current) throw Error('Finish the current project operation first.')
                  changingWorkspace.current = true
                  showOperation('Keeping recovered edits in project history…')
                  try {
                    const recovered = await storage.keepEdit(p, entry)
                    if (recovered) setStudio((s) => ({ ...s, versions: recovered }))
                    modal('history')
                    notify('Recovered edits are in Project history. The current game is unchanged.')
                  } finally {
                    changingWorkspace.current = false
                    showOperation('')
                  }
                }
              : undefined
          }
          blocked={storage.isBlocked(p.id)}
          recover={keepBoth}
        />
      )}
      {pop === 'projects' && (
        <Modal title="Your projects" wide close={close}>
          <Projects
            studio={studio}
            library={storage.library}
            demo={!demo && !studio.projects.some((q) => q.id === 'windward') ? openDemo : undefined}
            open={(id) => {
              if (id === p.id) return close()
              const q = studio.projects.find((q) => q.id === id)
              if (q) launch(q)
              else void openWorkspace(id)
            }}
          />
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
      {pop === 'settings' && <ProjectEditor p={p} close={close} launch={launch} modal={modal} update={update} />}
      {pop === 'connection' && <Connection status={status} check={check} close={close} />}
      {pop === 'history' && (
        <Modal title="Project history" wide close={close}>
          <div className="ml-stack versions">
            <p>
              Compare or play a saved version without changing your project. Open copy creates a separate project.
              {storage.disk && ' Versions are stored in your project folder.'}{' '}
              <button type="button" className="ml-link" onClick={() => modal('progress')}>
                Work in progress
              </button>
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
                  <div className="row version-entry" key={v.id || v.time + '-' + v.label}>
                    <span style={{ flex: 1, overflowWrap: 'anywhere' }}>
                      {v.label}
                      <small>{new Date(v.time).toLocaleString()}</small>
                    </span>
                    <Compare
                      current={p}
                      version={v}
                      load={async () => v.project || storage.load(p.id, v.id)}
                      ready={saved === 'Saved'}
                      restore={() => openVersion(v, true)}
                    />
                    <button className="ml-btn" disabled={saved !== 'Saved'} onClick={() => openVersion(v, true)}>
                      Restore
                    </button>
                    <button className="ml-btn" onClick={() => openVersion(v, false)}>
                      Open copy
                    </button>
                    <Icon
                      title="Delete version"
                      disabled={saved !== 'Saved'}
                      onClick={async () => {
                        if (!confirm('Remove this saved version?')) return
                        await workspaceAction('Removing version…', async () => {
                          if (v.id) await storage.manage(p.id, 'removeVersion', v.id)
                          setStudio((s) => ({
                            ...s,
                            versions: s.versions?.filter(
                              (x) => x.project.id !== p.id || x.time !== v.time || x.label !== v.label,
                            ),
                          }))
                        })
                      }}
                    >
                      <X />
                    </Icon>
                  </div>
                ))}
              </div>
            )}
            {!!earlier.length && (
              <>
                <strong>Earlier games</strong>
                <p>Use a saved game as the current game. Your current version will stay in history.</p>
                <div className="ml-list">
                  {earlier.map((c) => (
                    <div className="row version-entry" key={c.id}>
                      <span style={{ flex: 1, overflowWrap: 'anywhere' }}>
                        {c.title}
                        <small>{c.description}</small>
                      </span>
                      <button
                        className="ml-btn"
                        disabled={saved !== 'Saved'}
                        onClick={() => {
                          update(
                            { activeGameId: c.id, concept: undefined },
                            'Selected ' + c.title,
                            'Before game switch',
                          )
                          navigate('play')
                        }}
                      >
                        Use as current
                      </button>
                    </div>
                  ))}
                </div>
              </>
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
      {pop === 'export-check' && !p.concept && (
        <PanelBoundary
          dialog
          title="Game checks"
          current={() => p}
          exit={{ label: 'Back to export', go: () => modal('export') }}
        >
          <Suspense
            fallback={
              <Modal title="Opening game check" close={() => modal('export')}>
                Preparing local checks…
              </Modal>
            }
          >
            <ExportCheck
              project={p}
              close={close}
              back={() => modal('export')}
              progress={() => modal('progress')}
              setup={() => modal('player')}
              inspect={(id) => {
                editGame()
                focusItem({ id })
              }}
            />
          </Suspense>
        </PanelBoundary>
      )}
      {pop === 'player' && !p.concept && (
        <PlayerSetup key={p.activeGameId || p.game.kind} {...panel} back={() => modal('export')} />
      )}
      {pop === 'export' && (
        <Modal title={'Export ' + p.name} close={close}>
          <div className="ml-list export-list">
            {!p.concept && (
              <button disabled={exporting} onClick={exportHTML}>
                <Gamepad2 />
                <span>
                  {exporting ? 'Building game…' : 'Playable game · ' + (game?.title || gameLabel(p))}
                  <small>Standalone HTML, ready to play offline</small>
                </span>
                <Download />
              </button>
            )}
            {!p.concept && (
              <button type="button" aria-label="Player setup" onClick={() => modal('player')}>
                <MonitorPlay />
                <span>
                  Player setup<small>Preview the game, choose a start screen and touch controls</small>
                </span>
                <ArrowRight />
              </button>
            )}
            {!p.concept && (
              <button type="button" aria-label="Check saved game" onClick={() => modal('export-check')}>
                <ClipboardCheck />
                <span>
                  Check saved game<small>Build the file, test startup and run saved playtests locally</small>
                </span>
                <ArrowRight />
              </button>
            )}
            <button
              onClick={() => {
                download(JSON.stringify(p), p.name + '.munky.json')
                close()
              }}
            >
              <Boxes />
              <span>
                Studio project<small>Current version with source, assets, notes and chat</small>
              </span>
              <Download />
            </button>
            <button onClick={exportHistory}>
              <History />
              <span>
                Full backup
                <small>
                  Editable project and {versions.length} saved {versions.length === 1 ? 'version' : 'versions'} in
                  one JSON file
                </small>
              </span>
              <Download />
            </button>
            <button
              onClick={() => {
                exportBook(p)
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
            <button className="ml-btn primary" disabled={saved !== 'Saved'} onClick={removeProject}>
              {storage.disk ? 'Archive project' : 'Delete project'}
            </button>
          </div>
        </Modal>
      )}
      {pop === 'help' && (
        <Guide
          project={p}
          area={space === 'play' && !playing ? (custom ? 'tools' : 'build') : space}
          custom={custom || undefined}
          openTool={(id) => visualTool(id)}
          systemKey={space === 'tools' && tool?.startsWith('system/') ? tool.slice(7) : undefined}
          close={close}
          disk={storage.disk}
          open={modal}
          navigate={navigate}
          build={() => editGame()}
        />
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

function ProjectEditor({
  p,
  inheritedMode,
  close,
  launch,
  update,
  modal,
}: {
  p?: Project
  inheritedMode?: Project['mode']
  close: () => void
  launch: (p: Project) => void
  update: PanelProps['update']
  modal: (p: Pop) => void
}) {
  const creating = !p
  const [guided, guide] = useState(false)
  const [suggested, style] = useState(creating)
  const [matchError, matchIssue] = useState('')
  const [samples, setSamples] = useState<string[]>([])
  const [name, set] = useState(creating ? '' : p.name),
    [desc, describe] = useState(creating ? '' : p.description)
  const [kind, choose] = useState<GameKind | 'concept'>(creating || p.concept ? 'concept' : p.game.kind)
  const source = !creating && currentGame(p)
  const [useSource, setSource] = useState(!!source)
  const [accent, paint] = useState(creating ? themes[0].accent : p.accent),
    [board, tint] = useState(creating ? themes[0].board : p.board)
  const [font, type] = useState(creating ? 'Inter' : p.font),
    [plain, hide] = useState(!creating && p.theme === 'plain')
  const [backdrop, selectScene] = useState<Scenery>(p?.backdrop || 'hills')
  const [coverFocus, frameCover] = useState(p?.coverFocus)
  const [useCover, preferCover] = useState(p?.theme !== 'scene')
  const cover = useCover ? p?.cover : undefined
  function guess(v: string) {
    describe(v)
    if (suggested) useTheme(suggestTheme(name + ' ' + v))
  }
  function useTheme(t: (typeof themes)[number]) {
    selectScene(t.scene)
    paint(t.accent)
    tint(t.board)
    type(t.font)
  }
  async function matchCover() {
    if (!p) return
    try {
      const palette = await extract(p.cover)
      const next = coverColors(palette)
      if (!next) throw Error()
      setSamples(palette)
      paint(next.accent)
      tint(next.board)
      style(false)
      hide(false)
      preferCover(true)
      matchIssue('')
    } catch {
      matchIssue('Could not sample this cover. Try a different reference in Art direction.')
    }
  }
  function submit() {
    const title = name.trim() || 'Untitled project'
    if (creating) {
      const project =
        kind === 'concept'
          ? createConcept(title, desc.trim(), accent, board, inheritedMode)
          : createProject(title, desc.trim(), kind, accent, board, inheritedMode)
      launch({ ...project, font, backdrop })
      if (guided) modal('interview')
    } else {
      update(
        {
          name: title,
          description: desc.trim(),
          board,
          accent,
          font,
          theme: plain ? 'plain' : !useCover && p.cover ? 'scene' : 'art',
          backdrop,
          coverFocus,
          activeGameId: useSource ? p.activeGameId : undefined,
          concept: kind === 'concept' ? true : undefined,
          game:
            !useSource && (p.concept || kind !== p.game.kind) && kind !== 'concept'
              ? startingGame(title, kind, accent)
              : { ...p.game, title },
        },
        'Updated studio settings',
        p.concept && kind !== 'concept'
          ? 'Before first game'
          : !useSource && (source || (!p.concept && kind !== p.game.kind))
            ? 'Before game switch'
            : undefined,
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
            onChange={(e) => {
              set(e.target.value)
              if (suggested) useTheme(suggestTheme(e.target.value + ' ' + desc))
            }}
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
          {creating ? 'Starting game' : 'Current game'}
          <select
            value={useSource ? 'custom' : kind}
            onChange={(e) => {
              setSource(e.target.value === 'custom')
              if (e.target.value === 'custom') return
              choose(e.target.value as GameKind | 'concept')
            }}
          >
            {(creating || p.concept) && <option value="concept">Blank project</option>}
            {source && <option value="custom">Custom game · {source.title}</option>}
            {Object.entries(kinds).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <small>
            {kind === 'concept'
              ? 'Start with your ideas. Build a game with Codex or choose a template later.'
              : creating
                ? 'Start with a playable template. Change it anytime.'
                : source
                  ? 'Switching to a built-in game saves the previous game in history.'
                  : 'Captured routes stay attached to their original game type and world seed.'}
          </small>
        </label>
        <div className="ml-stack identity">
          <strong>Studio style</strong>
          <div className="ml-look" style={studioColors(accent, board) as CSSProperties}>
            {!plain && (
              <Signature
                name={name.trim() || 'My studio'}
                cover={cover}
                identity={{ accent, backdrop, coverFocus }}
              />
            )}
            <strong style={{ fontFamily: font === 'Georgia' ? 'Georgia, serif' : 'inherit' }}>
              {name.trim() || 'My studio'}
            </strong>
            <i>Preview</i>
          </div>
          <div className="themes">
            {themes.map((t) => (
              <button
                key={t.name}
                type="button"
                title={t.name}
                aria-pressed={accent === t.accent && backdrop === t.scene && board === t.board && font === t.font}
                onClick={() => {
                  style(false)
                  useTheme(t)
                }}
              >
                <span
                  className="ml-style-chip"
                  style={{ borderColor: accent === t.accent && backdrop === t.scene ? t.accent : undefined }}
                >
                  <Signature name="Studio" identity={{ accent: t.accent, backdrop: t.scene }} />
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
            <label>
              Headings
              <select
                value={font}
                onChange={(e) => {
                  style(false)
                  type(e.target.value)
                }}
              >
                <option value="Inter">Inter</option>
                <option value="Georgia">Georgia</option>
              </select>
            </label>
          </div>
          {!plain && (
            <div className="theme-edits ml-pattern">
              {p?.cover && (
                <label className="ml-use-cover">
                  <input type="checkbox" checked={useCover} onChange={() => preferCover(!useCover)} />
                  Use project cover
                </label>
              )}
              {cover ? (
                <FocusPicker picture={cover} point={coverFocus} change={frameCover} />
              ) : (
                <label>
                  Scenery
                  <select
                    value={backdrop}
                    onChange={(e) => {
                      style(false)
                      selectScene(e.target.value as Scenery)
                    }}
                  >
                    {themes.map((t, i) => (
                      <option key={t.scene} value={t.scene}>
                        {['Hills', 'Coast', 'Forest', 'Orbit', 'City'][i]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          )}
          {!creating && (
            <label className="ml-use-cover">
              <input type="checkbox" checked={!plain} onChange={() => hide(!plain)} /> Show project art in the
              sidebar and game player
            </label>
          )}
        </div>
        {!creating && p.cover && (
          <button type="button" className="ml-btn" onClick={matchCover}>
            <Palette />
            Match studio colors to cover art
          </button>
        )}
        {matchError && <p role="alert">{matchError}</p>}
        {samples.length > 0 && (
          <div className="ml-sampled">
            Choose an accent
            {samples.map((color) => (
              <button
                key={color}
                type="button"
                title={color}
                aria-label={'Use ' + color}
                aria-pressed={accent === color}
                style={{ backgroundColor: color }}
                onClick={() => paint(color)}
              />
            ))}
          </div>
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
void expireStaging()
Promise.all([storage.start(), loadBackground()]).then(
  ([initial, lost]) => {
    if (lost)
      storage.warning = [
        storage.warning,
        'A temporary preview expired or could not be recovered. Your saved projects are unchanged.',
      ]
        .filter(Boolean)
        .join(' ')
    root.render(
      <PanelBoundary current={() => storage.openProject()}>
        <Main initial={initial} />
      </PanelBoundary>,
    )
  },
  () => root.render(<p>Could not open your projects. Reload the studio to retry.</p>),
)
