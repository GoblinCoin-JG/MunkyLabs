export type SpriteClip = { name: string; from: number; to: number; fps: number; mode: 'loop' | 'once' | 'bounce' }
export type SpriteSheet = { columns: number; rows: number; clips: SpriteClip[] }
export type Sprite = {
  bitmap: ImageBitmap
  sheet?: SpriteSheet
  /** Logical size of one frame, used for fitting a layer. */
  width: number
  height: number
}

export const maxCells = 256,
  maxClips = 8
const whole = (n: unknown, min: number, max: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max
export function validClipName(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value === value.trim() &&
    value.length > 0 &&
    value.length <= 32 &&
    !/[\u0000-\u001f\u007f]/.test(value)
  )
}
export function readSheet(input: unknown, width = Infinity, height = Infinity): SpriteSheet | undefined {
  if (!input || typeof input !== 'object') return
  const { columns, rows, clips } = input as Record<string, unknown>
  if (
    !whole(columns, 1, Math.min(32, width)) ||
    !whole(rows, 1, Math.min(32, height)) ||
    columns * rows < 2 ||
    columns * rows > maxCells ||
    !Array.isArray(clips) ||
    !clips.length ||
    clips.length > maxClips
  )
    return
  const result: SpriteClip[] = []
  for (const entry of clips) {
    if (!entry || typeof entry !== 'object') return
    const { name, from, to, fps, mode } = entry
    if (
      !validClipName(name) ||
      result.some((c) => c.name.toLowerCase() === name.toLowerCase()) ||
      !whole(from, 1, columns * rows) ||
      !whole(to, from, columns * rows) ||
      !whole(fps, 1, 60) ||
      !['loop', 'once', 'bounce'].includes(mode)
    )
      return
    result.push({ name, from, to, fps, mode })
  }
  return { columns, rows, clips: result }
}

// Clips and the UI count cells from 1 across each row. Both players derive
// frames from simulation time, so a pause, reset or recorded replay stays in sync.
export function clipFrame({ from, to, fps, mode }: SpriteClip, seconds: number) {
  const span = to - from
  if (!span) return from
  const tick = Math.floor(Math.max(0, seconds) * fps + 1e-8)
  if (mode === 'once') return from + Math.min(tick, span)
  if (mode === 'bounce') return to - Math.abs((tick % (2 * span)) - span)
  return from + (tick % (span + 1))
}

export function frameRect(
  width: number,
  height: number,
  { columns, rows }: Pick<SpriteSheet, 'columns' | 'rows'>,
  frame: number,
) {
  const col = (frame - 1) % columns,
    row = Math.floor((frame - 1) / columns)
  const x = Math.floor((col * width) / columns),
    y = Math.floor((row * height) / rows)
  return [
    x,
    y,
    Math.floor(((col + 1) * width) / columns) - x,
    Math.floor(((row + 1) * height) / rows) - y,
  ] as const
}

export function paintSprite(
  g: CanvasRenderingContext2D,
  { bitmap, sheet }: Sprite,
  w: number,
  h: number,
  seconds: number,
  clipName: unknown,
) {
  if (clipName != null && clipName !== '' && !validClipName(clipName))
    throw Error('Use an animation name from the artwork.')
  if (!sheet && !clipName) {
    g.drawImage(bitmap, -w / 2, -h / 2, w, h)
    return
  }
  const clip = clipName ? sheet?.clips.find((c) => c.name === clipName) : sheet?.clips[0]
  if (!sheet || !clip)
    throw Error('Unknown animation “' + String(clipName) + '”. Check the clip names in the artwork.')
  // Nearest-neighbor sampling keeps pixels from adjacent frames out of a scaled sprite.
  g.imageSmoothingEnabled = false
  g.drawImage(
    bitmap,
    ...frameRect(bitmap.width, bitmap.height, sheet, clipFrame(clip, seconds)),
    -w / 2,
    -h / 2,
    w,
    h,
  )
}
