// Imported data is reduced to a small, self-contained format before it becomes
// part of a project. Neither the guest nor the model sees these strings.
export type ModelAsset = { key: string; title: string; color: string; geometry: string }
export type SoundAsset = { key: string; title: string; gain: number; audio: string }
export type Media = { models?: ModelAsset[]; sounds?: SoundAsset[] }
export const maxVertices = 20000
export const maxFaces = 16000
export const maxMeshDraws = 120000
export const soundRate = 24000
export const maxSeconds = 30
export const maxBankSeconds = 90
export const soundPrefix = 'data:audio/wav;base64,'
export const mediaTitle = (value: unknown): value is string =>
  typeof value === 'string' && !!value.trim() && value.length <= 100 && !/[\u0000-\u001f]/.test(value)

export function mediaKey(kind: 'models' | 'sounds', key: unknown): key is string {
  return typeof key === 'string' && (kind === 'models' ? /^model[1-4]$/ : /^sound[1-6]$/).test(key)
}

// Normalized Wavefront geometry. Only finite vertices in a unit cube and
// literal, positive triangle indices survive import. No material references.
export function triangles(geometry: string) {
  const invalid = () => Error('Invalid model geometry. Reimport the original OBJ or GLB.')
  if (typeof geometry !== 'string' || geometry.length > 1_600_000 || !geometry.endsWith('\n')) throw invalid()
  const vertices: number[] = [],
    out: number[] = []
  const lines = geometry.slice(0, -1).split('\n')
  if (lines.length > maxVertices + maxFaces) throw invalid()
  for (const line of lines) {
    if (line.length > 55) throw invalid()
    const parts = line.split(' ')
    if (parts.length !== 4) throw invalid()
    if (parts[0] === 'v') {
      if (vertices.length >= maxVertices * 3 || out.length) throw invalid()
      for (let j = 1; j < 4; j++) {
        if (!/^-?0(?:\.[0-9]{1,6})?$/.test(parts[j]) || Math.abs(Number(parts[j])) > 0.5) throw invalid()
        vertices.push(Number(parts[j]))
      }
    } else if (parts[0] === 'f') {
      if (out.length >= maxFaces * 9) throw invalid()
      for (let j = 1; j < 4; j++) {
        const k = (Number(parts[j]) - 1) * 3
        if (!/^[1-9][0-9]{0,4}$/.test(parts[j]) || k >= vertices.length) throw invalid()
        out.push(vertices[k], vertices[k + 1], vertices[k + 2])
      }
      const n = out.length - 9
      const a = out[n + 3] - out[n],
        b = out[n + 4] - out[n + 1],
        c = out[n + 5] - out[n + 2]
      const x = out[n + 6] - out[n],
        y = out[n + 7] - out[n + 1],
        z = out[n + 8] - out[n + 2]
      if (!(b * z - c * y || c * x - a * z || a * y - b * x)) throw invalid()
    } else throw invalid()
  }
  if (!out.length) throw invalid()
  return Float32Array.from(out)
}
export type ModelBank = Map<string, { points: Float32Array; color: string }>
export function modelBank(models: ModelAsset[] = []): ModelBank {
  return new Map(models.map((m) => [m.key, { points: triangles(m.geometry), color: m.color }]))
}

export function readModels(input: unknown): ModelAsset[] | undefined {
  if (!Array.isArray(input) || input.length > 4) return
  const values: ModelAsset[] = []
  for (const entry of input) {
    if (
      !entry ||
      !mediaKey('models', entry.key) ||
      !mediaTitle(entry.title) ||
      values.some((v) => v.key === entry.key) ||
      typeof entry.color !== 'string' ||
      !/^#[0-9a-f]{6}$/i.test(entry.color)
    )
      return
    try {
      triangles(entry.geometry)
    } catch {
      return
    }
    values.push({ key: entry.key, title: entry.title, color: entry.color, geometry: entry.geometry })
  }
  return values
}

// PCM16 mono keeps duration, memory and playback predictable across exports.
export function encodeSound(samples: Float32Array) {
  if (!samples.length || samples.length > soundRate * maxSeconds)
    throw Error('Choose a sound up to 30 seconds long.')
  const buffer = new ArrayBuffer(44 + samples.length * 2),
    data = new DataView(buffer)
  const put = (i: number, s: string) => {
    for (let j = 0; j < s.length; j++) data.setUint8(i + j, s.charCodeAt(j))
  }
  put(0, 'RIFF')
  data.setUint32(4, buffer.byteLength - 8, true)
  put(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 1, true)
  data.setUint32(24, soundRate, true)
  data.setUint32(28, soundRate * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  put(36, 'data')
  data.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++)
    data.setInt16(44 + i * 2, Math.round(Math.min(1, Math.max(-1, samples[i])) * 32767), true)
  const bytes = new Uint8Array(buffer)
  let value = ''
  for (let i = 0; i < bytes.length; i += 16384) value += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return soundPrefix + btoa(value)
}
export function soundData(audio: string) {
  if (
    typeof audio !== 'string' ||
    !audio.startsWith(soundPrefix) ||
    audio.length > ((44 + soundRate * 2 * maxSeconds) * 4) / 3 + 32
  )
    throw Error('Choose a sound up to 30 seconds long.')
  const src = audio.slice(soundPrefix.length)
  const text = atob(src)
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i)
  const d = new DataView(bytes.buffer)
  const u = (i: number) => d.getUint32(i, true)
  if (
    bytes.length < 46 ||
    bytes.length > 44 + soundRate * 2 * maxSeconds ||
    bytes.length % 2 ||
    btoa(text) !== src ||
    text.slice(0, 4) !== 'RIFF' ||
    u(4) !== bytes.length - 8 ||
    text.slice(8, 16) !== 'WAVEfmt ' ||
    u(16) !== 16 ||
    u(20) !== 65537 ||
    u(24) !== soundRate ||
    u(28) !== soundRate * 2 ||
    u(32) !== 1048578 ||
    text.slice(36, 40) !== 'data' ||
    u(40) !== bytes.length - 44
  )
    throw Error('Invalid project audio. Reimport the clip.')
  return d
}
export function seconds(audio: string) {
  const base64 = audio.length - soundPrefix.length
  return (base64 * 0.75 - (audio.endsWith('==') ? 2 : audio.endsWith('=') ? 1 : 0) - 44) / (2 * soundRate)
}
export function readSounds(input: unknown): SoundAsset[] | undefined {
  if (!Array.isArray(input) || input.length > 6) return
  const values: SoundAsset[] = []
  let samples = 0
  for (const entry of input) {
    if (
      !entry ||
      !mediaKey('sounds', entry.key) ||
      !mediaTitle(entry.title) ||
      values.some((v) => v.key === entry.key) ||
      !Number.isFinite(entry.gain) ||
      entry.gain < 0 ||
      entry.gain > 1
    )
      return
    try {
      samples += (soundData(entry.audio).byteLength - 44) / 2
    } catch {
      return
    }
    if (samples > maxBankSeconds * soundRate) return
    values.push({ key: entry.key, title: entry.title, gain: entry.gain, audio: entry.audio })
  }
  return values
}
