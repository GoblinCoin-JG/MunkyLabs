// Use the same 480 x 270 snapshots the playtest shows. Ignore the alpha
// channel and small encoding differences. No frame data leaves this browser.
export const columns = 480,
  rows = 270
export type Area = [number, number, number, number]
export const whole: Area = [0, 0, columns, rows]
export type Sample = { pixels: Uint8Array; index: number }
export type Change = { count: number; total: number; bounds?: Area; percent: number }
export const areaOf = (x0: number, y0: number, x1: number, y1: number): Area => {
  const l = Math.max(0, Math.min(columns - 1, Math.floor(Math.min(x0, x1))))
  const t = Math.max(0, Math.min(rows - 1, Math.floor(Math.min(y0, y1))))
  return [
    l,
    t,
    Math.max(l + 1, Math.min(columns, Math.ceil(Math.max(x0, x1)))),
    Math.max(t + 1, Math.min(rows, Math.ceil(Math.max(y0, y1)))),
  ]
}
export function distances(left: Uint8ClampedArray, right: Uint8ClampedArray) {
  if (left.length !== columns * rows * 4 || left.length !== right.length)
    throw Error('Use frames of the same size.')
  const pixels = new Uint8Array(columns * rows)
  for (let j = 0, i = 0; j < pixels.length; j++, i += 4) {
    pixels[j] = Math.max(
      Math.abs(left[i] - right[i]),
      Math.abs(left[i + 1] - right[i + 1]),
      Math.abs(left[i + 2] - right[i + 2]),
    )
  }
  return pixels
}
export function changesIn(pixels: Uint8Array, threshold: number, area: Area): Change {
  const [x0, y0, x1, y1] = area
  let count = 0,
    left = x1,
    right = x0,
    top = y1,
    bottom = y0
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      if (pixels[y * columns + x] < threshold) continue
      count++
      if (x < left) left = x
      if (x >= right) right = x + 1
      if (y < top) top = y
      bottom = y + 1
    }
  const total = (x1 - x0) * (y1 - y0)
  return { count, total, percent: (100 * count) / total, bounds: count ? [left, top, right, bottom] : undefined }
}
export function areaFraction([x0, y0, x1, y1]: Area): Area {
  return [x0 / columns, y0 / rows, x1 / columns, y1 / rows]
}
export const percentText = (n: number) =>
  n === 0 ? '0%' : n < 0.1 ? '<0.1%' : n.toFixed(1).replace(/\.0$/, '') + '%'
type Snapshot = { image: string }
export async function sampleDifferences(
  left: Snapshot[],
  right: Snapshot[],
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const canvas = document.createElement('canvas')
  canvas.width = columns
  canvas.height = rows
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw Error('The browser could not prepare the preview.')
  async function read(src: string) {
    if (!src.startsWith('data:image/')) throw Error('This frame is unavailable.')
    const image = new Image()
    image.src = src
    await image.decode()
    signal.throwIfAborted()
    ctx!.clearRect(0, 0, columns, rows)
    ctx!.drawImage(image, 0, 0, columns, rows)
    return ctx!.getImageData(0, 0, columns, rows).data
  }
  const samples: Sample[] = []
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    signal.throwIfAborted()
    const a = left[index].image,
      b = right[index].image
    if (!a || !b) continue
    const pixels = a === b ? new Uint8Array(columns * rows) : distances(await read(a), await read(b))
    samples.push({ index, pixels })
    progress(index + 1)
  }
  if (!samples.length) throw Error('Run both versions again to capture frames.')
  return samples
}
