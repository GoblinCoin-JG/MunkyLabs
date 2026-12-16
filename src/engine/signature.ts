// The backup parser and the browser can serialize identical objects in different
// key orders. Keep array order and all user content, including images and source.
export function stable(value: unknown) {
  return JSON.stringify(value, (_, v) => {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return v
    return Object.fromEntries(
      Object.keys(v)
        .sort()
        .map((k) => [k, v[k]]),
    )
  })
}

const cache = new WeakMap<object, string>()
const projections = new WeakMap<object, string>()
// A compact change indicator, never used as an identity or for file validation.
export function digest(item: object, read: () => string, memo = projections) {
  let saved = memo.get(item)
  if (saved) return saved
  const value = read()
  let a = 0x811c9dc5,
    b = 11
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i)
    a = Math.imul(a ^ c, 16777619)
    b = (Math.imul(b, 31) + c) | 0
  }
  saved = value.length + '.' + (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36)
  memo.set(item, saved)
  return saved
}

export function systemVersion(system: object) {
  return digest(system, () => stable(system), cache)
}
