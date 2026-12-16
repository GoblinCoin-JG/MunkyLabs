import { readTicket, type TaskTicket } from '../book/taskTicket'
import { interactionData, validateInteractions } from '../workshop/interactions'
import { readPlans, samePlan } from '../workshop/plans'
import { loadPreviews, savePreviews, type Snapshot } from './previewStorage'
import { useSyncExternalStore } from 'react'
import { generateCartridge, prepareGeneration } from '../ai'
import {
  currentPass,
  watch,
  requestStop,
  restoreEntries,
  remember,
  removeEntry,
  replaceEntry,
  sameSlot,
  forgetRemote,
  type Background,
  type LocalRun,
} from './background'
import { readCartridge } from '../ai/cartridge'
import { currentGame, uid } from '../model'
import type { Project } from '../types'
import { sourceContext } from './context'
import { systemVersion } from '../book/watch'
import { canvasVersion, canvasConnection, isCanvasGame, type StorySnapshot } from '../canvas/connection'
import { maxChecks, parseCheck, type Check } from '../checks/model'

type Build = NonNullable<Project['cartridges']>[number]
type Report = { total: number; passed: number; checks: string; draft: string }
function readReport(row: Report | undefined, draft: Build): Report | undefined {
  if (
    !row ||
    !Number.isInteger(row.total) ||
    row.total < 1 ||
    row.total > maxChecks ||
    !Number.isInteger(row.passed) ||
    row.passed < 0 ||
    row.passed > row.total ||
    typeof row.checks !== 'string' ||
    row.checks.length > 64 ||
    row.draft !== systemVersion(draft)
  )
    return
  return { total: row.total, passed: row.passed, checks: row.checks, draft: row.draft }
}
export function sameChecks(project: Project, game: Build, report: Report) {
  return report.checks === systemVersion(project.playtests?.filter((c) => c.gameId === game.id) ?? [])
}
export type Preview = {
  background?: Background
  holding?: Preview
  handoff?: string
  projectId: string
  toolId?: string
  base: string
  prompt: string
  draft?: Build
  proposal?: string
  failed?: string
  started?: number
  abort?: AbortController
  image?: string
  retry?: string
  media?: Pick<Build, 'models' | 'sounds'>
  assets?: Build['assets']
  editor?: Build['editor']
  mission?: import('../engine/cartridge/systems').GameSystem
  task?: TaskTicket
  plans?: import('../engine/cartridge/systems').GameSystem[]
  volatile?: boolean
  saving?: boolean
  broken?: boolean
  repair?: Report
  paths?: Check[]
  canvas?: StorySnapshot
}

function decode(row: Snapshot): Preview | undefined {
  const source = readCartridge(row?.draft)
  if (
    !source ||
    typeof row?.projectId !== 'string' ||
    typeof row.base !== 'string' ||
    typeof row.prompt !== 'string' ||
    (row.toolId !== undefined && typeof row.toolId !== 'string')
  )
    return
  const draft = { ...source, kind: row.toolId ? ('tool' as const) : ('game' as const) }
  return {
    projectId: row.projectId,
    task: row.toolId ? undefined : readTicket(row.task),
    plans: row.toolId ? undefined : readPlans(row.plans),
    mission: row.mission && source.systems?.find((s) => s.key === 'storyMission'),
    broken: row.broken === true,
    toolId: row.toolId,
    base: row.base,
    prompt: row.prompt,
    proposal: typeof row.proposal === 'string' ? row.proposal : undefined,
    draft,
    canvas:
      !row.toolId &&
      isCanvasGame(source) &&
      typeof row.canvas?.version === 'string' &&
      typeof row.canvas?.illustrations === 'boolean'
        ? { version: row.canvas.version, illustrations: row.canvas.illustrations }
        : undefined,
    paths:
      !row.toolId && Array.isArray(row.paths) && row.paths.length <= maxChecks
        ? row.paths.map(parseCheck).filter((v) => v !== undefined)
        : undefined,
    repair: !row.toolId ? readReport(row.repair, draft) : undefined,
  }
}
let rows: Preview[] = []
const listeners = new Set<() => void>()
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function usePreviews() {
  return useSyncExternalStore(subscribe, () => rows)
}
function publish(next: Preview[]) {
  rows = savePreviews(next, () => publish(rows))
  listeners.forEach((fn) => fn())
}
export function previewBase(project: Project, toolId?: string, source?: Build) {
  const value =
    source ||
    (toolId
      ? { toolId }
      : project.concept
        ? { concept: true, name: project.name, description: project.description }
        : project.game)
  return JSON.stringify(value, (_, v) =>
    !v || typeof v !== 'object' || Array.isArray(v)
      ? v
      : Object.fromEntries(
          Object.keys(v)
            .sort()
            .map((k) => [k, v[k]]),
        ),
  )
}
export function findPreview(projectId: string, toolId?: string) {
  return rows.find((v) => v.projectId === projectId && v.toolId === toolId)
}
// A saved layout can seed a local game in the same preview slot as a
// generated game. Never displace an existing game or unfinished preview.
export function offerInteraction(
  project: Project,
  source: Build,
  plan: import('../engine/cartridge/motion').Layout,
  previous?: Build,
) {
  const existing = findPreview(project.id)
  const draft = readCartridge(source)
  const chosen = draft && interactionData(draft)
  if (
    !project.concept ||
    currentGame(project) ||
    (previous
      ? !existing ||
        existing.abort ||
        existing.draft !== previous ||
        existing.base !== previewBase(project) ||
        previous.id !== draft?.id ||
        !interactionData(previous)
      : !!existing) ||
    !draft ||
    source.kind !== 'game' ||
    draft.editor ||
    !chosen ||
    !samePlan(plan, chosen.layout) ||
    !project.editorPlans?.some((p) => samePlan(p, plan)) ||
    project.cartridges?.some((c) => c.id === source.id)
  )
    throw Error('The project or its plan changed. Reopen the saved layout and finish any pending preview first.')
  validateInteractions(draft)
  publish([
    {
      projectId: project.id,
      base: previewBase(project),
      prompt: 'Play ' + plan.title + ' using the object actions I chose.',
      plans: [plan],
      draft: { ...draft, kind: 'game' },
    },
    ...rows.filter((row) => row !== existing),
  ])
}

// A blank concept or an unmodified canvas game can take a local draft.
// Once the source or any game data changes directly, use an edit brief.
export function offerCanvas(
  project: Project,
  source: Build,
  prompt: string,
  paths: Check[],
  illustrations: boolean,
) {
  const draft = readCartridge(source)
  const connection = canvasConnection(project)
  const saved = connection?.game
  if (
    findPreview(project.id) ||
    !draft ||
    source.kind !== 'game' ||
    !isCanvasGame(draft) ||
    draft.editor ||
    (!connection?.current && (!project.concept || currentGame(project))) ||
    project.cartridges?.some((c) => c.id === source.id)
  )
    throw Error('A game or preview already exists. Use a game brief to develop it further.')
  publish([
    {
      projectId: project.id,
      base: previewBase(project, undefined, saved),
      prompt,
      paths,
      canvas: { version: canvasVersion(project), illustrations },
      draft: { ...draft, id: saved?.id ?? draft.id, kind: 'game' },
    },
    ...rows,
  ])
}
// A repair starts only from the saved game with no pending generation. Offer a
// successfully tested candidate through the same preview path as other edits.
export function offerRepair(project: Project, source: Build, trial: import('../checks/repair').Trial) {
  const game = currentGame(project)
  const draft = readCartridge(trial.game)
  if (!draft || !game || draft.editor || game !== source || game.id !== draft.id || findPreview(project.id))
    throw Error('The game or its preview changed. Reopen it and run the checks again.')
  const checks = project.playtests?.filter((c) => c.gameId === game.id) ?? []
  if (
    !checks.length ||
    trial.results.length !== checks.length ||
    trial.results.some((r, i) => r.outcome.error || r.check !== checks[i])
  )
    throw Error('Run the current saved checks before opening this draft.')
  const tested: Build = { ...draft, kind: 'game' }
  publish([
    {
      projectId: project.id,
      base: previewBase(project, undefined, source),
      prompt: trial.prompt,
      draft: tested,
      repair: {
        total: checks.length,
        passed: trial.results.filter((r) => r.outcome.pass).length,
        checks: systemVersion(checks),
        draft: systemVersion(tested),
      },
    },
    ...rows,
  ])
}

export function markPreview(draft: Build, broken: boolean) {
  const row = rows.find((row) => row.draft === draft)
  if (!row || !!row.broken === broken) return
  const next = { ...row, broken }
  if (row.background) {
    const { record } = row.background
    const failed = record.broken.filter((n) => n !== record.selected)
    if (broken) failed.push(record.selected)
    const updated = { ...record, broken: failed }
    next.background = { ...row.background, record: updated }
    void remember(updated, false).catch(() => {})
  }
  publish(rows.map((r) => (r === row ? next : r)))
}
export function forgetPreview(projectId: string, toolId?: string) {
  const row = findPreview(projectId, toolId)
  if (row) {
    row.abort?.abort()
    if (row.background) void removeEntry(row.background.record).catch(() => {})
    publish(rows.filter((r) => r !== row))
  }
}
export function cancelPreview(projectId: string, toolId?: string) {
  const row = findPreview(projectId, toolId)
  if (!row?.abort) return
  if (row.background) {
    requestStop(row.background.record.id)
    publish(rows.map((r) => (r === row ? { ...r, background: { ...row.background!, stopping: true } } : r)))
    return
  }
  row.abort.abort()
  if (row.holding) publish(rows.map((r) => (r === row ? row.holding! : r)))
  else if (row.draft) publish(rows.map((r) => (r === row ? { ...row, abort: undefined, started: undefined } : r)))
  else forgetPreview(projectId, toolId)
}

export type PreviewInput = {
  toolId?: string
  message: string
  passes?: number
  ideas?: string[]
  task?: TaskTicket
  mission?: import('../engine/cartridge/systems').GameSystem
  plans?: import('../engine/cartridge/systems').GameSystem[]
  resume?: boolean
  image?: string
  previous?: Build
  media?: Pick<Build, 'models' | 'sounds'>
  assets?: Build['assets']
  editor?: Build['editor']
  proposal?: string
  base: string
}
export function generationRequest(
  project: Project,
  input: PreviewInput,
  exclude?: import('../ai/sharing').Category[],
) {
  const { toolId, message, image, previous, assets, media, editor, mission } = input
  return {
    kind: toolId ? ('tool' as const) : ('game' as const),
    gameSource: editor ? currentGame(project) : undefined,
    message,
    image,
    previous,
    assets,
    media,
    editor,
    mission,
    plans: input.plans,
    context: sourceContext(project, undefined, exclude),
  }
}

function details(row?: Preview) {
  if (!row?.draft) return
  const { prompt, proposal, mission, plans, task, repair, paths, canvas } = row
  return { prompt, proposal, mission, plans, task, repair, paths, canvas }
}
export function startPreview(project: Project, input: PreviewInput) {
  const { toolId, message, image, previous, assets, media, editor, proposal, base } = input
  const prior = findPreview(project.id, toolId)
  if (prior?.abort) return
  const kind = toolId ? 'tool' : 'game'
  if (input.passes) {
    const carry = input.resume ? prior?.background?.record : undefined
    const record: LocalRun = {
      id: crypto.randomUUID(),
      started: Date.now(),
      projectId: project.id,
      toolId,
      buildId: previous?.id || uid(),
      base,
      prompt: message,
      ideas: carry?.ideas || input.ideas,
      proposal,
      fallback: prior?.draft,
      fallbackDetails: details(prior),
      image,
      editor,
      assets,
      media,
      mission: input.mission,
      task: input.task,
      plans: input.plans,
      offset: carry?.steps.length || 0,
      total: input.passes,
      steps: carry?.steps || [],
      selected: carry?.selected ?? -1,
      broken: carry?.broken ?? (prior?.broken ? [-1] : []),
    }
    track(record, {
      prior,
      request: () => prepareGeneration(generationRequest(project, input)),
    })
    return
  }
  const abort = new AbortController()
  const row: Preview = {
    projectId: project.id,
    toolId,
    base,
    proposal,
    abort,
    started: Date.now(),
    prompt: prior?.prompt || message,
    draft: prior?.draft,
    holding: prior?.draft || prior?.background ? prior : undefined,
    broken: prior?.broken,
    repair: prior?.repair,
    retry: message,
    mission: input.mission,
    task: input.task,
    plans: input.plans,
    assets,
    media,
    editor,
    image,
  }
  publish([row, ...rows.filter((r) => r !== prior)])
  function finish(changes: Partial<Preview>) {
    if (!abort.signal.aborted && rows.some((r) => r.abort === abort))
      publish(
        rows.map((r) =>
          r.abort === abort ? { ...r, started: undefined, abort: undefined, holding: undefined, ...changes } : r,
        ),
      )
  }
  void generateCartridge(generationRequest(project, input), abort.signal)
    .then((result) => {
      if (!abort.signal.aborted && prior?.background) void removeEntry(prior.background.record).catch(() => {})
      finish({
        broken: false,
        repair: undefined,
        draft: { ...result, id: previous?.id || uid(), kind },
        prompt: message,
        image: undefined,
        retry: undefined,
        assets: undefined,
        media: undefined,
      })
    })
    .catch((reason) =>
      finish({
        ...details(prior),
        background: prior?.background,
        failed: reason instanceof Error ? reason.message : 'Generation failed. Try again.',
      }),
    )
}

function previewOf(record: LocalRun): Preview {
  const { projectId, toolId, base, prompt, proposal, started, image, editor, steps, assets, media, failure } =
    record
  const draft = currentPass(record)
  const fallback =
    record.selected === -1 && draft && record.fallbackDetails
      ? decode({ ...record.fallbackDetails, projectId, toolId, base, draft })
      : undefined
  return {
    projectId,
    toolId,
    base,
    prompt,
    proposal,
    started,
    image,
    editor,
    draft,
    broken: record.broken.includes(record.selected),
    background: { record, completed: steps.length, confirmed: true },
    mission: record.mission,
    plans: record.plans,
    task: readTicket(record.task),
    ...details(fallback),
    failed: failure,
    retry: failure || !record.done ? prompt : undefined,
    assets: failure && !steps.length ? assets : undefined,
    media: failure && !steps.length ? media : undefined,
  }
}
function track(
  record: LocalRun,
  submit?: { prior?: Preview; request: () => ReturnType<typeof prepareGeneration> },
) {
  const existing = findPreview(record.projectId, record.toolId)
  const row = previewOf(record)
  if (!submit && existing && existing.handoff !== record.id) {
    const local = existing.background?.record
    if (!local || (record.id === local.id && (!record.done || local.done)) || record.started < local.started)
      return
  }
  existing?.abort?.abort()
  const abort = record.done ? undefined : new AbortController()
  row.abort = abort
  if (submit) {
    row.holding = submit.prior
    row.background!.confirmed = false
    row.retry = record.prompt
  }
  publish([row, ...rows.filter((r) => r !== existing)])
  if (!abort) return
  const controller = abort
  function replace(next: Preview) {
    if (controller.signal.aborted) return
    publish(rows.map((r) => (r.abort === controller ? next : r)))
  }
  async function follow() {
    const old = submit?.prior?.background?.record
    let stored = !submit
    try {
      let input
      if (submit) {
        input = await submit.request()
        controller.signal.throwIfAborted()
        try {
          await replaceEntry(record, old?.id)
        } catch (reason) {
          if (reason instanceof Error && reason.message.includes('Another tab')) throw reason
          throw Error(
            'Browser storage is unavailable or full. No request was sent. Turn off background mode to try in this tab.',
          )
        }
        stored = true
        const current = rows.find((r) => r.abort === controller)
        if (current?.holding) replace({ ...current, holding: undefined })
        if (old) forgetRemote(old.id)
      }
      let completed
      try {
        completed = await watch(
          record,
          controller.signal,
          (progress) => {
            const current = rows.find((r) => r.abort === controller)
            if (!current) return
            const prev = current.background
            if (
              prev?.completed === progress.completed &&
              prev.confirmed === progress.confirmed &&
              !!prev.reconnecting === !!progress.reconnecting &&
              !!prev.stopping === !!progress.stopping
            )
              return
            replace({ ...current, background: { record, ...progress } })
          },
          input,
        )
        controller.signal.throwIfAborted()
        currentPass(completed)
      } catch (reason) {
        if (controller.signal.aborted) return
        completed = {
          ...record,
          done: true,
          failure: reason instanceof Error ? reason.message : 'Generation interrupted.',
        }
      }
      const ready = previewOf(completed)
      try {
        await remember(completed)
      } catch {
        ready.volatile = true
      }
      replace(ready)
    } catch (reason) {
      if (controller.signal.aborted) return
      const failed = reason instanceof Error ? reason.message : 'Could not prepare this run.'
      replace({
        ...row,
        abort: undefined,
        holding: undefined,
        background: stored ? row.background : submit?.prior?.background,
        failed,
        retry: record.prompt,
      })
    }
  }
  void follow()
}
export function choosePass(row: Preview, index: number) {
  const record = row.background?.record
  if (!record?.done || !record.steps[index] || row.abort) return
  const selected = { ...record, selected: index }
  const next = previewOf(selected)
  publish(rows.map((r) => (r === row ? next : r)))
  void remember(selected, false).catch(() => {})
}
export async function loadBackground() {
  const { list, lost } = await loadPreviews(decode)
  rows = list

  await restoreEntries(
    (record) => track(record),
    (key) => {
      const old = rows.find((r) => r.background && sameSlot(r.background.record, key))
      if (old) {
        old.abort?.abort()
        publish(rows.filter((r) => r !== old))
      }
    },
  )
  return lost
}
