import { validateProject } from '../ai/backup.ts'
import type { Project } from '../types'
import type { Checkpoint } from './types'

const mb = 1024 * 1024
const format = 'munkylabs-history'
const maxRows = 500
export const backupLimit = 128 * mb
const maxExpanded = 512 * mb
const maxProject = 100 * mb
type Entry = Pick<Checkpoint, 'time' | 'label'>
type Frame = Entry & { data: string }
type Contents = { current: string; versions: Frame[]; pool: string[] }
export type Backup = { project: Project; versions: (Entry & { project: Project })[] }
const bytes = (text: string) => new Blob([text]).size

function validEntries(entries: Entry[]) {
  if (!Array.isArray(entries) || entries.length > maxRows)
    throw Error('Full backups support up to 500 versions. Export the current project separately.')
  const seen = new Set<string>()
  for (const entry of entries) {
    if (
      !entry ||
      !Number.isSafeInteger(entry.time) ||
      entry.time < 0 ||
      entry.time > 8640000000000000 ||
      typeof entry.label !== 'string' ||
      !entry.label.trim() ||
      entry.label.length > 80
    )
      throw Error('A version has an invalid date or name.')
    const key = entry.time + '-' + entry.label.trim()
    if (seen.has(key)) throw Error('Two versions have the same name and timestamp. No changes were made.')
    seen.add(key)
  }
}

async function checksum(data: Contents) {
  if (!crypto.subtle) throw Error('Open the studio on localhost or use the portable app to verify full backups.')
  const encoded = new TextEncoder().encode(JSON.stringify(data))
  if (encoded.length > backupLimit)
    throw Error('This full backup exceeds 128 MB. Export just the current project.')
  const hash = await crypto.subtle.digest('SHA-256', encoded)
  return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('')
}

// Pool equal long strings once, including source, sprites and audio. A frame
// contains only JSON and one-level references into a table of literal strings.
export async function archiveProject<T extends Entry>(
  project: Project,
  versions: T[],
  load: (entry: T) => Promise<Project>,
  progress?: (done: number) => void,
) {
  validEntries(versions)
  const pool: string[] = []
  const indexes = new Map<string, number>()
  let expanded = 0,
    packed = 0
  function pack(p: Project) {
    if (p.id !== project.id) throw Error('A version belongs to another project.')
    validateProject(p)
    let extra = 0
    const data = JSON.stringify(p, (_key, v) => {
      if (typeof v !== 'string' || v.length < 256) return v
      let index = indexes.get(v)
      const size = bytes(JSON.stringify(v))
      if (index === undefined) {
        index = pool.push(v) - 1
        indexes.set(v, index)
        packed += size
      }
      const ref = { $munkyText: index }
      extra += size - JSON.stringify(ref).length
      return ref
    })
    const size = bytes(data) + extra
    expanded += size
    packed += bytes(JSON.stringify(data))
    if (size > maxProject || expanded > maxExpanded || packed > backupLimit)
      throw Error('History is too large for a full backup. Export the current project separately.')
    return data
  }
  const contents: Contents = { current: pack(project), versions: [], pool }
  for (const version of versions) {
    const { time, label } = version
    contents.versions.push({ time, label, data: pack(await load(version)) })
    progress?.(contents.versions.length)
  }
  const result = JSON.stringify({ format, version: 1, sha256: await checksum(contents), contents })
  if (bytes(result) > backupLimit) throw Error('This full backup exceeds 128 MB. Export just the current project.')
  return result
}

export async function readBackup(json: string): Promise<Backup> {
  if (json.length > backupLimit || bytes(json) > backupLimit) throw Error('Choose a backup under 128 MB.')
  let input
  try {
    input = JSON.parse(json)
  } catch {
    throw Error('Choose a valid MunkyLabs JSON file.')
  }
  if (input?.format !== format) {
    if (bytes(json) > maxProject) throw Error('Choose a project under 100 MB.')
    return { project: validateProject(input), versions: [] }
  }
  if (input.version !== 1) throw Error('This backup needs a different version of MunkyLabs.')
  const contents: Contents = input.contents
  if (
    !contents ||
    !Array.isArray(contents.pool) ||
    !contents.pool.every((value) => typeof value === 'string' && value.length >= 256)
  )
    throw Error('Missing or damaged shared data.')
  validEntries(contents.versions)
  if (typeof input.sha256 !== 'string' || input.sha256 !== (await checksum(contents)))
    throw Error('Backup integrity check failed. The file may have been changed or damaged.')
  const sizes = contents.pool.map((s) => bytes(JSON.stringify(s)))
  let expanded = 0
  function unpack(data: string) {
    if (typeof data !== 'string') throw Error('Missing project version.')
    let size = bytes(data)
    // Account for expansion before passing a reference to the schema reader.
    // In particular, a small JSON file cannot expand into unbounded audio.
    const value = JSON.parse(data, (_k, v) => {
      if (!v || typeof v !== 'object' || !Object.hasOwn(v, '$munkyText')) return v
      const i = v.$munkyText
      if (!Number.isSafeInteger(i) || i < 0 || i >= sizes.length || Object.keys(v).length !== 1)
        throw Error('A version references missing backup data.')
      size += sizes[i] - JSON.stringify({ $munkyText: i }).length
      if (size > maxProject) throw Error('An expanded project exceeds 100 MB.')
      return contents.pool[i]
    })
    expanded += size
    if (size > maxProject || expanded > maxExpanded) throw Error('This backup exceeds the expanded history limit.')
    return validateProject(value)
  }
  const project = unpack(contents.current)
  const versions = contents.versions.map(({ time, label, data }) => {
    const snapshot = unpack(data)
    if (snapshot.id !== project.id) throw Error('A version belongs to another project.')
    return { time, label: label.trim(), project: snapshot }
  })
  return { project, versions }
}
