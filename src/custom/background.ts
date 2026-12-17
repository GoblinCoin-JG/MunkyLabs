import { preferenceHeaders } from '../ai/codexPreferences'
import { readTicket, type TaskTicket } from '../book/taskTicket'
import { readPlans } from '../workshop/plans'
import { createStore, entries, get, update } from 'idb-keyval'
import { attachLocalData, portableStudio } from '../ai'
import { readCartridge, readCartridgeSource, type CartridgeRequest } from '../ai/cartridge'
import { isTicket, lifetime, validCount, validIdeas, type PassStatus } from '../ai/passes'
import type { Cartridge } from '../engine/cartridge/guide'
import type { Media } from '../engine/cartridge/media'

export type Build = Cartridge & { kind: 'game' | 'tool' }
// The browser holds the request and any imported files. Source checkpoints
// never need duplicate image, mesh or sound data for each pass.
export type LocalRun = {
  id: string
  started: number
  projectId: string
  toolId?: string
  buildId: string
  base: string
  prompt: string
  ideas?: string[]
  proposal?: string
  fallback?: Build
  fallbackDetails?: Pick<
    import('./previewStorage').Snapshot,
    'prompt' | 'proposal' | 'mission' | 'plans' | 'task' | 'repair' | 'paths' | 'canvas'
  >
  image?: string
  editor?: Cartridge['editor']
  mission?: import('../engine/cartridge/systems').GameSystem
  task?: TaskTicket
  plans?: import('../engine/cartridge/systems').GameSystem[]
  assets?: Cartridge['assets']
  media?: Media
  offset: number
  total: number
  steps: Cartridge[]
  selected: number
  broken: number[]
  done?: boolean
  failure?: string
}
type Update = { completed: number; confirmed: boolean; stopping?: boolean; reconnecting?: boolean }
export type Background = { record: LocalRun } & Update
const slot = (row: Pick<LocalRun, 'projectId' | 'toolId'>) => JSON.stringify([row.projectId, row.toolId])
let store: ReturnType<typeof createStore> | undefined
const db = () => (store ??= createStore('ml-studio-generations-v1', 'previews'))
let channel: BroadcastChannel | undefined
function valid(entry: LocalRun, key: IDBValidKey) {
  return (
    entry &&
    isTicket(entry.id) &&
    typeof entry.projectId === 'string' &&
    (!entry.toolId || typeof entry.toolId === 'string') &&
    slot(entry) === key &&
    typeof entry.base === 'string' &&
    typeof entry.prompt === 'string' &&
    typeof entry.buildId === 'string' &&
    (entry.task === undefined || (!entry.toolId && !!readTicket(entry.task))) &&
    (entry.plans === undefined || (!entry.toolId && !!readPlans(entry.plans)?.length)) &&
    validCount(entry.total, entry.offset) &&
    (entry.ideas === undefined || validIdeas(entry.ideas, entry.total)) &&
    Number.isFinite(entry.started) &&
    Array.isArray(entry.steps) &&
    entry.steps.length <= entry.total &&
    entry.steps.length >= entry.offset &&
    Array.isArray(entry.broken) &&
    entry.steps.every((s) => !!readCartridgeSource(s)) &&
    (!entry.fallback || !!readCartridge(entry.fallback))
  )
}
export function currentPass(entry: LocalRun): Build | undefined {
  const source = entry.steps[entry.selected]
  const kind = entry.toolId ? 'tool' : 'game'
  if (!source) {
    if (!entry.fallback) return
    const build = readCartridge(entry.fallback)
    return build ? { ...build, kind } : undefined
  }
  const { media, assets, editor } = entry
  const build = attachLocalData({ kind, media, assets, editor }, source)
  return { ...build, id: entry.buildId, kind }
}
async function api(
  id: string,
  action: 'status' | 'start' | 'stop' | 'forget',
  body: object = {},
): Promise<PassStatus> {
  if (portableStudio || !isTicket(id)) throw Error('Open this project in the local studio.')
  const response = await fetch('/api/studio/jobs', {
    method: 'POST',
    cache: 'no-store',
    redirect: 'error',
    headers: {
      ...(action === 'start' ? preferenceHeaders() : {}),
      'X-MunkyLabs': 'studio',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ id, action, ...body }),
    signal: AbortSignal.timeout(12000),
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) {
    const error = Error(data?.error || 'Could not reach the studio.')
    throw Object.assign(error, { status: response.status })
  }
  return data
}
export async function replaceEntry(entry: LocalRun, expected?: string) {
  const key = slot(entry)
  await update<LocalRun | undefined>(
    key,
    (old) => {
      if (old?.id !== expected) throw Error('Another tab changed this preview. Reopen the project to review it.')
      return entry
    },
    db(),
  )
}
export async function removeEntry(entry: LocalRun) {
  const key = slot(entry)
  await update<LocalRun | undefined>(key, (old) => (old?.id === entry.id ? undefined : old), db())
  channel?.postMessage({ key })
  await api(entry.id, 'forget').catch(() => {})
}
export const forgetRemote = (id: string) => void api(id, 'forget').catch(() => {})
export async function remember(entry: LocalRun, notify = true) {
  await replaceEntry(entry, entry.id)
  if (notify) channel?.postMessage({ key: slot(entry) })
}
export async function restoreEntries(visit: (entry: LocalRun) => void, removed: (key: string) => void) {
  if (portableStudio || typeof indexedDB === 'undefined') return
  try {
    if (typeof BroadcastChannel !== 'undefined' && !channel) {
      channel = new BroadcastChannel('ml-studio-generations-v1')
      channel.onmessage = async (e) => {
        const key = e.data?.key
        if (typeof key !== 'string') return
        try {
          const entry = await get<LocalRun>(key, db())
          if (!entry) removed(key)
          else if (valid(entry, key)) visit(entry)
        } catch {}
      }
    }
    for (const [key, entry] of await entries<IDBValidKey, LocalRun>(db())) {
      try {
        if (!valid(entry, key)) continue
        if (entry.started < Date.now() - lifetime) {
          void removeEntry(entry).catch(() => {})
          continue
        }
        visit(entry)
      } catch {}
    }
  } catch {
    /* Browser storage can be disabled. Explicit starts report that before submission. */
  }
}
const pending = new Set<string>()
export function requestStop(id: string) {
  pending.add(id)
}
export function sameSlot(entry: LocalRun, key: string) {
  return slot(entry) === key
}

export async function watch(
  entry: LocalRun,
  signal: AbortSignal,
  onProgress: (status: Update) => void,
  request?: CartridgeRequest,
): Promise<LocalRun> {
  const { id, total, offset } = entry
  let misses = 0,
    completed = offset,
    confirmed = !request
  try {
    for (;;) {
      signal.throwIfAborted()
      const stopping = pending.has(id)
      // Only the first explicit call can submit. Network errors, reloads and
      // later tabs always look up the same ticket.
      const start = request
      request = undefined
      let result: PassStatus
      try {
        result = await (start
          ? api(id, 'start', { request: start, total, offset, ideas: entry.ideas })
          : api(id, stopping ? 'stop' : 'status'))
        if (!confirmed) channel?.postMessage({ key: slot(entry) })
        confirmed = true
        misses = 0
      } catch (problem) {
        const status = (problem as { status?: number }).status
        if (start && status && status !== 409 && status < 500) throw problem
        if (status === 404 && (confirmed || misses >= 2))
          throw Error('The studio could not recover this run. No new request was sent. Retry when ready.')
        onProgress({ completed, confirmed, reconnecting: true, stopping })
        misses++
        await new Promise((resolve) => setTimeout(resolve, Math.min(9000, 1000 * misses)))
        continue
      }
      if (
        result.total !== total ||
        !Number.isInteger(result.completed) ||
        result.completed < offset ||
        result.completed > total
      )
        throw Error('The studio returned unexpected progress. Your project is unchanged.')
      completed = result.completed
      if (result.status !== 'running') {
        const steps = result.steps?.map((s) => readCartridgeSource(s))
        if (
          !steps ||
          steps.length + offset !== completed ||
          steps.some((s) => !s) ||
          (result.status === 'ready' && completed !== total)
        )
          throw Error('The studio returned invalid source. Your project is unchanged.')
        const values = [...entry.steps, ...(steps as Cartridge[])]
        if (values.some((s) => s.id !== values[0].id) && !offset)
          throw Error('The returned drafts do not belong to one game.')
        const failure =
          result.status === 'ready'
            ? undefined
            : result.status === 'stopped'
              ? 'Stopped by you.'
              : result.status === 'interrupted'
                ? 'The studio closed during this run.'
                : result.error || 'The pass failed.'
        return {
          ...entry,
          steps: values,
          selected: values.length - 1,
          done: true,
          failure,
          fallback: values.length ? undefined : entry.fallback,
          fallbackDetails: values.length ? undefined : entry.fallbackDetails,
          image: failure ? entry.image : undefined,
        }
      }
      onProgress({ completed, confirmed, stopping })
      await new Promise((resolve) => setTimeout(resolve, 1100))
    }
  } finally {
    pending.delete(id)
  }
}
