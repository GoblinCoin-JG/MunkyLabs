import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseProject } from '../src/ai/backup.ts'
import { designMarkdown } from '../src/book/model.ts'
import { playerPage } from '../src/engine/playerPage.ts'
import type { Project } from '../src/types.ts'
import type { Catalog, Workspace, WorkspaceFile, WorkspaceRequest } from '../src/workspaces/types.ts'
import { Failure } from './openai.ts'

const idPattern = /^[a-z0-9][a-z0-9-]{0,79}$/
const sampleArt = /^\/art\/(isles|glider|courier|sky)\.webp$/
const filePattern = /^(src|assets|docs|versions)\/[a-z0-9-]+-([a-f0-9]{64})\.(js|html|png|jpeg|webp|md|json)$/
const limit = 100 * 1024 * 1024
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 36) || 'build'
const conflict = () => new Failure(409, 'This workspace changed on disk. Reload it or save your edits as a copy.')
const damaged = () => new Failure(422, 'A workspace file is missing or changed. The disk copy was left intact.')
const missing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'
const prefix = 'window.MunkyGame.start('

type Snapshot = {
  data: Omit<Project, 'game'>
  entry: string
  files: WorkspaceFile[]
  bundled: Record<string, string>
}
type Manifest = {
  format: 1
  revision: string
  updated: number
  archived?: boolean
  current: Snapshot
  kind: Workspace['kind']
  versions: (Workspace['versions'][number] & { file: string })[]
}

// Refuse links and junctions below the configured root. Browser input is never a filesystem path.
async function directory(path: string, create = false) {
  if (create) await mkdir(path, { recursive: true })
  const stat = await lstat(path)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw damaged()
}

async function readRegular(path: string, max = limit) {
  const stat = await lstat(path)
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > max) throw damaged()
  return readFile(path)
}

async function readObject(folder: string, path: string) {
  const match = typeof path === 'string' && filePattern.exec(path)
  if (!match) throw damaged()
  await directory(join(folder, match[1]))
  const bytes = await readRegular(join(folder, path))
  if (hash(bytes) !== match[2]) throw damaged()
  return bytes
}

// Immutable objects allow versions to share large assets and unchanged source files.
// Publish project.json last so a failed save cannot expose a half-written project.
async function put(folder: string, group: string, name: string, ext: string, content: Buffer | string) {
  const bytes = Buffer.from(content)
  const path = group + '/' + slug(name) + '-' + hash(bytes) + '.' + ext
  const target = join(folder, path)
  try {
    await readObject(folder, path)
  } catch (error) {
    if (!missing(error)) throw error
    await publish(target, bytes)
  }
  return path
}

async function publish(target: string, data: Buffer | string) {
  const temp = join(dirname(target), '.' + randomUUID() + '.tmp')
  try {
    await writeFile(temp, data, { flag: 'wx', mode: 0o600, flush: true })
    await rename(temp, target)
  } finally {
    await unlink(temp).catch(() => {})
  }
}

// Only known media fields are references. User text, chat and JavaScript stay literal.
async function media(p: Snapshot['data'], map: (value: string, title: string) => Promise<string>) {
  if (p.cover) p.cover = await map(p.cover, 'Project cover')
  for (const item of [...p.cards, ...p.beats, ...(p.references ?? [])]) {
    if (item.image) item.image = await map(item.image, item.title || 'Reference')
  }
  for (const beat of p.beats) if (beat.raw) beat.raw = await map(beat.raw, beat.title + ' · Original')
  for (const msg of p.messages) if (msg.image) msg.image = await map(msg.image, 'Chat attachment')
}

async function pack(folder: string, p: Project, publicDir: string): Promise<Snapshot> {
  const files = new Map<string, WorkspaceFile>()
  async function add(group: string, name: string, ext: string, title: string, content: string | Buffer) {
    const path = await put(folder, group, name, ext, content)
    if (!files.has(path)) files.set(path, { path, title, size: Buffer.byteLength(content) })
    return path
  }
  const images = new Map<string, string>()
  const bundled: Record<string, string> = {}
  await media(p, async (value, title) => {
    const prior = images.get(value)
    if (prior) return prior
    const sample = sampleArt.test(value)
    const match = /^data:image\/(webp|jpeg|png);base64,/.exec(value)
    if (!sample && !match) throw new Failure(400, 'Unsupported image in project.')
    const bytes = sample
      ? await readFile(join(publicDir, value))
      : Buffer.from(value.slice(match![0].length), 'base64')
    const file = await add('assets', 'image', match?.[1] ?? 'webp', title, bytes)
    if (sample) bundled[file] = value
    images.set(value, file)
    return file
  })
  const { markdown } = await designMarkdown(p, true)
  await add('docs', 'design', 'md', 'Game design document', markdown)
  const { game, ...data } = p
  const entry = await add('src', game.kind, 'js', 'Game setup', prefix + JSON.stringify(game, null, 2) + ')\n')
  const engine = await add('src', 'engine', 'js', 'Built-in player', await readFile(join(publicDir, 'engine.js')))
  const scripts = [engine, entry].map((file) => '<script src="' + basename(file) + '"></script>').join('')
  await add('src', 'play', 'html', 'Launch prototype', playerPage(game.title, scripts))
  for (const build of data.cartridges ?? []) {
    build.code = await add('src', build.kind + '-' + build.title, 'js', build.title, build.code)
  }
  return { data, entry, files: [...files.values()], bundled }
}

async function unpack(folder: string, snapshot: Snapshot, publicDir: string) {
  const { data, entry } = structuredClone(snapshot)
  const source = (await readObject(folder, entry)).toString()
  if (!source.startsWith(prefix) || !source.endsWith(')\n')) throw damaged()
  // The generated entry point is strictly data. Never evaluate a project script on the server.
  const game = JSON.parse(source.slice(prefix.length, -2))
  let size = 0
  const images = new Map<string, string>()
  await media(data, async (file) => {
    if (!file.startsWith('assets/')) throw damaged()
    let value = images.get(file)
    if (!value) {
      const bytes = await readObject(folder, file)
      // Preserve the gallery identity of sample art when installed, but keep a complete disk copy.
      const sample = snapshot.bundled?.[file]
      const original =
        sample && sampleArt.test(sample) ? await readFile(join(publicDir, sample)).catch(() => null) : null
      value = original?.equals(bytes)
        ? sample
        : 'data:image/' + file.split('.').pop() + ';base64,' + bytes.toString('base64')
      images.set(file, value)
    }
    size += value.length
    if (size > limit) throw damaged()
    return value
  })
  for (const build of data.cartridges ?? []) {
    const bytes = await readObject(folder, build.code)
    if (bytes.length > 128000) throw damaged()
    build.code = bytes.toString()
  }
  return parseProject(JSON.stringify({ ...data, game }))
}

async function manifest(folder: string, id: string): Promise<Manifest | undefined> {
  let bytes
  try {
    bytes = await readRegular(join(folder, 'project.json'))
  } catch (error) {
    if (missing(error)) return
    throw error
  }
  const record: Manifest = JSON.parse(bytes.toString())
  if (
    record.format !== 1 ||
    record.current.data.id !== id ||
    typeof record.revision !== 'string' ||
    typeof record.current.data.name !== 'string' ||
    !Array.isArray(record.current.files) ||
    !record.current.files.every(
      (f) => filePattern.test(f.path) && typeof f.title === 'string' && Number.isSafeInteger(f.size),
    ) ||
    !Array.isArray(record.versions) ||
    !record.versions.every((v) => typeof v.label === 'string' && filePattern.test(v.file))
  )
    throw damaged()
  return record
}

async function versionAt(folder: string, record: Manifest, id: string): Promise<Snapshot> {
  const version = record.versions.find((v) => v.id === id)
  if (!version) throw new Failure(404, 'Version not found.')
  return JSON.parse((await readObject(folder, version.file)).toString())
}

async function checkpoint(
  folder: string,
  versions: Manifest['versions'],
  snapshot: Snapshot,
  label: string,
  time: number,
) {
  await directory(join(folder, 'versions'), true)
  const file = await put(folder, 'versions', 'snapshot', 'json', json(snapshot))
  if (!versions.some((v) => v.time === time && v.file === file && v.label === label))
    versions.unshift({ id: randomUUID(), time, label, file })
  versions.sort((a, b) => b.time - a.time)
}

function summary(folder: string, record: Manifest): Workspace {
  const { current, revision, updated, versions, kind, archived } = record
  return {
    id: current.data.id,
    name: current.data.name,
    kind,
    revision,
    updated,
    folder,
    archived,
    files: current.files,
    versions: versions.map(({ id, label, time }) => ({ id, label, time })),
  }
}

export class WorkspaceStore {
  readonly root: string
  constructor(root: string, publicDir: string) {
    this.root = resolve(root)
    this.publicDir = publicDir
  }
  private publicDir: string

  async list(): Promise<Catalog> {
    const result: Catalog = { projects: [], unreadable: 0 }
    let entries
    try {
      entries = await readdir(this.root, { withFileTypes: true })
    } catch (e) {
      if (missing(e)) return result
      throw e
    }
    for (const item of entries) {
      const id = item.name.slice(5)
      if (!item.name.startsWith('game-') || !idPattern.test(id) || !item.isDirectory() || item.isSymbolicLink())
        continue
      const folder = join(this.root, item.name)
      try {
        const record = await manifest(folder, id)
        if (record) result.projects.push(summary(folder, record))
      } catch {
        result.unreadable++
      }
    }
    result.projects.sort((a, b) => b.updated - a.updated)
    return result
  }

  async request(input: WorkspaceRequest) {
    if (typeof input?.id !== 'string' || !idPattern.test(input.id)) throw new Failure(400, 'Invalid project ID.')
    const folder = join(this.root, 'game-' + input.id)
    const creating = input.action === 'save' && input.revision === null
    try {
      await directory(folder, creating)
    } catch (error) {
      if (missing(error)) throw new Failure(404, 'Workspace not found.')
      throw error
    }
    if (input.action === 'load' || input.action === 'preview') {
      try {
        const record = await manifest(folder, input.id)
        if (!record) throw damaged()
        if (input.action === 'preview') {
          if (record.revision !== input.revision) throw conflict()
          if (!record.current.files.some((f) => f.path === input.file)) throw damaged()
          const bytes = await readObject(folder, input.file)
          const image = input.file.startsWith('assets/')
          return {
            text: image
              ? 'data:image/' + input.file.split('.').pop() + ';base64,' + bytes.toString('base64')
              : bytes.toString('utf8', 0, 64000),
            truncated: !image && bytes.length > 64000,
          }
        }
        const snapshot =
          input.version === undefined ? record.current : await versionAt(folder, record, input.version)
        const project = await unpack(folder, snapshot, this.publicDir)
        if (project.id !== input.id) throw damaged()
        return { project, workspace: summary(folder, record) }
      } catch (err) {
        if (err instanceof Failure) throw err
        throw damaged()
      }
    }
    const lockPath = join(folder, '.saving')
    const lock = await open(lockPath, 'wx').catch((e) => {
      if (e.code === 'EEXIST') throw new Failure(409, 'Workspace is busy. Retry when the other save finishes.')
      throw e
    })
    try {
      const old = await manifest(folder, input.id)
      if ((old?.revision ?? null) !== input.revision) throw conflict()
      const updated = Date.now()
      const revision = randomUUID()
      const versions = old?.versions ?? []
      let record: Manifest
      let restored: Project | undefined
      if (input.action === 'restore') {
        if (!old || old.archived) throw conflict()
        const current = await versionAt(folder, old, input.version)
        restored = await unpack(folder, current, this.publicDir)
        if (restored.id !== input.id) throw damaged()
        // Both the safety snapshot and the restored head become visible in a single rename.
        await checkpoint(folder, versions, old.current, 'Before restore', updated)
        record = { ...old, current, revision, updated, kind: restored.game.kind, versions }
      } else if (input.action === 'save' || input.action === 'saveVersion') {
        if (old?.archived) throw conflict()
        let project: Project
        try {
          project = parseProject(JSON.stringify(input.project))
        } catch {
          throw new Failure(400, 'The studio could not validate this project. Export a browser backup.')
        }
        if (project.id !== input.id) throw new Failure(400, 'Mismatched project ID.')
        const label = input.action === 'save' ? input.checkpoint : input.label
        if (label !== undefined && (typeof label !== 'string' || !label.trim() || label.length > 80))
          throw new Failure(400, 'Choose a shorter version name.')
        if (input.action === 'saveVersion' && (!old || !label || !Number.isSafeInteger(input.time)))
          throw conflict()
        for (const dir of ['src', 'assets', 'docs', 'versions']) await directory(join(folder, dir), true)
        const current = await pack(folder, project, this.publicDir)
        if (label)
          await checkpoint(folder, versions, current, label.trim(), input.action === 'save' ? updated : input.time)
        record =
          input.action === 'saveVersion' && old
            ? { ...old, revision, updated, versions }
            : { format: 1, current, revision, updated, kind: project.game.kind, versions }
      } else {
        if (!old) throw conflict()
        record = { ...old, revision, updated }
        if (input.action === 'archive' || input.action === 'unarchive')
          record.archived = input.action === 'archive'
        else if (input.action === 'removeVersion') record.versions = versions.filter((v) => v.id !== input.version)
        else throw new Failure(400, 'Unsupported workspace action.')
      }
      const contents = json(record)
      if (Buffer.byteLength(contents) > limit) throw new Failure(413, 'Project metadata is too large.')
      await publish(join(folder, 'project.json'), contents)
      const workspace = summary(folder, record)
      return restored ? { project: restored, workspace } : workspace
    } finally {
      await lock.close()
      await unlink(lockPath)
    }
  }
}
