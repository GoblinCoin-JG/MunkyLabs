// Ordinary browser saves keep their original record shape. For larger
// libraries, separate repeated source, artwork and audio from the small JSON
// fields. Data in the store is private to the studio. Public backups retain
// their own versioned format and checksum.
const format = 'ml-browser-pool-v1'
const token = '\u0000munky/'
export const partLength = 4 * 1024 * 1024
type Index = { format: typeof format; lengths: number[]; parts: number }
const damaged = () => Error('This browser save is incomplete. Reopen a full backup before clearing browser data.')

// Avoid serializing a small library twice. This is only an estimate used
// to decide when to pool, never a limit on project or archive size.
function large(value: unknown) {
  let remaining = partLength
  function visit(v: unknown): boolean {
    if (typeof v === 'string') remaining -= v.length + 2
    else if (v && typeof v === 'object') {
      for (const k in v) {
        if (!Object.hasOwn(v, k)) continue
        remaining -= k.length + 4
        if (remaining <= 0 || visit((v as Record<string, unknown>)[k])) return true
      }
    } else remaining -= 10
    return remaining <= 0
  }
  return visit(value)
}

export function storageParts<T>(value: T) {
  if (!large(value)) return { header: value, parts: [] as string[] }
  const texts: string[] = []
  const ids = new Map<string, number>()
  const json = JSON.stringify(value, (_, v) => {
    if (typeof v !== 'string' || (v.length < 512 && !v.startsWith(token))) return v
    let id = ids.get(v)
    if (id === undefined) {
      id = texts.push(v) - 1
      ids.set(v, id)
    }
    return token + id
  })
  const parts: string[] = []
  const lengths: number[] = []
  let part = ''
  for (const source of [json, ...texts]) {
    lengths.push(source.length)
    for (let offset = 0; offset < source.length;) {
      const count = Math.min(partLength - part.length, source.length - offset)
      part += source.slice(offset, offset + count)
      offset += count
      if (part.length === partLength) {
        parts.push(part)
        part = ''
      }
    }
  }
  if (part) parts.push(part)
  const header: Index = { format, lengths, parts: parts.length }
  return { header, parts }
}

export function storageIndex(value: unknown): Index | undefined {
  if (!value || typeof value !== 'object' || (value as Index).format !== format) return
  const index = value as Index
  if (
    !Array.isArray(index.lengths) ||
    !index.lengths.length ||
    !index.lengths.every((n) => Number.isSafeInteger(n) && n > 0) ||
    !Number.isSafeInteger(index.parts) ||
    index.parts < 1 ||
    index.parts > 4096 ||
    Math.ceil(index.lengths.reduce((a, b) => a + b, 0) / partLength) !== index.parts
  )
    throw damaged()
  return index
}

export function joinStorage<T>(index: Index, parts: unknown[]): T {
  if (parts.length !== index.parts) throw damaged()
  let n = 0,
    offset = 0
  // Join one value at a time so the whole library need not fit in a
  // single string. Lengths count JS code units, including surrogate pairs.
  function take(length: number) {
    let text = ''
    while (length > 0) {
      const part = parts[n]
      if (
        typeof part !== 'string' ||
        !part.length ||
        part.length > partLength ||
        (n < parts.length - 1 && part.length !== partLength)
      )
        throw damaged()
      const count = Math.min(length, part.length - offset)
      text += part.slice(offset, offset + count)
      offset += count
      length -= count
      if (offset === part.length) {
        n++
        offset = 0
      }
    }
    return text
  }
  const [data, ...texts] = index.lengths.map(take)
  if (n !== index.parts || offset) throw damaged()
  try {
    return JSON.parse(data, (_, v) => {
      if (typeof v !== 'string' || !v.startsWith(token)) return v
      const id = Number(v.slice(token.length))
      if (!Number.isSafeInteger(id) || id < 0 || id >= texts.length || token + id !== v) throw damaged()
      return texts[id]
    })
  } catch {
    throw damaged()
  }
}
