import { readSheet, type Sprite } from './sheets.ts'
import type { Cartridge } from './guide'

type Art = NonNullable<Cartridge['assets']>[number]
const maxSide = 1536
const maxPixels = 8 * maxSide * maxSide
const maxCharacters = 10_000_000
const validSize = (w: number, h: number) => w > 0 && h > 0 && w <= maxSide && h <= maxSide

// Check encoded dimensions before asking the browser to allocate a bitmap.
// Whole image validation and pixel decoding remain the browser's job.
function dimensions(mime: string, bytes: Uint8Array): [number, number] | undefined {
  const n = bytes.length
  if (n < 24) return
  const data = new DataView(bytes.buffer, bytes.byteOffset, n)
  const tag = (offset: number) =>
    String.fromCharCode(bytes[offset], bytes[offset + 1], bytes[offset + 2], bytes[offset + 3])
  if (mime === 'image/png') {
    if (
      data.getUint32(0) !== 0x89504e47 ||
      data.getUint32(4) !== 0x0d0a1a0a ||
      data.getUint32(8) !== 13 ||
      tag(12) !== 'IHDR'
    )
      return
    for (let p = 8; p + 12 <= n; p += data.getUint32(p) + 12) {
      if (tag(p + 4) === 'acTL') return
      if (tag(p + 4) === 'IDAT') return [data.getUint32(16), data.getUint32(20)]
    }
    return
  }
  if (mime === 'image/jpeg') {
    if (data.getUint16(0) !== 0xffd8) return
    for (let p = 2; p + 4 <= n;) {
      if (bytes[p] !== 0xff) return
      while (bytes[p] === 0xff) p++
      const marker = bytes[p++]
      if (marker === 0xda || marker === 0xd9 || p + 2 > n) return
      const length = data.getUint16(p)
      if (length < 2 || p + length > n) return
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
        if (length < 8) return
        return [data.getUint16(p + 5), data.getUint16(p + 3)]
      }
      p += length
    }
    return
  }
  if (mime !== 'image/webp' || tag(0) !== 'RIFF' || tag(8) !== 'WEBP' || data.getUint32(4, true) + 8 !== n) return
  let canvasWidth = 0,
    canvasHeight = 0
  for (let p = 12; p + 8 <= n;) {
    const kind = tag(p),
      length = data.getUint32(p + 4, true)
    p += 8
    if (p + length > n || kind === 'ANIM' || kind === 'ANMF') return
    if (kind === 'VP8X') {
      if (length !== 10 || bytes[p] & 2) return
      canvasWidth = 1 + bytes[p + 4] + (data.getUint16(p + 5, true) << 8)
      canvasHeight = 1 + bytes[p + 7] + (data.getUint16(p + 8, true) << 8)
    }
    if (kind === 'VP8 ' || kind === 'VP8L') {
      let width: number, height: number
      if (kind === 'VP8 ') {
        if (length < 10 || bytes[p + 3] !== 0x9d || bytes[p + 4] !== 1 || bytes[p + 5] !== 0x2a) return
        width = data.getUint16(p + 6, true) & 0x3fff
        height = data.getUint16(p + 8, true) & 0x3fff
      } else {
        if (length < 5 || bytes[p] !== 0x2f) return
        const packed = data.getUint32(p + 1, true)
        width = (packed & 0x3fff) + 1
        height = ((packed >>> 14) & 0x3fff) + 1
      }
      if (canvasWidth && (canvasWidth !== width || canvasHeight !== height)) return
      return [width, height]
    }
    p += length + (length % 2)
  }
}

function parseAssets(input: unknown) {
  if (!Array.isArray(input) || input.length > 8) return
  const result: { art: Art; bytes: Uint8Array<ArrayBuffer>; mime: string }[] = []
  let characters = 0,
    pixels = 0
  for (const item of input) {
    const { key, title, image } = item ?? {}
    if (
      typeof key !== 'string' ||
      !/^art[1-8]$/.test(key) ||
      result.some((entry) => entry.art.key === key) ||
      typeof title !== 'string' ||
      !title.trim() ||
      title.length > 100 ||
      typeof image !== 'string'
    )
      return
    characters += image.length
    if (characters > maxCharacters) return
    const match = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image)
    if (!match) return
    const [, mime, payload] = match
    let binary: string
    try {
      binary = atob(payload)
    } catch {
      return
    }
    if (btoa(binary) !== payload) return
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    const size = dimensions(mime, bytes)
    if (!size || !validSize(...size)) return
    pixels += size[0] * size[1]
    if (pixels > maxPixels) return
    const sheet = item.sheet === undefined ? undefined : readSheet(item.sheet, ...size)
    if (item.sheet !== undefined && !sheet) return
    result.push({ art: { key, title: title.trim(), image, ...(sheet ? { sheet } : {}) }, mime, bytes })
  }
  return result
}

export function readAssets(input: unknown): Cartridge['assets'] {
  return parseAssets(input)?.map((entry) => entry.art)
}

// Decode once per playtest, outside QuickJS. The guest receives neither
// image bytes nor any object it could use to access the host.
export async function loadSprites(input: unknown) {
  const result = new Map<string, Sprite>()
  if (input === undefined) return result
  const assets = parseAssets(input)
  if (!assets) throw Error('Use up to eight inline PNG, JPEG or WebP images, each up to 1536 pixels per side.')
  let pixels = 0
  try {
    for (const { art, mime, bytes } of assets) {
      const bitmap = await createImageBitmap(new Blob([bytes], { type: mime }))
      const { sheet } = art
      result.set(art.key, {
        bitmap,
        sheet,
        width: bitmap.width / (sheet?.columns || 1),
        height: bitmap.height / (sheet?.rows || 1),
      })
      if (sheet && !readSheet(sheet, bitmap.width, bitmap.height)) throw Error()
      pixels += bitmap.width * bitmap.height
      if (!validSize(bitmap.width, bitmap.height) || pixels > maxPixels) throw Error()
    }
    return result
  } catch {
    closeSprites(result)
    throw Error('Could not decode the project artwork. Check that each image is valid and within the size limit.')
  }
}

export function closeSprites(sprites: Map<string, Sprite>) {
  for (const { bitmap } of sprites.values()) bitmap.close()
  sprites.clear()
}
