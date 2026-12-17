import type { StudioRequest, StudioResult, AIStatus } from './types.ts'
import { preferenceHeaders } from './codexPreferences.ts'
import { localReply } from './local.ts'
import { readRequest, readPlan, validGeneratedImage } from './validate.ts'
import { readReview, type ReviewInput } from '../book/review.ts'
import { readTurn, readMove, type Turn } from '../checks/turn.ts'
import { assessment, type Observation } from '../checks/evidence.ts'
import { readFeel } from '../custom/feel.ts'
import { readEditorRequest, readEditorDraft, type EditorRequest } from '../workshop/editorDraft.ts'
import { readIdeas } from '../workshop/ideas.ts'
import { parseCheck } from '../checks/model.ts'
import { readCartridge, readCartridgeSource, readCartridgeRequest, type CartridgeRequest } from './cartridge.ts'
import type { Cartridge } from '../engine/cartridge/guide.ts'

export * from './types.ts'
export { localReply }
export type { CartridgeRequest }

declare const MUNKY_PORTABLE: boolean | undefined
const prefix = '/api/studio/'
const headers = { 'X-MunkyLabs': 'studio' }

export const portableStudio =
  (typeof MUNKY_PORTABLE !== 'undefined' && MUNKY_PORTABLE) ||
  (typeof location !== 'undefined' && location.protocol === 'file:')

let codexActive = false
export async function getAIStatus(): Promise<AIStatus> {
  const status = await connectionStatus()
  codexActive = status.available && status.provider === 'codex' && !!status.catalog
  return status
}
async function connectionStatus(): Promise<AIStatus> {
  if (portableStudio)
    return {
      available: false,
      provider: 'local',
      images: false,
      reason: 'This standalone copy runs on your device.',
    }
  try {
    const response = await fetch(prefix + 'status', {
      headers,
      signal: AbortSignal.timeout(20000),
      cache: 'no-store',
    })
    if (response.ok) {
      const result = await response.json()
      if (typeof result?.available === 'boolean') return result
    }
  } catch {
    /* Static deployments and offline sessions can still use commands. */
  }
  return { available: false, reason: 'Start the studio server to connect Codex.' }
}

async function send(path: string, body: unknown, signal?: AbortSignal) {
  const response = await fetch(prefix + path, {
    method: 'POST',
    signal,
    body: JSON.stringify(body),
    headers: { ...headers, ...(codexActive ? preferenceHeaders() : {}), 'Content-Type': 'application/json' },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data)
    throw new Error(data?.error || 'Studio AI is unavailable. Check the server connection.')
  return data
}

export async function attachment(image: string, signal?: AbortSignal): Promise<string> {
  if (/^data:image\/(?:png|webp|jpeg);base64,/.test(image) && image.length <= 7000000) return image
  // The sample project ships with static artwork. Resolve only those local paths.
  if (/^\/art\/[a-z0-9-]+\.(?:webp|png|jpe?g)$/i.test(image)) {
    const file = await fetch(image, { signal, redirect: 'error' })
    if (file.ok) {
      const blob = await file.blob()
      if (/^image\/(?:webp|png|jpeg)$/.test(blob.type) && blob.size < 5250000) {
        return new Promise((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => resolve(String(reader.result))
          reader.onerror = () => reject(new Error('Could not read that image.'))
          reader.readAsDataURL(blob)
        })
      }
    }
  }
  throw new Error('Attach a PNG, JPEG or WebP image under 5 MB.')
}

export async function prepareChat(request: StudioRequest, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const image = request.image ? await attachment(request.image, signal) : undefined
  const input = readRequest({ ...request, image })
  if (!input) throw Error('Check the message, project and reference. Use up to 6,000 characters.')
  return input
}
export async function askStudio(
  request: StudioRequest,
  options: { local?: boolean; signal?: AbortSignal } = {},
): Promise<StudioResult> {
  const local = options.local ?? !(await getAIStatus()).available
  options.signal?.throwIfAborted()
  if (local) return localReply(request)
  const input = await prepareChat(request, options.signal)
  const result = readPlan(await send('chat', input, options.signal))
  if (!result) throw new Error('Codex returned an unsupported plan. Try a smaller request.')
  return result
}

export async function requestReview(input: ReviewInput, signal: AbortSignal) {
  const review = readReview(await send('design', input, signal))
  if (!review) throw Error('The design review could not be read. Try again.')
  return review
}

export async function assessCheck(evidence: Observation, image: string | undefined, signal: AbortSignal) {
  const result = assessment(
    await send('playtest', { action: 'review', evidence, image }, signal),
    evidence,
    !!image,
  )
  if (!result) throw Error('The playtest review was incomplete. Your check and game are unchanged.')
  return result
}

export async function suggestFeel(source: Cartridge, goal: string, signal: AbortSignal) {
  const game = readCartridgeSource(source)
  if (!game) throw Error('Choose a saved game.')
  const plan = readFeel(await send('feel', { game, goal }, signal), game)
  if (!plan) throw Error('The proposed settings no longer fit this game.')
  return plan
}

export function requestWorkspace(
  input: import('../onboarding/brief.ts').Request,
  signal: AbortSignal,
): Promise<unknown> {
  return send('onboarding', input, signal)
}

export async function draftEditor(input: EditorRequest, signal: AbortSignal) {
  const request = readEditorRequest(input)
  if (!request) throw Error('Choose a valid plan and describe what you need in up to 1,800 characters.')
  const result = readEditorDraft(await send('editor', request, signal), request)
  if (!result) throw Error('The proposed editor could not be read. Your work is unchanged.')
  return result
}

export async function suggestIdeas(source: Cartridge, context: string, focus: string, signal: AbortSignal) {
  const game = readCartridgeSource(source)
  if (!game) throw Error('Choose a saved game.')
  const list = readIdeas(await send('ideas', { game, context, focus }, signal), game)
  if (!list) throw Error('The suggestions no longer match this game. Try again.')
  return list
}

export async function nextMove(input: Turn, image: string | undefined, signal: AbortSignal) {
  const turn = readTurn(input)
  if (!turn || (image !== undefined && (!validGeneratedImage(image) || image.length > 900000)))
    throw Error('The next playtest frame could not be prepared.')
  const result = readMove(await send('playtest', { action: 'play', turn, image }, signal), turn)
  if (!result) throw Error('Codex returned an invalid move. Nothing from this request was played.')
  return result
}

export async function suggestCheck(source: Cartridge, goal: string, signal: AbortSignal) {
  const game = readCartridgeSource(source)
  if (!game) throw Error('Choose another game version.')
  const check = parseCheck(await send('playtest', { game, goal }, signal))
  if (!check) throw Error('The playtest could not be read. Try a simpler check.')
  return check
}
export async function generateImage(prompt: string, signal?: AbortSignal): Promise<string> {
  const data = await send('image', { prompt }, signal)
  const { image } = data
  if (!validGeneratedImage(image)) {
    throw new Error('The image could not be generated. Try a different prompt.')
  }
  return image
}

export type GenerationInput = CartridgeRequest & {
  media?: Pick<Cartridge, 'models' | 'sounds'>
  assets?: Cartridge['assets']
  editor?: Cartridge['editor']
}
export async function prepareGeneration(request: GenerationInput, signal?: AbortSignal) {
  signal?.throwIfAborted()
  const image = request.image ? await attachment(request.image, signal) : undefined
  const {
    media = request.previous,
    assets = request.previous?.assets,
    editor = request.previous?.editor,
    previous,
    ...fields
  } = request
  const input = readCartridgeRequest({
    ...fields,
    previous: previous && {
      ...previous,
      assets: undefined,
      models: undefined,
      sounds: undefined,
      editor: undefined,
    },
    models: media?.models?.map(({ key, title }) => ({ key, title })),
    sounds: media?.sounds?.map(({ key, title }) => ({ key, title })),
    system: editor?.system,
    inputs: editor?.inputs,
    editableInputs: editor?.editableInputs,
    sprites: assets?.map(({ key, title, sheet }) => ({ key, title, sheet })),
    image,
  })
  if (!input) throw new Error('Check the selected version and enter a request of 1–6,000 characters.')
  return input
}

export function attachLocalData(
  request: Pick<GenerationInput, 'assets' | 'media' | 'editor' | 'kind' | 'previous'>,
  response: Cartridge,
) {
  const {
    media = request.previous,
    assets = request.previous?.assets,
    editor = request.previous?.editor,
  } = request
  const data = readCartridge({
    ...response,
    models: media?.models?.length ? media.models : undefined,
    sounds: media?.sounds?.length ? media.sounds : undefined,
    assets: assets?.length ? assets : undefined,
    editor: request.kind === 'tool' ? editor : undefined,
    systems: request.kind === 'game' ? response.systems : undefined,
  })
  if (!data || (request.previous && request.previous.id !== data.id)) {
    throw new Error('Codex returned an invalid prototype. Your previous version is unchanged.')
  }
  return data
}

/** An explicit generation request. Chat plans can never create, revise or start cartridges. */
export async function generateCartridge(request: GenerationInput, signal?: AbortSignal): Promise<Cartridge> {
  const input = await prepareGeneration(request, signal)
  const response = await send('cartridge', input, signal)
  return attachLocalData(request, response)
}
