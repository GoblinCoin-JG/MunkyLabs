import { plansAfterApply, planProblem, samePlan } from './workshop/plans'
import { LocalStarts } from './workshop/EditorPlans'
import { PlanPicker } from './workshop/PlanPicker'
import { GitMerge } from 'lucide-react'
import { Reconcile } from './custom/ReconcileDialog'
import { originalVersion } from './custom/reconcile'
import { missionData, missionKey } from './director/mission'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowUp,
  Box,
  Music2,
  Check,
  Copy,
  Download,
  Gamepad2,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Pencil,
  RotateCcw,
  Shapes,
  Trash2,
  X,
  ImagePlus,
  Images,
} from 'lucide-react'
import { ModelOptions } from './ai/CodexSettings'
import { RequestPreview, previewGeneration } from './ai/RequestPreview'
import { type AIStatus } from './ai'
import { cartridgeHTML, type Cartridge } from './engine/cartridge'
import type { PanelProps } from './types'
import { currentGame, chooseImage, download, gameLabel, gamePatch, photo, spaceFor, uid } from './model'
import { CodexLogo, Icon, Modal } from './ui'
import type { GameEdit } from './custom/context'
import { StartupCheck } from './custom/StartupCheck'
import { useAdjustments } from './custom/useAdjustments'
import { stagingTarget, type Selection } from './custom/staging'
import { useStaging } from './custom/useStaging'
import { ResumeFiles } from './custom/ResumeFiles'
import { buildTarget, useBrief } from './custom/useBrief'
import { useToolPlan, EarlierConnections } from './custom/ToolPlan'
import {
  choosePass,
  offerRepair,
  sameChecks,
  markPreview,
  previewBase,
  type PreviewInput,
  startPreview,
  forgetPreview,
  cancelPreview,
  usePreviews,
} from './custom/previews'
import { EditorLinks } from './workshop/ToolCatalog'
import { PlayableLayout } from './workshop/PlayableLayout'
import type { Layout } from './engine/cartridge/motion'
import { validateInteractions, interactionData } from './workshop/interactions'
import { TemplateGallery } from './custom/TemplateGallery'
import { Preview } from './workshop/Preview'
import './workshop/workshop.css'
import { Lab, type Shelf } from './custom/Lab'
import { Columns2 } from 'lucide-react'
import { validIdeas } from './ai/passes'
import { PassPicker, RunOptions, RunProgress } from './custom/Generation'
import Stage from './custom/Stage'
import { validateStory } from './canvas/storyData'
import { TaskReview, useTaskReview } from './book/TaskReview'
import { linkedChecks, taskChecks } from './book/results'
import { LinkedChecks } from './book/LinkedChecks'
import { canvasVersion, planPaths, pathPatch } from './canvas/connection'
import { Checks } from './checks/Checks'
import { FlaskConical } from 'lucide-react'
import Changes, { ImpactList } from './custom/Changes'
import { impact, type Impact } from './book/continuity'
import Artwork from './custom/Artwork'
import MediaPanel from './custom/Media'
import type { Media } from './engine/cartridge/media'
import { SystemReview } from './workshop/SystemReview'
import { bindingCurrent, resolveEditor, editorBrief, logicVersion, logicChanged } from './workshop/systems'
import { systemSummary, editableExtras, readOnlyExtras } from './engine/cartridge/systems'
import { Connections } from './custom/Connections'
import { withGameValues, resolveLinks } from './custom/bindings'
import { FrameEditor } from './director/FrameEditor'
import { describeBeat, type Beat } from './director/types'
import type { CartridgeScene } from './engine/cartridge'
import './director/director.css'
import { loom } from './custom/loom'
import './custom/custom.css'

type Build = Cartridge & { kind: 'game' | 'tool' }
type Props = PanelProps & {
  status: AIStatus
  onPlaying: (running: boolean) => void
  playerVersion: number
  shelf: Shelf
  connect: () => void
  toolId?: string
  edit?: GameEdit
  initialPrompt?: string
  initialSystem?: string
  initialReads?: string[]
  toolProposal?: string
  reference?: string
  onSelect: (id: string) => void
}

export default function Custom(props: Props) {
  const { toolId, project, edit } = props
  const entry = toolId
    ? project.cartridges?.find((c) => c.kind === 'tool' && c.id === toolId)
    : currentGame(project)
  const target = currentGame(project)
  const saved = useMemo(
    () => (entry?.kind === 'tool' ? withGameValues(project, entry) : entry),
    [entry, target, project.toolBindings],
  )
  return (
    <div className="ct-root">
      <Editor
        key={JSON.stringify([project.id, toolId, edit?.id, entry?.id, props.toolProposal, props.initialSystem])}
        {...props}
        saved={saved}
      />
    </div>
  )
}

function Editor({
  jump,
  onPlaying,
  playerVersion,
  project,
  update,
  ask,
  navigate,
  toolId,
  edit,
  initialPrompt,
  initialSystem,
  initialReads,
  toolProposal,
  shelf,
  reference,
  onSelect,
  status,
  connect,
  saved,
}: Props & { saved?: Build }) {
  const game = !toolId
  const kind = game ? 'game' : 'tool'
  const demo = loom
  const concept = game && !!project.concept
  const [resume, participate] = useState(!!edit || !!toolId || concept)
  const jobs = usePreviews()
  const outstanding = jobs.find((v) => v.projectId === project.id && v.toolId === toolId)
  const job = resume ? outstanding : undefined
  const [playLayout, openLayout] = useState<Layout>()
  const [templates, showTemplates] = useState(false)
  const [example, setDraft] = useState<Build>()
  const baseSource = useMemo(
    () => previewBase(project, toolId, saved),
    [project.name, project.description, project.concept, project.game, toolId, saved],
  )
  const original = job?.draft || example
  const [merging, merge] = useState<{ draft: Build; saved: Build }>()
  const [resolution, resolve] = useState<{ original: Build; latest: string; game: Build }>()
  const combined =
    resolution && resolution.original === original && resolution.latest === baseSource
      ? resolution.game
      : undefined
  const draft = combined || original
  const broken = !combined && !!job?.broken
  const [withPaths, includePaths] = useState(true)
  const pathPlan = useMemo(
    () => (job?.canvas ? planPaths(project, job.paths || []) : undefined),
    [job?.canvas, job?.paths, project],
  )
  const pathChecks = pathPlan?.adding || []
  const canvasChanged = useMemo(
    () => !!job?.canvas && job.canvas.version !== canvasVersion(project),
    [job?.canvas, project],
  )
  const selectedGame = currentGame(project)
  const [target, chooseTarget] = useState(
    initialSystem || job?.editor?.system.key || job?.draft?.editor?.system.key || '',
  )
  const [readKeys, selectReadKeys] = useState<string[] | undefined>(job ? undefined : initialReads)
  const tuning = useAdjustments(project.id, draft || saved, !!draft)
  const [writeKeys, selectWriteKeys] = useState<string[]>()
  function resetAccess() {
    selectReadKeys(undefined)
    selectWriteKeys(undefined)
  }
  const { changes, candidate, extras, adjust, propose } = tuning
  const [run, restartTool] = useState(0)
  const dataLink = draft?.editor || job?.editor
  const plan = useMemo(
    () =>
      game
        ? missionData(
            project.beats,
            saved?.systems?.find((s) => s.key === missionKey),
          )
        : undefined,
    [game, project.beats, saved],
  )
  const [selectedPlans, selectPlans] = useState<string[]>(job?.plans?.map((s) => s.key) || edit?.plans || [])
  const [attachMission, includeMission] = useState(!!edit?.mission || !!job?.mission)
  const targetSystem = selectedGame?.systems?.find((s) => s.key === target)
  const [dimension, dimensionSelect] = useState('Auto')
  const brief = useBrief(
    project.id,
    buildTarget(toolId, saved?.id),
    (job?.abort ? job.retry : undefined) || initialPrompt,
    job?.retry || (!draft && concept ? project.description || project.sections[0]?.body.slice(0, 4000) || '' : ''),
  )
  const { text, write } = brief
  const awaiting = useRef(!!job?.abort)
  const request = draft ? job?.prompt : undefined
  const [image, attach] = useState(reference || (job?.retry ? job.image : undefined))
  const [adapting, adapt] = useState(concept || !!reference || !!initialPrompt || !!job || !!brief.previous)
  const [checkingGame, inspectGame] = useState(false)
  const [lab, showLab] = useState<boolean | string>(false)
  const [recording, recorded] = useState(false)
  const [mediaOpen, showMedia] = useState(false)
  const [media, stageMedia] = useState<Media | undefined>(job?.media)
  const [artwork, showArtwork] = useState(false)
  const [art, stageArt] = useState<Build['assets']>(job?.assets)
  const missionChanged = !!job?.mission && JSON.stringify(job.mission) !== JSON.stringify(plan)
  const logicStale = logicChanged(selectedGame, dataLink)
  const staleMessage = canvasChanged
    ? 'The canvas path changed.'
    : missionChanged
      ? 'The storyboard mission changed.'
      : logicStale
        ? 'The game logic or settings changed.'
        : 'The original changed.'
  const stale =
    !!job &&
    ((!combined && job.base !== baseSource) ||
      canvasChanged ||
      logicStale ||
      missionChanged ||
      (!!dataLink && !bindingCurrent(project, dataLink)))
  const baseline = useMemo(() => {
    if (
      !stale ||
      !game ||
      !saved ||
      !job?.draft ||
      job.draft.id !== saved.id ||
      job.canvas ||
      dataLink ||
      missionChanged ||
      job.base === baseSource
    )
      return
    return originalVersion(job.base, saved)
  }, [stale, game, saved, job, dataLink, missionChanged, baseSource])
  const proposal = job?.proposal || toolProposal
  const [passes, choosePasses] = useState(0)
  const [ideas, editIdeas] = useState([
    'Make it immediate and easy to control.',
    'Give it more weight and momentum.',
    'Try a surprising but intuitive alternative.',
  ])
  const pending = !!job?.abort
  const progress = job?.background
  const hasPasses = !!progress?.record.steps.length
  const [notice, notify] = useState('')
  const [error, report] = useState('')
  const [frame, direct] = useState<{
    beat: Beat
    scene?: CartridgeScene
    targets?: import('./engine/cartridge/targets').ScreenTarget[]
  }>()
  const [checked, check] = useState<'idle' | 'passed' | 'failed'>('idle')
  const [elapsed, tick] = useState(0)
  useEffect(() => {
    if (!pending) return
    const start = job?.started || Date.now()
    tick(Math.floor((Date.now() - start) / 1000))
    const id = setInterval(() => tick(Math.floor((Date.now() - start) / 1000)), 1000)
    return () => clearInterval(id)
  }, [pending, job?.started])
  const [dismissed, dismiss] = useState<string>()
  const promptError = dismissed === job?.failed ? undefined : job?.failed
  const [exporting, exportBusy] = useState(false)
  const [modal, open] = useState<'delete' | 'rename' | 'leave' | null>(null)
  const input = useRef<HTMLTextAreaElement>(null)
  const upload = useRef<HTMLInputElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const builds = project.cartridges || []
  const [comparison, compare] = useState(false)
  const [focus, setFocus] = useState<Build>()
  const focusButton = useRef<HTMLButtonElement>(null)
  const comparing = comparison && !!saved && !!draft
  const proposed = draft || saved
  const source = comparing ? saved : proposed
  const working = useMemo(
    () =>
      proposed && {
        ...proposed,
        controls: proposed.controls.map((c) => ({ ...c, value: changes[c.key] ?? c.value })),
      },
    [proposed, changes],
  )
  const active = comparing ? saved : working
  const focused = !!focus && focus === source && game && !pending
  function exitFocus() {
    setFocus(undefined)
    requestAnimationFrame(() => {
      panel.current?.closest('.ct-root')?.scrollTo({ top: 0 })
      focusButton.current?.focus({ preventScroll: true })
    })
  }
  useEffect(() => {
    if (!focused) return
    const host = panel.current
    host?.closest('.ct-root')?.scrollTo({ top: 0 })
    const control =
      host?.querySelector<HTMLElement>('.ct-start button') || host?.querySelector<HTMLElement>('.ct-screen canvas')
    control?.focus({ preventScroll: true })
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog[open], .work[inert]'))
        return
      event.preventDefault()
      exitFocus()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [focused])
  useEffect(() => {
    setFocus(undefined)
  }, [playerVersion, source])
  const staged = useStaging(stagingTarget(project.id, toolId, saved?.id), proposed)
  function selectFiles(values: Selection, keep = true) {
    stageArt(values.assets)
    stageMedia(values.media)
    if (keep) staged.keep(values)
  }
  const [startup, verify] = useState<{
    item: Build
    label: string
    owner: typeof project
    source?: Build
    active?: Build
  }>()
  const [confirmation, confirm] = useState<{
    item: Build
    label: string
    items: Impact[]
    owner: typeof project
    active?: Build
  }>()
  function effects(item: Build) {
    const next = game
      ? { ...project, ...gamePatch(project, item) }
      : { ...project, cartridges: builds.map((c) => (c.id === item.id ? item : c)) }
    return impact(project, next)
  }
  const warnings = useMemo(() => (draft && working ? effects(working) : []), [draft, working, project])
  const rules = project.sections.filter((s) => s.locked)
  const sprites = art ?? active?.assets ?? []
  const selectedMedia = media ?? { models: active?.models, sounds: active?.sounds }
  const assigned = [...(selectedMedia.models || []), ...(selectedMedia.sounds || [])]
  useEffect(() => {
    if (!initialPrompt || job) return
    input.current?.focus({ preventScroll: true })
    const frame = requestAnimationFrame(() => input.current?.form?.scrollIntoView({ block: 'center' }))
    return () => cancelAnimationFrame(frame)
  }, [initialPrompt])
  const bound = active?.editor
  const bindingLive = resolveEditor(project, bound)
  const openEditor =
    draft || pending || art || media || image || tuning.temporary || candidate
      ? undefined
      : (key: string) => navigate('tools', 'system/' + key)
  const reconnect = !!bound && !bindingLive && !draft
  const editorTarget = game ? undefined : !active || reconnect ? targetSystem : bindingLive
  const otherSystems = editorTarget ? (selectedGame?.systems || []).filter((s) => s.key !== editorTarget.key) : []
  const previousAccess = job?.retry ? job.editor : bound || job?.editor
  const requestedKeys = readKeys ?? previousAccess?.inputs?.map((s) => s.key) ?? []
  const editableKeys = writeKeys ?? previousAccess?.editableInputs ?? []
  const inputs = otherSystems.filter((s) => requestedKeys.includes(s.key))
  const editableInputs = inputs.map((s) => s.key).filter((key) => editableKeys.includes(key))
  const links = useToolPlan(project.id, toolId, selectedGame, active && !reconnect ? bindingLive?.key : undefined)
  const earlier = !job && !draft && links.plan
  const needsTarget = (reconnect && !targetSystem) || !!earlier
  function connectData(key: string, reads: string[], edits: string[]) {
    chooseTarget(key)
    selectReadKeys(reads)
    selectWriteKeys(edits)
    links.keep(key, reads, edits)
  }
  const edited =
    !!candidate &&
    candidate.key === bound?.system.key &&
    (!!extras?.length || JSON.stringify(candidate.value) !== JSON.stringify(bound?.system.value))
  const showingProposal = edited && !!bindingLive && !draft && !game
  const linked = !game && !draft && active && resolveLinks(project, active)
  const dirty = active?.controls.some((c, i) => c.value !== source?.controls[i].value)
  const prepared = game ? project.editorPlans || [] : []
  const localLayout =
    concept &&
    draft &&
    job?.draft === draft &&
    !job.started &&
    !job.background &&
    !draft.modules?.length &&
    job.plans?.length === 1
      ? interactionData(draft)?.layout
      : undefined
  const canReviseLayout =
    localLayout && prepared.some((plan) => samePlan(plan, localLayout)) && !stale && !pending && !recording
  const fixedPlans =
    game && draft
      ? job?.plans?.filter((p) => draft.systems?.some((s) => s.key === p.key && samePlan(p, s))) || []
      : []
  const included = [
    ...fixedPlans,
    ...prepared.filter((p) => selectedPlans.includes(p.key) && !fixedPlans.some((s) => s.key === p.key)),
  ]
  const planIssue = planProblem(proposed, included, attachMission ? plan : undefined)
  const canExplore =
    !included.length && !!game && !!saved && !draft && !art && !media && !dirty && !attachMission && !comparing
  const exploring = passes === -1 && canExplore
  const unavailable = pending || recording || stale
  const labDisabled = unavailable || comparing || broken || checked === 'failed' || (!!outstanding && !resume)
  useEffect(() => {
    if (jump?.id !== 'action/brief') return
    setFocus(undefined)
    adapt(true)
    const frame = requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true })
      input.current?.form?.scrollIntoView({ block: 'center' })
    })
    return () => cancelAnimationFrame(frame)
  }, [jump])
  useEffect(() => {
    if (!game || !jump?.id || !saved) return
    const preset = jump.id.startsWith('action/experiment/') ? jump.id.slice('action/experiment/'.length) : ''
    const lab = jump.id === 'action/lab' || !!preset
    const checks =
      jump.id === 'action/checks' || project.playtests?.some((c) => c.id === jump.id && c.gameId === saved.id)
    if (!lab && !checks) return
    if (recording) notify('Finish recording before opening another player.')
    else if (lab ? labDisabled : unavailable) notify('Review the current generation first.')
    else if (lab) showLab(preset || true)
    else inspectGame(true)
  }, [jump])
  const seedPrompt = concept
    ? 'What does the player do, and how do they know they’ve succeeded?'
    : game
      ? 'Describe the mechanic, controls or visuals you want to change in ' + project.name + '…'
      : 'Create an interactive particle fountain. Let me move the source with my pointer and tune gravity, spread and color.'

  useEffect(() => {
    // Consume only a response we were waiting for. Picking a different pass
    // or revisiting a finished draft must leave the next brief alone.
    if (!awaiting.current || job?.abort) return
    awaiting.current = false
    if (!job?.draft || job.failed || job.retry) return
    write('')
    resetAccess()
    attach(undefined)
    stageArt(undefined)
    stageMedia(undefined)
    setDraft(undefined)
    panel.current?.closest('.ct-root')?.scrollTo({ top: 0 })
  }, [job?.draft, job?.abort, job?.failed])
  useEffect(() => {
    if (!stale) return
    stageArt(undefined)
    showArtwork(false)
    stageMedia(undefined)
    showMedia(false)
    attach(undefined)
  }, [stale])
  useEffect(() => {
    if (!notice) return
    const id = setTimeout(() => notify(''), 3200)
    return () => clearTimeout(id)
  }, [notice])
  useEffect(() => {
    report('')
  }, [saved])
  function previewCombination(game?: Build) {
    merge(undefined)
    compare(false)
    check('idle')
    report('')
    resolve(game && original ? { original, latest: baseSource, game } : undefined)
    panel.current?.closest('.ct-root')?.scrollTo({ top: 0 })
  }
  const ticket = game ? (job ? job.task : edit?.task) : undefined
  const work = useTaskReview(project, ticket, game && (draft || dirty) ? working : undefined)
  const taskInfo =
    ticket && !comparing && !pending ? (
      <TaskReview review={work} open={(id) => navigate('doc', undefined, 'production/' + id)} />
    ) : null
  function review(next?: Build) {
    work.reset()
    resolve(undefined)
    merge(undefined)
    if (job) forgetPreview(project.id, toolId)
    compare(false)
    setDraft(next)
    resetAccess()
    stageArt(undefined)
    stageMedia(undefined)
    check('idle')
    tuning.clear()
    report('')
    dismiss(undefined)
    panel.current?.closest('.ct-root')?.scrollTo({ top: 0 })
  }
  function save(item: Build, label: string, approved = false) {
    if (comparing || stale || pending || (draft && (broken || checked === 'failed'))) return
    if (game) {
      try {
        validateStory(item)
        validateInteractions(item)
      } catch (e) {
        report((e as Error).message)
        return
      }
    }
    if (!approved && (game || saved)) {
      const items = effects(item)
      if (items.length) {
        confirm({ item, label, items, owner: project, active })
        return
      }
    }
    confirm(undefined)
    const filesChanged =
      source && (item.assets !== source.assets || item.models !== source.models || item.sounds !== source.sounds)
    if (((draft || dirty) && item === active) || filesChanged) {
      verify({ item, label, owner: project, source, active })
      return
    }
    commit(item, label)
  }
  function commit(item: Build, label: string) {
    if (game) {
      let change: ReturnType<typeof work.apply>
      try {
        change = work.apply(item)
      } catch (e) {
        report((e as Error).message)
        return
      }
      staged.applied(item)
      const suffix = change.task ? ' · ' + change.task.title : ''
      update(
        {
          ...gamePatch(project, item),
          ...change.patch,
          ...plansAfterApply(project.editorPlans, job?.plans, item),
          ...(job?.canvas && draft?.id === item.id
            ? pathPatch(project, item, job.canvas, job.paths || [], withPaths)
            : {}),
          ...(draft && proposal
            ? { messages: project.messages.map((m) => (m.id === proposal ? { ...m, applied: true } : m)) }
            : {}),
        },
        label + ' ' + item.title + suffix,
        (concept ? 'Before first game' : 'Before game edit') + suffix,
      )
      review()
      onSelect('')
      return
    }
    staged.applied(item)
    const next = saved ? builds.map((c) => (c.id === saved.id ? { ...item, id: saved.id } : c)) : [...builds, item]
    const accepted =
      job?.draft && job.proposal
        ? { messages: project.messages.map((m) => (m.id === job.proposal ? { ...m, applied: true } : m)) }
        : {}
    update({ cartridges: next, ...accepted }, label + ' ' + item.title, saved ? 'Before tool edit' : undefined)
    review()
    notify('Saved in ' + project.name)
    if (!saved) onSelect(item.id)
  }
  function duplicate() {
    if (!active) return
    const next = { ...active, title: active.title.slice(0, 92) + ' copy', id: uid() }
    update({ cartridges: [...builds, next] }, 'Duplicated ' + active.title)
    onSelect(next.id)
  }
  function prefill(prompt: string, keep = false) {
    setFocus(undefined)
    if (keep) brief.edit(prompt)
    else write(prompt)
    dismiss(job?.failed)
    requestAnimationFrame(() => {
      input.current?.focus({ preventScroll: true })
      input.current?.form?.scrollIntoView({ block: 'center' })
    })
  }

  function buildInput(continuing = false): PreviewInput {
    const message =
      continuing && progress
        ? progress.record.prompt
        : concept && !active && dimension !== 'Auto' && text.trim()
          ? 'Create a ' + dimension + ' game. ' + text.trim()
          : text.trim()
    return {
      message,
      passes: status.background
        ? continuing
          ? progress?.record.total
          : exploring
            ? ideas.length
            : Math.max(0, passes)
        : undefined,
      ideas: !continuing && exploring ? ideas : undefined,
      resume: continuing,
      task: continuing && progress ? progress.record.task : ticket,
      mission: game && attachMission ? plan : undefined,
      plans: continuing && progress ? progress.record.plans : included.length ? included : undefined,
      toolId,
      image: continuing && progress ? progress.record.image : image,
      previous: continuing && progress?.record.ideas ? saved : active,
      assets: sprites,
      media: selectedMedia,
      editor:
        continuing && progress
          ? progress.record.editor
          : selectedGame && editorTarget
            ? {
                gameId: selectedGame.id,
                system: editorTarget,
                logicVersion: logicVersion(selectedGame),
                ...(inputs.length ? { inputs } : {}),
                ...(editableInputs.length ? { editableInputs } : {}),
              }
            : active?.editor,
      proposal,
      base: baseSource,
    }
  }
  async function send(continuing = false) {
    const payload = buildInput(continuing)
    const { message } = payload
    if (planIssue) {
      report(planIssue)
      return
    }
    if (!message || pending || comparing || showingProposal || needsTarget) return
    if (!status.available) {
      connect()
      return
    }
    if (!resume && jobs.some((v) => v.projectId === project.id && v.toolId === toolId)) {
      participate(true)
      notify('Review the current generation before starting another.')
      return
    }
    if (stale || combined || (exploring && !validIdeas(ideas, ideas.length))) return
    participate(true)
    dismiss(undefined)
    awaiting.current = true
    brief.submitted()
    links.keep()
    startPreview(project, payload)
    choosePasses(0)
  }
  function cancel() {
    if (!progress) brief.edit(text)
    cancelPreview(project.id, toolId)
  }
  async function exportBuild() {
    if (!active) return
    exportBusy(true)
    report('')
    try {
      const file = active.title.trim().replace(/[^a-z0-9._-]+/gi, '-') || 'MunkyLabs'
      download(await cartridgeHTML(active), file + '.html', 'text/html;charset=utf-8')
    } catch (reason) {
      report(reason instanceof Error ? reason.message : 'Download failed. Try again.')
    } finally {
      exportBusy(false)
    }
  }
  function saveFrame(
    image: string,
    destination: 'chat' | 'storyboard' | 'canvas' | 'direct',
    scene?: CartridgeScene,
    targets?: import('./engine/cartridge/targets').ScreenTarget[],
  ) {
    if (!active) return
    const settings = active.controls.map((c) => c.label + ' ' + c.value).join(', ')
    if (destination === 'direct') {
      direct({ beat: { id: uid(), image, title: active.title, notes: '' }, scene, targets })
    } else if (destination === 'chat') {
      ask(
        'Review this frame from my custom ' +
          kind +
          ' “' +
          active.title +
          '”. ' +
          active.description +
          (settings ? ' Current controls include ' + settings + '.' : '') +
          ' What should I change?',
        image,
      )
    } else if (destination === 'canvas') {
      const card = photo(active.title, image, 0, 0, 368, 244)
      update(
        { cards: [...project.cards, { ...card, ...spaceFor(project.cards, card.w, card.h) }] },
        'Captured ' + active.title + ' on the canvas',
      )
      notify('Frame added to the idea canvas')
    } else {
      const beat = {
        id: uid(),
        title: active.title,
        notes: [active.description, settings].filter(Boolean).join('\n'),
        image,
      }
      update({ beats: [...project.beats, beat] }, 'Saved ' + active.title + ' to storyboard')
      notify('Frame added to the storyboard')
    }
  }

  return (
    <div
      ref={panel}
      className={
        'ct-editor' +
        (active ? '' : ' ct-empty') +
        (game && active ? ' ct-game' : '') +
        (focused ? ' ct-focused' : '') +
        (game && draft ? ' ct-draft' : '')
      }
    >
      <header className="ct-top">
        {game ? (
          <strong className="row">
            <Gamepad2 />
            {focused && active ? (
              (comparing ? 'Saved version' : draft ? 'Draft' : 'Game') + ' · ' + active.title
            ) : (
              <>
                {active && active.title !== project.name && project.name + ' · '}
                {gameLabel(project)}
              </>
            )}
          </strong>
        ) : (
          <button
            className="ml-link row"
            onClick={() => (draft || dirty || pending || showingProposal ? open('leave') : onSelect(''))}
          >
            <ArrowLeft />
            Back to workshop
          </button>
        )}
        {concept && !active && (
          <button className="ml-link" onClick={() => navigate('doc')}>
            Review design document
          </button>
        )}
        {game && active && (
          <div className="row ct-test-tools">
            <button
              ref={focusButton}
              className="ml-btn"
              disabled={pending}
              onClick={() => (focused ? exitFocus() : setFocus(source))}
            >
              {focused ? (
                <>
                  <Minimize2 />
                  Exit focus
                </>
              ) : (
                <>
                  <Maximize2 />
                  Focus preview
                </>
              )}
            </button>
            {!focused && saved && (
              <button className="ml-btn" disabled={labDisabled} onClick={() => showLab(true)}>
                <Columns2 /> Comparison lab
              </button>
            )}
            {!focused && (
              <button className="ml-btn" disabled={unavailable} onClick={() => inspectGame(true)}>
                <FlaskConical /> Playtest checks
              </button>
            )}
          </div>
        )}
        {active && !game && (
          <div className="row">
            {saved && !draft && (
              <>
                <Icon title="Rename" disabled={pending} onClick={() => open('rename')}>
                  <Pencil />
                </Icon>
                <Icon title="Duplicate" disabled={pending} onClick={duplicate}>
                  <Copy />
                </Icon>
                <Icon title="Delete" disabled={pending} onClick={() => open('delete')}>
                  <Trash2 />
                </Icon>
              </>
            )}
            <button className="ml-btn" disabled={exporting} onClick={exportBuild}>
              <Download />
              {exporting ? 'Building…' : 'Export HTML'}
            </button>
          </div>
        )}
      </header>
      {active && source ? (
        <>
          {draft && (
            <div className="ct-review">
              <strong>
                {game
                  ? saved
                    ? combined
                      ? 'Review combined game'
                      : 'Review game changes'
                    : concept
                      ? 'Review your first game'
                      : 'Review adaptation'
                  : request
                    ? 'Review Codex draft'
                    : 'Built-in example'}
              </strong>
              <button
                className="ml-link"
                disabled={pending || recording}
                onClick={() => {
                  if (combined) return previewCombination()
                  review()
                  if (request && !text.trim()) write(request)
                }}
              >
                {combined ? 'Back to original draft' : 'Discard'}
              </button>
              {canReviseLayout && (
                <button className="ml-btn" onClick={() => openLayout(localLayout)}>
                  Edit actions
                </button>
              )}
              <button
                className="ml-btn primary"
                disabled={comparing || pending || stale || broken || checked === 'failed'}
                onClick={() => save(active, game || saved ? 'Updated' : 'Added')}
              >
                <Check />
                {game ? 'Apply to game' : saved ? 'Apply changes' : 'Save to project'}
              </button>
            </div>
          )}
          {combined && (
            <aside className="rc-callout">
              <GitMerge size={20} />
              <div>
                <b>Combined preview</b>
                <small>
                  Test the combined edits here. Apply to keep them or go back for another choice. Leaving this page
                  keeps the original draft.
                </small>
              </div>
            </aside>
          )}
          {stale &&
            draft &&
            !combined &&
            (baseline && saved && working ? (
              <aside className="rc-callout">
                <GitMerge size={20} />
                <div>
                  <b>{staleMessage}</b>
                  <small>Review both versions and choose which edits to keep.</small>
                </div>
                <button
                  className="ml-btn"
                  disabled={pending || recording || comparing}
                  onClick={() => merge({ draft: working, saved })}
                >
                  Combine game edits
                </button>
              </aside>
            ) : (
              <p role="alert">{staleMessage} Discard this draft and revise the latest version.</p>
            ))}
          {!combined && progress && job && !pending && hasPasses && (
            <PassPicker
              job={job}
              choose={(index) => {
                if (index === progress.record.selected) return
                if (
                  (dirty || art || media) &&
                  !window.confirm(
                    'Switch passes and discard uncommitted settings and staged assets? Your follow-up text will stay here.',
                  )
                )
                  return
                stageArt(undefined)
                stageMedia(undefined)
                compare(false)
                tuning.clear()
                check('idle')
                resetAccess()
                choosePass(job, index)
              }}
              resume={
                status.background &&
                !dirty &&
                !art &&
                !media &&
                !stale &&
                !comparing &&
                !job.broken &&
                (!text.trim() || text.trim() === progress.record.prompt) &&
                image === progress.record.image
                  ? () => void send(true)
                  : undefined
              }
            />
          )}
          {warnings.length > 0 && (
            <div className="ct-impact-banner" role="alert">
              <strong>
                {warnings.length === 1
                  ? 'One linked change needs review'
                  : warnings.length + ' linked changes need review'}
              </strong>
              <ImpactList items={warnings} />
            </div>
          )}
          {taskInfo}
          {game &&
            saved &&
            working &&
            (draft || dirty) &&
            !comparing &&
            (!work.task || linkedChecks(project).length > taskChecks(project, work.task.id).length) && (
              <LinkedChecks project={project} proposed={working} />
            )}
          {draft && rules.length > 0 && (
            <details className="ct-details">
              <summary>Locked design decisions ({rules.length})</summary>
              {rules.map((r) => (
                <div key={r.id} className="ct-request">
                  <strong>{r.title}</strong>
                  <p>{r.body}</p>
                </div>
              ))}
            </details>
          )}
          {job?.saving && <p role="status">Saving a recovery copy of this preview…</p>}
          {job?.volatile && (
            <p role="status">This preview won’t survive a reload. Apply it to keep your changes.</p>
          )}
          {draft && saved && (
            <div className="ct-comparison">
              <div role="group" aria-label="Compare versions">
                <button type="button" aria-pressed={!comparing} disabled={pending} onClick={() => compare(false)}>
                  Draft
                </button>
                <button type="button" aria-pressed={comparing} disabled={pending} onClick={() => compare(true)}>
                  Saved version
                </button>
              </div>
              <Changes saved={saved} draft={working || draft} />
            </div>
          )}
          {comparing && (
            <p className="ct-copy">
              Playing the saved version leaves your draft intact. Switch back to Draft to make changes or apply it.
            </p>
          )}
          {!comparing && draft && game && (
            <p className="ct-copy">
              {saved
                ? 'Applying saves the previous source in Project history.'
                : concept
                  ? 'Try the preview before applying. Your original brief stays in project history.'
                  : 'Applying switches Playtest and Export to this game. Your previous game stays in Project history.'}
            </p>
          )}
          {draft && (
            <div className="ct-files" role="status">
              <b>
                {comparing
                  ? 'Saved version'
                  : checked === 'passed'
                    ? 'Preview loaded'
                    : broken || checked === 'failed'
                      ? 'Preview failed'
                      : work.current?.report
                        ? 'Checked by replay'
                        : localLayout
                          ? 'Local layout preview'
                          : 'Preview not run'}
              </b>
              {source.modules?.length ? (
                <details className="ct-source">
                  <summary>{source.modules.length + 1} source files</summary>
                  <span>{[...source.modules.map((f) => f.name), 'main.js'].join(' · ')}</span>
                </details>
              ) : (
                <span>main.js</span>
              )}
              {!comparing && request && (
                <details className="ct-details">
                  <summary>{localLayout ? 'Layout plan' : 'View request'}</summary>
                  <div className="ct-request">{request}</div>
                </details>
              )}
              {!comparing && job?.repair && (
                <button
                  className="ml-link ct-repair-checks"
                  disabled={unavailable}
                  onClick={() => inspectGame(true)}
                >
                  <FlaskConical />
                  {combined || dirty || !sameChecks(project, draft, job.repair)
                    ? 'Settings or checks changed. Test this draft again.'
                    : 'Repair checks · ' +
                      job.repair.passed +
                      ' / ' +
                      job.repair.total +
                      ' passed' +
                      (job.repair.passed < job.repair.total ? ' · Review failures' : '')}
                </button>
              )}
            </div>
          )}
          {!comparing && !!pathChecks.length && (
            <label className="ms-attach">
              <input type="checkbox" checked={withPaths} onChange={(e) => includePaths(e.target.checked)} />
              {pathPlan?.replaced
                ? 'Replace ' +
                  pathPlan.replaced +
                  ' unchanged route ' +
                  (pathPlan.replaced === 1 ? 'check' : 'checks') +
                  ' with'
                : 'Save'}{' '}
              {pathChecks.length === 1 ? 'one tested route' : pathChecks.length + ' tested routes'} in Playtest
              checks when applying this canvas game{pathPlan?.replaced ? '. Edited checks stay.' : ''}
            </label>
          )}
          {!comparing && tuning.waiting && !pending && (!stale || baseline) && (
            <div className="ct-resume" role="status">
              <div>
                <strong>{tuning.waiting.proposal ? 'Unsaved tool edits' : 'Unsaved settings'}</strong>
                <small>
                  From this tab ·{' '}
                  {[
                    tuning.waiting.proposal?.title,
                    ...(tuning.waiting.extras || []).map((s) => s.title),
                    ...active.controls
                      .filter((c) => Object.hasOwn(tuning.waiting!.controls, c.key))
                      .map((c) => c.label + ' ' + c.value + ' → ' + tuning.waiting!.controls[c.key]),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
                <small>Resume to try them again. Making new adjustments replaces them.</small>
              </div>
              <div className="row">
                <button className="ml-btn" onClick={tuning.clear}>
                  Discard adjustments
                </button>
                <button
                  className="ml-btn primary"
                  onClick={() => {
                    if (tuning.waiting?.proposal) restartTool((r) => r + 1)
                    tuning.resume()
                  }}
                >
                  Resume adjustments
                </button>
              </div>
            </div>
          )}
          {tuning.temporary && (
            <p role="alert">This tab couldn’t store the adjustments. Apply them before leaving.</p>
          )}
          <h2>{active.title}</h2>
          {game && active.description.length > 195 ? (
            <details className="ct-instructions">
              <summary>How to play</summary>
              <p>{active.description}</p>
            </details>
          ) : (
            <p>{active.description}</p>
          )}
          {game && !!active.systems?.length && (
            <div className="gs-shortcuts">
              <span>{draft ? 'Included editors' : 'Game editors'}</span>
              {active.systems.map((s) =>
                draft ? (
                  <b key={s.key}>{s.title}</b>
                ) : (
                  <button key={s.key} className="ml-link" onClick={() => navigate('tools', 'system/' + s.key)}>
                    {s.title}
                  </button>
                ),
              )}
            </div>
          )}
          {bound && (
            <p className="ct-copy">
              {bindingLive ? (
                <>
                  {'Edits '}
                  <EditorLinks items={[bindingLive, ...editableExtras(bound)]} open={openEditor} /> in{' '}
                  {selectedGame?.title}.{' '}
                  {!!readOnlyExtras(bound).length && (
                    <>
                      {'Also reads '}
                      <EditorLinks items={readOnlyExtras(bound)} open={openEditor} />.{' '}
                    </>
                  )}
                  {draft
                    ? 'Save the tool to apply changes to the game.'
                    : 'Changes stay here until you review them.'}
                </>
              ) : (
                'The original data is unavailable or changed. This tool can still preview its stored copy.'
              )}
            </p>
          )}
          {bound && bindingLive && !draft && logicChanged(selectedGame, bound) && (
            <div className="ct-logic" role="status">
              <p>
                This tool uses the latest data. The game's code or settings have changed since the tool was built.
                Check its calculations before applying edits.
              </p>
              <button
                className="ml-link"
                disabled={pending || showingProposal}
                onClick={() => {
                  if (
                    text.trim() &&
                    !window.confirm('Replace the current tool brief with a request to check its calculations?')
                  )
                    return
                  prefill(
                    'Check this tool against the latest game logic and settings. Match the real calculations, durations and payout rules. Keep the interface and existing data connections. Explain any assumptions.',
                  )
                }}
              >
                Prepare a tool update
              </button>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <div className={'ct-experiment' + (active.controls.length ? ' ct-controls' : '')}>
            <Stage
              key={(comparing ? 'saved' : 'working' + run) + '/' + playerVersion}
              onPlaying={game ? onPlaying : undefined}
              onEdit={propose}
              onRecording={recorded}
              suspended={
                checkingGame ||
                !!playLayout ||
                !!lab ||
                (!!merging && merging.draft === working && merging.saved === saved && !!baseline)
              }
              identity={project}
              source={source}
              tuned={
                showingProposal && candidate && bound
                  ? {
                      ...active,
                      editor: {
                        ...bound,
                        system: candidate,
                        inputs: bound.inputs?.map((s) => extras?.find((e) => e.key === s.key) ?? s),
                      },
                    }
                  : active
              }
              game={game}
              saveFrame={saveFrame}
              repair={
                combined || stale
                  ? undefined
                  : (prompt) => {
                      compare(false)
                      prefill(prompt)
                    }
              }
              checked={(state) => {
                if (comparing) return
                check(state)
                if (!combined && job?.draft && state !== 'idle') markPreview(job.draft, state === 'failed')
              }}
            />
            {!!active.controls.length && (
              <section>
                <div className="ct-panelbar">
                  <h3>Controls</h3>
                  <Icon
                    title="Reset controls"
                    disabled={comparing || !dirty || pending}
                    onClick={() => adjust({})}
                  >
                    <RotateCcw />
                  </Icon>
                </div>
                {active.controls.map((c) => (
                  <label className="ct-slider" key={c.key}>
                    <span>
                      <b>{c.label}</b>
                      <output>{c.value}</output>
                    </span>
                    <input
                      aria-label={c.label}
                      type="range"
                      min={c.min}
                      max={c.max}
                      value={c.value}
                      step={c.step}
                      disabled={pending || comparing}
                      style={{
                        background:
                          'linear-gradient(to right,var(--accent) ' +
                          (100 * (c.value - c.min)) / (c.max - c.min) +
                          '%,var(--line) 0)',
                      }}
                      onChange={(e) => adjust({ ...changes, [c.key]: e.target.valueAsNumber })}
                    />
                  </label>
                ))}
                {dirty &&
                  !(linked && linked.some((l) => l.from && l.to && l.from.value !== l.to.value)) &&
                  (draft ? (
                    <small>Saving this draft will include your settings.</small>
                  ) : outstanding && !job ? (
                    <small>Open View generation and review your preview before saving new settings.</small>
                  ) : (
                    <button
                      className="ml-btn"
                      disabled={pending || stale || showingProposal}
                      onClick={() => save(active, 'Tuned')}
                    >
                      <Check />
                      Save settings
                    </button>
                  ))}
              </section>
            )}
          </div>
          {bound && !draft && bindingLive && (
            <div className="gs-commit">
              <div>
                <b>{[bindingLive, ...editableExtras(bound)].map((s) => s.title).join(', ')}</b>
                <small>{showingProposal ? 'Unapplied changes from this tool' : systemSummary(bindingLive)}</small>
              </div>
              <div className="gs-actions">
                {showingProposal && (
                  <button
                    className="ml-link"
                    onClick={() => {
                      restartTool((r) => r + 1)
                      propose(undefined)
                    }}
                  >
                    Discard changes
                  </button>
                )}
                <SystemReview
                  project={project}
                  update={update}
                  editor={bound}
                  proposed={candidate || bound.system}
                  extras={extras}
                  disabled={pending || checked === 'failed'}
                  onApply={() => {
                    tuning.clear()
                    notify(extras?.length ? 'Updated game data' : 'Updated ' + bindingLive.title)
                  }}
                />
              </div>
            </div>
          )}
          {!game && !draft && !bound && (
            <Connections
              project={project}
              update={update}
              tool={active}
              dirty={!!dirty}
              pending={pending}
              notify={notify}
            />
          )}
          {frame && (
            <FrameEditor
              initial={frame.beat}
              isNew
              scene={frame.scene}
              targets={frame.targets}
              source={game ? active : undefined}
              gameId={game ? active.id : undefined}
              close={() => direct(undefined)}
              save={(beat, send) => {
                update({ beats: [...project.beats, beat] }, 'Directed ' + beat.title)
                direct(undefined)
                if (send) ask(describeBeat(beat), beat.image)
                else notify('Frame added to the storyboard')
              }}
            />
          )}
        </>
      ) : (
        <>
          {taskInfo}
          {concept ? (
            <div className="ct-concept">
              <h2>Build your first playable scene</h2>
              <p>
                Describe what the player can do in {project.name}. Codex can use your design notes to build a
                preview, or you can start locally with a layout or template.
              </p>
              <div className="ct-dimensions" role="group" aria-label="Game format">
                {['Auto', '2D', '3D'].map((mode) => (
                  <button
                    className="ml-btn"
                    key={mode}
                    disabled={pending}
                    aria-pressed={dimension === mode}
                    onClick={() => dimensionSelect(mode)}
                  >
                    {mode === 'Auto' ? 'Let Codex choose' : mode}
                  </button>
                ))}
              </div>
            </div>
          ) : game ? (
            <>
              <h2>{project.name}</h2>
              <p>
                {project.game.objective || project.description || 'Use Codex chat to change how your game plays.'}
              </p>
              <div className="ws-root ct-world">
                <Preview
                  key={project.game.kind}
                  busy={pending}
                  ask={ask}
                  game={project.game}
                  prompt={'Review the current game in ' + project.name}
                />
              </div>
              <div className="ct-game-actions">
                <button className="ml-btn primary" onClick={() => ask('Update my game to ')}>
                  <CodexLogo /> Edit with Codex
                </button>
                <button className="ml-btn" onClick={() => navigate('tools')}>
                  Tune settings
                </button>
                {!adapting && (
                  <button className="ml-link" onClick={() => adapt(true)}>
                    Adapt to custom game
                  </button>
                )}
              </div>
              {adapting && (
                <p>
                  Preview a custom adaptation of {project.name}. Applying it changes the player for this project
                  and saves the previous version in history.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="ct-sign">
                <Shapes />
              </div>
              <h2>New custom tool</h2>
              <p>
                Describe a visual tool, its inputs and the result you want to see. Codex will use {project.name} as
                a starting point.
              </p>
            </>
          )}
        </>
      )}

      {lab && game && saved && active && (
        <Lab
          saved={saved}
          update={update}
          initialExperiment={typeof lab === 'string' ? lab : undefined}
          candidate={draft || dirty ? active : undefined}
          job={combined ? undefined : job}
          project={project}
          shelf={shelf}
          connected={status.available}
          prepare={
            canExplore
              ? (message) => {
                  const combined = [text.trim(), message].filter(Boolean).join('\n\n')
                  if (
                    combined.length > 6000 &&
                    !window.confirm(
                      'The current game brief and this request exceed 6,000 characters. Replace the brief with the control request?',
                    )
                  )
                    return
                  showLab(false)
                  prefill(combined.length > 6000 ? message : combined, true)
                }
              : undefined
          }
          close={() => showLab(false)}
          apply={(item) => {
            showLab(false)
            save(item, 'Applied prototype')
          }}
        />
      )}
      {checkingGame && game && active && (
        <Checks
          project={project}
          update={update}
          close={() => inspectGame(false)}
          initial={jump?.id}
          connected={status.available}
          saved={saved}
          game={active}
          comparison={comparing ? undefined : draft ? 'Draft' : dirty ? 'Tuned game' : undefined}
          previewRepair={
            saved &&
            !draft &&
            !dirty &&
            !outstanding &&
            !recording &&
            !art &&
            !media &&
            !attachMission &&
            !included.length &&
            !image
              ? (trial) => {
                  offerRepair(project, saved, trial)
                  participate(true)
                  check('idle')
                  report('')
                  compare(false)
                  panel.current?.closest('.ct-root')?.scrollTo({ top: 0 })
                }
              : undefined
          }
          revise={
            combined
              ? undefined
              : (message, frame) => {
                  const combined = [text.trim(), message].filter(Boolean).join('\n\n')
                  if (
                    combined.length > 6000 &&
                    text.trim() &&
                    !window.confirm(
                      'This report and the current brief exceed 6,000 characters. Replace the brief with the report?',
                    )
                  )
                    return false
                  compare(false)
                  if (frame) attach(frame)
                  prefill(combined.length > 6000 ? message.slice(0, 6000) : combined, true)
                }
          }
        />
      )}
      {!combined && !comparing && (!game || active || adapting) && (
        <form
          className="ct-prompt"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          <label htmlFor="custom-brief">
            <CodexLogo />
            {game
              ? active
                ? 'Edit with Codex'
                : concept
                  ? 'First playable scene'
                  : 'Custom adaptation'
              : active
                ? 'Refine with Codex'
                : 'Build with Codex'}
          </label>
          {reconnect && (
            <p className="ct-copy">
              {selectedGame?.systems?.length
                ? 'Choose current game data below to reconnect this tool. Codex will prepare a revision for review.'
                : 'Add an editor to the current game in Tool workshop to reconnect this tool.'}
            </p>
          )}
          {earlier && selectedGame && (
            <EarlierConnections
              game={selectedGame}
              plan={earlier}
              resume={() => connectData(earlier.primary, earlier.read, earlier.edit)}
              discard={() => links.keep()}
            />
          )}
          {links.warning && (
            <small role="alert">
              The browser couldn’t remember the selected connections. Check them again if you leave this tool.
            </small>
          )}
          {!game && (!active || reconnect) && !!selectedGame?.systems?.length && (
            <label className="gs-target">
              Game data
              <select
                aria-label="Game data"
                value={target}
                disabled={pending}
                onChange={(e) => {
                  const key = e.target.value
                  const chosen = selectedGame.systems?.find((s) => s.key === key)
                  const previous = targetSystem && editorBrief(selectedGame, targetSystem)
                  connectData(key, [], [])
                  if (!text.trim() || text === previous)
                    brief.edit(chosen ? editorBrief(selectedGame, chosen) : '')
                }}
              >
                <option value="">{reconnect ? 'Choose game data' : 'Independent tool'}</option>
                {selectedGame.systems.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>
          )}
          {editorTarget && (
            <small className="ct-tool-source">
              Generating shares the current game source and selected data with Codex so the tool can follow the
              game’s rules.
            </small>
          )}
          {editorTarget && otherSystems.length > 0 && (
            <details className="gs-inputs">
              <summary>
                Additional game data{inputs.length ? ' · ' + inputs.length + ' connected' : ''}
                {editableInputs.length ? ' · ' + editableInputs.length + ' editable' : ''}
              </summary>
              <p>
                The tool can edit {editorTarget.title}. Extra data starts read-only. Allow edits to change
                connected values together in one review.
              </p>
              <div>
                {otherSystems.map((s) => (
                  <div className="gs-input-choice" key={s.key}>
                    <label>
                      <input
                        type="checkbox"
                        aria-label={'Include ' + s.title}
                        disabled={pending || stale || comparing}
                        checked={inputs.includes(s)}
                        onChange={(e) => {
                          connectData(
                            editorTarget.key,
                            e.target.checked
                              ? [...requestedKeys, s.key]
                              : requestedKeys.filter((k) => k !== s.key),
                            editableKeys.filter((k) => k !== s.key),
                          )
                        }}
                      />
                      <span>{s.title}</span>
                    </label>
                    {inputs.includes(s) && (
                      <label>
                        <input
                          type="checkbox"
                          aria-label={'Allow edits to ' + s.title}
                          checked={editableInputs.includes(s.key)}
                          disabled={pending || stale || comparing}
                          onChange={(e) =>
                            connectData(
                              editorTarget.key,
                              requestedKeys,
                              e.target.checked
                                ? [...editableKeys, s.key]
                                : editableKeys.filter((k) => k !== s.key),
                            )
                          }
                        />{' '}
                        Allow edits
                      </label>
                    )}
                  </div>
                ))}
              </div>
            </details>
          )}
          {showingProposal && <small>Apply or discard your game data changes before revising this tool.</small>}
          {image && (
            <div className="ct-attached">
              <img src={image} alt="Selected reference" />
              <span>Reference included with this request</span>
              <Icon title="Remove reference" disabled={pending} onClick={() => attach(undefined)}>
                <X />
              </Icon>
            </div>
          )}
          {brief.previous && !pending && (
            <small>
              {brief.previous === text ? (
                'Restored unsent text from this tab. Check staged files and reattach any references you need.'
              ) : (
                <button className="ml-link" type="button" onClick={() => brief.edit(brief.previous)}>
                  Recover earlier unsent text
                </button>
              )}
            </small>
          )}
          {brief.warning && (
            <small role="alert">This browser couldn’t keep your unsent text. Copy it before leaving.</small>
          )}
          {!stale && !pending && !comparing && (
            <ResumeFiles
              storage={staged}
              selected={!!(art || media)}
              clear={() => selectFiles({})}
              resume={(files) => selectFiles(files, false)}
            />
          )}
          <textarea
            ref={input}
            id="custom-brief"
            rows={active ? 2 : 4}
            maxLength={concept ? 5900 : 6000}
            value={text}
            disabled={pending}
            onChange={(e) => {
              dismiss(job?.failed)
              brief.edit(e.target.value)
              if (!earlier && initialSystem && editorTarget && !job)
                links.keep(editorTarget.key, requestedKeys, editableInputs)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                e.preventDefault()
                void send()
              }
            }}
            placeholder={active ? 'Describe a change or ask for a new control…' : seedPrompt}
          />
          {stale && !draft && (
            <p role="alert">
              {staleMessage}{' '}
              <button type="button" className="ml-link" onClick={() => review()}>
                Clear earlier request
              </button>{' '}
              to edit this version.
            </p>
          )}
          {!stale && promptError && !hasPasses && (
            <p role="alert">
              {promptError}{' '}
              {!draft && (
                <button className="ml-link" type="button" onClick={() => forgetPreview(project.id, toolId)}>
                  Dismiss
                </button>
              )}
            </p>
          )}
          {!!sprites.length && (
            <div className="ct-art-strip" aria-label="Selected artwork">
              {sprites.map((a) => (
                <span key={a.key} title={a.title}>
                  <img src={a.image} alt="" />
                  {a.key}
                </span>
              ))}
              {art && <small>Staged for the next preview</small>}
            </div>
          )}
          {(!!assigned.length || !!media) && (
            <div className="ct-art-strip" aria-label="Selected models and sound">
              {assigned.map((a) => (
                <span key={a.key} className="cm-chip">
                  {'geometry' in a ? <Box size={14} /> : <Music2 size={14} />} {a.key} · {a.title}
                </span>
              ))}
              {media && <small>Staged for the next preview</small>}
            </div>
          )}
          {game && (
            <PlanPicker
              available={prepared}
              selected={selectedPlans}
              fixed={fixedPlans}
              change={selectPlans}
              disabled={pending || stale}
              problem={planIssue}
            />
          )}
          {game && plan && (
            <label className="ms-attach">
              <input
                type="checkbox"
                checked={attachMission}
                disabled={pending}
                onChange={(e) => includeMission(e.target.checked)}
              />
              Include {Array.isArray(plan.value) ? plan.value.length : 0} storyboard objectives
              {active?.systems?.some((s) => s.key === missionKey) && (
                <small>Replaces the current mission data in this preview.</small>
              )}
            </label>
          )}
          {!pending && (
            <ModelOptions status={status} revision={!!active} morePasses={!!status.background && passes > 1} />
          )}
          {status.background && !pending && (
            <RunOptions
              passes={passes === -1 && !canExplore ? 0 : passes}
              choose={choosePasses}
              ideas={canExplore ? ideas : undefined}
              edit={editIdeas}
            />
          )}
          {pending && progress && job ? (
            <RunProgress job={job} elapsed={elapsed} cancel={cancel} />
          ) : (
            <div className="ct-panelbar">
              {pending ? (
                <>
                  <span role="status" className="row">
                    <LoaderCircle className="ct-spin" />
                    Building your {kind}… {elapsed}s · Keep this tab open
                  </span>
                  <button type="button" className="ml-btn" onClick={cancel}>
                    Cancel
                  </button>
                </>
              ) : (
                <>
                  <input
                    hidden
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    ref={upload}
                    onChange={(e) => {
                      void chooseImage(e.target.files?.[0], attach)
                      e.target.value = ''
                    }}
                  />
                  <Icon title="Attach reference" onClick={() => upload.current?.click()}>
                    <ImagePlus />
                  </Icon>
                  <button type="button" className="ml-link row" onClick={() => showArtwork(true)}>
                    <Images size={16} />
                    {game ? 'Game art' : 'Tool art'}
                  </button>
                  <button type="button" className="ml-link row" onClick={() => showMedia(true)}>
                    <Box size={16} />
                    Models &amp; sound
                  </button>
                  {status.available && (
                    <RequestPreview
                      label={game ? 'Review game context' : 'Review tool context'}
                      project={project}
                      status={status}
                      prepare={(exclude, signal) => previewGeneration(project, buildInput(), exclude, signal)}
                    />
                  )}
                  {!game && !active && (
                    <button type="button" className="ml-link" onClick={() => prefill(seedPrompt)}>
                      Use example prompt
                    </button>
                  )}
                  {status.available ? (
                    <button
                      className="ml-btn primary"
                      type="submit"
                      disabled={
                        !text.trim() ||
                        stale ||
                        showingProposal ||
                        needsTarget ||
                        !!planIssue ||
                        (exploring && !validIdeas(ideas, ideas.length))
                      }
                    >
                      {exploring
                        ? 'Generate ' + ideas.length + ' ideas'
                        : promptError && !hasPasses
                          ? 'Retry'
                          : game
                            ? active
                              ? 'Preview edit'
                              : concept
                                ? 'Generate preview'
                                : 'Preview adaptation'
                            : active
                              ? 'Revise'
                              : 'Generate'}
                      <ArrowUp />
                    </button>
                  ) : (
                    <button className="ml-btn" type="button" onClick={connect}>
                      Connect Codex
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </form>
      )}
      {!combined && !comparing && !status.available && (!game || active || adapting) && (
        <small className="ct-note">
          {game
            ? concept
              ? 'Connect Codex to build from this brief. Local tools are ready to use.'
              : 'Connect Codex to edit game source.'
            : 'Connect Codex to generate a tool or try the example locally.'}
        </small>
      )}
      {concept &&
        !active &&
        !outstanding &&
        project.editorPlans?.some((p) => p.kind === 'stage' || p.kind === 'scene') && (
          <div className="ia-option">
            <div>
              <b>Play a layout</b>
              <small>Give objects actions and try your plan locally. This uses one saved layout.</small>
            </div>
            {project.editorPlans.map((p) =>
              p.kind === 'stage' || p.kind === 'scene' ? (
                <button type="button" key={p.key} className="ml-btn" onClick={() => openLayout(p)}>
                  {p.title}
                </button>
              ) : null,
            )}
          </div>
        )}
      {concept && playLayout && ((!active && !outstanding) || canReviseLayout) && (
        <PlayableLayout
          project={project}
          layout={playLayout}
          previous={canReviseLayout ? draft : undefined}
          close={() => openLayout(undefined)}
          published={() => {
            openLayout(undefined)
            check('idle')
            if (draft) restartTool((r) => r + 1)
            selectPlans([playLayout.key])
            panel.current?.closest('.ct-root')?.scrollTo({ top: 0 })
          }}
        />
      )}
      {concept && !active && !outstanding && (
        <LocalStarts
          project={project}
          update={update}
          play={openLayout}
          templates={() => showTemplates(true)}
          more={() => navigate('tools', undefined, 'plan/')}
        />
      )}
      {concept && !active && templates && !outstanding && (
        <TemplateGallery
          project={project}
          dimension={dimension}
          close={() => showTemplates(false)}
          update={update}
          done={() => onSelect('')}
        />
      )}
      {!active && !game && (
        <div className="ct-demo">
          <div>
            <b>{demo.title}</b>
            <small>{demo.description}</small>
          </div>
          <button className="ml-btn" onClick={() => review({ ...demo, kind, id: uid() })} disabled={pending}>
            Try example
          </button>
        </div>
      )}
      {notice && (
        <div className="ct-notice" role="status">
          {notice}
          {notice.includes('storyboard') && !draft && !dirty && (
            <button onClick={() => navigate('storyboard')}>Open</button>
          )}
          {notice.includes('canvas') && !draft && !dirty && (
            <button onClick={() => navigate('canvas')}>Open</button>
          )}
        </div>
      )}

      {merging &&
        merging.draft === working &&
        merging.saved === saved &&
        baseline &&
        saved &&
        working &&
        !pending && (
          <Reconcile
            base={baseline}
            saved={saved}
            draft={working}
            close={() => merge(undefined)}
            preview={previewCombination}
          />
        )}
      {startup && (
        <StartupCheck
          game={startup.item}
          stale={
            stale || pending || project !== startup.owner || startup.source !== source || startup.active !== active
          }
          accept={() => {
            verify(undefined)
            if (broken || checked === 'failed') return
            commit(startup.item, startup.label)
          }}
          failed={(reason) => {
            report('Startup failed. ' + reason)
            if (draft) {
              check('failed')
              if (!combined && job?.draft) markPreview(job.draft, true)
            }
          }}
          cancel={() => verify(undefined)}
          fix={
            combined
              ? undefined
              : (reason) => {
                  const message = 'Fix the startup error while keeping the intended design. ' + reason
                  if (text.trim() && text.length + message.length + 2 > 6000)
                    return report('Make room in your brief to include this error. ' + reason)
                  prefill([text.trim(), message].filter(Boolean).join('\n\n'), true)
                }
          }
        />
      )}
      {confirmation && (
        <Modal title="Review linked changes" close={() => confirm(undefined)}>
          <div className="ml-stack">
            <p>
              Review how this version affects your project. Locked document text stays unchanged. Linked values
              will follow the new game.
            </p>
            <ImpactList items={confirmation.items} />
            {game && <LinkedChecks project={project} proposed={confirmation.item} />}
            {(confirmation.owner !== project || confirmation.active !== active) && (
              <p role="alert">The project changed during review. Go back and check the latest values.</p>
            )}
            {!combined && draft && (
              <button
                className="ml-link"
                onClick={() => {
                  confirm(undefined)
                  prefill(
                    (
                      'Revise this draft so it preserves the original game data, design decisions and tool connections. Check these changes against the original request.\n' +
                      confirmation.items.map((item) => item.name + ' · ' + item.detail).join('\n')
                    ).slice(0, 5800),
                  )
                }}
              >
                Prepare a revision with Codex
              </button>
            )}
            <div className="ml-actions">
              <button className="ml-btn" onClick={() => confirm(undefined)}>
                Go back
              </button>
              <button
                className="ml-btn primary"
                disabled={
                  !!pending ||
                  stale ||
                  broken ||
                  checked === 'failed' ||
                  confirmation.owner !== project ||
                  confirmation.active !== active
                }
                onClick={() => save(confirmation.item, confirmation.label, true)}
              >
                Apply linked changes
              </button>
            </div>
          </div>
        </Modal>
      )}
      {mediaOpen && (
        <MediaPanel
          project={project}
          owner={active ? 'build/' + active.id : undefined}
          original={{ models: active?.models, sounds: active?.sounds }}
          items={selectedMedia}
          stage={(next) => selectFiles({ assets: art, media: next })}
          close={() => showMedia(false)}
          save={
            saved && !draft && !dirty && !art && !showingProposal && !outstanding
              ? (next) => {
                  selectFiles({ media: next })
                  save({ ...saved, ...next }, 'Updated media in')
                }
              : undefined
          }
        />
      )}
      {artwork && (
        <Artwork
          project={project}
          owner={active?.id}
          items={sprites}
          original={active?.assets || []}
          close={() => showArtwork(false)}
          stage={(assets) => selectFiles({ assets, media })}
          replace={
            saved &&
            !draft &&
            !dirty &&
            !media &&
            !showingProposal &&
            !jobs.some((v) => v.projectId === project.id && v.toolId === toolId)
              ? (assets) => {
                  selectFiles({ assets })
                  save({ ...saved, assets }, 'Updated artwork in')
                }
              : undefined
          }
        />
      )}
      {modal === 'rename' && active && (
        <Modal title="Rename tool" close={() => open(null)}>
          <form
            className="ml-stack"
            onSubmit={(e) => {
              e.preventDefault()
              const title = String(new FormData(e.currentTarget).get('title')).trim()
              if (title) {
                save({ ...active, title }, 'Renamed tool to')
                open(null)
              }
            }}
          >
            <label>
              Name
              <input name="title" required maxLength={100} defaultValue={active.title} autoFocus />
            </label>
            <button className="ml-btn primary">Save name</button>
          </form>
        </Modal>
      )}
      {modal && modal !== 'rename' && (
        <Modal title={modal === 'leave' ? 'Leave this tool?' : 'Delete this tool?'} close={() => open(null)}>
          <p>
            {modal === 'leave'
              ? 'You can reopen this tool to review its preview and resume adjustments in this tab. Reference attachments and example runs will be lost.'
              : 'This removes “' + active?.title + '” from ' + project.name + '.'}
          </p>
          <div className="ml-actions">
            <button className="ml-btn" onClick={() => open(null)}>
              Cancel
            </button>
            <button
              className="ml-btn primary"
              onClick={() => {
                if (modal === 'delete' && saved) {
                  tuning.clear()
                  forgetPreview(project.id, saved.id)
                }
                if (modal === 'delete' && saved)
                  update(
                    {
                      cartridges: builds.filter((c) => c.id !== saved.id),
                      toolBindings: project.toolBindings?.filter((l) => l.toolId !== saved.id),
                    },
                    'Deleted ' + saved.title,
                    'Before tool deletion',
                  )
                onSelect('')
              }}
            >
              {modal === 'leave' ? 'Leave' : 'Delete'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  )
}
