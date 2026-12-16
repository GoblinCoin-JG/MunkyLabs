import type { StudioRequest, StudioResult, AIStatus } from './types.ts'
import { localReply } from './local.ts'
import { readPlan, validGeneratedImage } from './validate.ts'
import { readCartridge, readCartridgeRequest, type CartridgeRequest } from './cartridge.ts'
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

export async function getAIStatus(): Promise<AIStatus> {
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
      signal: AbortSignal.timeout(10000),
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
    headers: { ...headers, 'Content-Type': 'application/json' },
  })
  const data = await response.json().catch(() => null)
  if (!response.ok || !data)
    throw new Error(data?.error || 'Studio AI is unavailable. Check the server connection.')
  return data
}

async function attachment(image: string, signal?: AbortSignal): Promise<string> {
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

export async function askStudio(
  request: StudioRequest,
  options: { local?: boolean; signal?: AbortSignal } = {},
): Promise<StudioResult> {
  const local = options.local ?? !(await getAIStatus()).available
  options.signal?.throwIfAborted()
  if (local) return localReply(request)
  const image = request.image ? await attachment(request.image, options.signal) : undefined
  const result = readPlan(await send('chat', { ...request, image }, options.signal))
  if (!result) throw new Error('Codex returned an unsupported plan. Try a smaller request.')
  return result
}

export async function generateImage(prompt: string, signal?: AbortSignal): Promise<string> {
  const data = await send('image', { prompt }, signal)
  const { image } = data
  if (!validGeneratedImage(image)) {
    throw new Error('The image could not be generated. Try a different prompt.')
  }
  return image
}

/** An explicit generation request. Chat plans can never create, revise or start cartridges. */
export async function generateCartridge(request: CartridgeRequest, signal?: AbortSignal): Promise<Cartridge> {
  signal?.throwIfAborted()
  const input = readCartridgeRequest(request)
  if (!input) throw new Error('Check the selected version and enter a request of 1–6,000 characters.')
  const data = readCartridge(await send('cartridge', input, signal))
  if (!data || (input.previous && input.previous.id !== data.id)) {
    throw new Error('Codex returned an invalid prototype. Your previous version is unchanged.')
  }
  return data
}
