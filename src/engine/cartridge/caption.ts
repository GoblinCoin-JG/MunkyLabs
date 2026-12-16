// Keep the host's font metrics local. No layout or browser API is exposed
// to game code and the same commands work in the exported player.
const segmenter =
  typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : undefined

export function wrapCaption(text: string, width: number, maxLines: number, measure: (value: string) => number) {
  const rows: string[] = []
  if (!text.trim()) return rows
  const parts = text.trim().split(/\r\n?|\n/)
  for (const [paragraph, item] of parts.entries()) {
    let rest = item.trim().replace(/[\t ]+/g, ' ')
    if (!rest && rows.length < maxLines - 1) {
      rows.push('')
      continue
    }
    // Split only when necessary. Breaking on grapheme boundaries also
    // handles languages without spaces and emoji joined by zero-width marks.
    while (rest || paragraph < parts.length - 1) {
      const last = rows.length === maxLines - 1
      if ((!last || paragraph === parts.length - 1) && measure(rest) <= width) {
        rows.push(rest)
        break
      }
      const chars = segmenter ? Array.from(segmenter.segment(rest), (part) => part.segment) : Array.from(rest)
      const suffix = last ? '…' : ''
      let lo = 0,
        hi = chars.length
      while (lo < hi) {
        const n = Math.ceil((lo + hi) / 2)
        if (measure(chars.slice(0, n).join('') + suffix) <= width) lo = n
        else hi = n - 1
      }
      if (last) {
        rows.push(chars.slice(0, lo).join('').trimEnd() + suffix)
        return rows
      }
      // fillText's maxWidth handles a single glyph wider than its box.
      const space = chars.lastIndexOf(' ', lo)
      const cut = space > 0 ? space : Math.max(1, lo)
      rows.push(chars.slice(0, cut).join('').trimEnd())
      rest = chars.slice(cut).join('').trimStart()
      if (!rest) break
    }
  }
  return rows
}

const captions = new WeakMap<CanvasRenderingContext2D, Map<string, string[]>>()
export function drawCaption(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  size: number,
  width: unknown,
  count: unknown,
) {
  if (
    typeof width !== 'number' ||
    !Number.isFinite(width) ||
    width < 1 ||
    width > 1920 ||
    typeof count !== 'number' ||
    !Number.isInteger(count) ||
    count < 1 ||
    count > 6
  )
    throw Error('Choose a caption width from 1 to 1,920 pixels and one to six lines.')
  let cache = captions.get(g)
  if (!cache) {
    cache = new Map()
    captions.set(g, cache)
  }
  const key = [g.font, width, count, text].join('\n')
  let rows = cache.get(key)
  if (!rows) {
    rows = wrapCaption(text, width, count, (value) => g.measureText(value).width)
    if (cache.size >= 96) cache.delete(cache.keys().next().value!)
    cache.set(key, rows)
  }
  for (const [i, row] of rows.entries()) {
    if (row) g.fillText(row, x, y + (i - (rows.length - 1) / 2) * size * 1.2, width)
  }
}
