export function hex(r: number, g: number, b: number) {
  return '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')
}

export function pick(image: HTMLImageElement, x: number, y: number) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, Math.floor(x * image.naturalWidth), Math.floor(y * image.naturalHeight), 1, 1, 0, 0, 1, 1)
  const [r, g, b, alpha] = ctx.getImageData(0, 0, 1, 1).data
  return alpha ? hex(r, g, b) : undefined
}

/** Choose distinct, frequent colors from a downsampled image, then refine them against the source. */
export function palette(image: HTMLImageElement) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 84
  const ctx = canvas.getContext('2d')!
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  const bytes = ctx.getImageData(0, 0, canvas.width, canvas.height).data
  const groups = new Map<number, number[]>()
  for (let i = 0; i < bytes.length; i += 4) {
    if (bytes[i + 3] < 90) continue
    const r = bytes[i],
      g = bytes[i + 1],
      b = bytes[i + 2]
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const bin = groups.get(key) || [0, 0, 0, 0]
    bin[0] += r
    bin[1] += g
    bin[2] += b
    bin[3]++
    groups.set(key, bin)
  }
  const samples = [...groups.values()].map(([r, g, b, n]) => [r / n, g / n, b / n, n]).sort((a, b) => b[3] - a[3])
  if (!samples.length) return []
  const distance = (a: number[], b: number[]) =>
    (a[0] - b[0]) ** 2 + 1.5 * (a[1] - b[1]) ** 2 + 0.7 * (a[2] - b[2]) ** 2
  let colors = [samples[0]]
  while (colors.length < 5) {
    let best = 0,
      winner
    for (const s of samples) {
      const d = Math.min(...colors.map((c) => distance(c, s)))
      if (d < 550) continue
      const score = d * Math.sqrt(s[3])
      if (score > best) {
        best = score
        winner = s
      }
    }
    if (!winner) break
    colors.push(winner)
  }
  for (let pass = 0; pass < 5; pass++) {
    const groups = colors.map(() => [0, 0, 0, 0])
    for (const s of samples) {
      const nearest = colors.reduce((a, b) => (distance(a, s) < distance(b, s) ? a : b))
      const bin = groups[colors.indexOf(nearest)]
      for (let i = 0; i < 3; i++) bin[i] += s[i] * s[3]
      bin[3] += s[3]
    }
    colors = groups.map(([r, g, b, n], i) => (n ? [r / n, g / n, b / n] : colors[i]))
  }
  const luminance = ([r, g, b]: number[]) => 0.3 * r + 0.59 * g + 0.11 * b
  return [...new Set(colors.sort((a, b) => luminance(a) - luminance(b)).map(([r, g, b]) => hex(r, g, b)))]
}

export async function extract(src: string) {
  const img = new Image()
  img.src = src
  await img.decode()
  return palette(img)
}
