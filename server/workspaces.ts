import { randomUUID } from 'node:crypto'
import { lstat, mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { candidates, fingerprint as hash, installMissing, playerFiles } from './workspaceHealth.ts'
import { trySaveLock } from './saveLock.ts'
import { projectMerge } from '../src/workspaces/merge.ts'
import { parseProject } from '../src/ai/backup.ts'
import { designMarkdown, documentReadings } from '../src/book/model.ts'
import { playerLook } from '../src/engine/presentation.ts'
import { playerPage } from '../src/engine/playerPage.ts'
import { soundPrefix } from '../src/engine/cartridge/media.ts'
import { cartridgePage } from '../src/engine/cartridge/page.ts'
import { currentGame } from '../src/model.ts'
import { keepReview } from '../src/review/model.ts'
import type { Project } from '../src/types.ts'
import type {
  Catalog,
  FileReport,
  FileRequest,
  FileIssue,
  Workspace,
  WorkspaceFile,
  WorkspaceRequest,
} from '../src/workspaces/types.ts'
import { Failure } from './openai.ts'

const idPattern = /^[a-z0-9][a-z0-9-]{0,79}$/
const sampleArt = /^\/art\/(isles|glider|courier|sky)\.webp$/
const filePattern =
  /^(src|assets|docs|versions)\/[a-z0-9-]+-([a-f0-9]{64})\.(js|html|png|jpeg|webp|md|json|obj|wav)$/
const limit = 100 * 1024 * 1024
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 36) || 'build'
const conflict = () => new Failure(409, 'This workspace changed on disk. Review both versions before saving.')
const damaged = () => new Failure(422, 'A workspace file is missing or changed. The disk copy was left intact.')
const missing = (e: unknown) => (e as NodeJS.ErrnoException)?.code === 'ENOENT'
const prefix = 'window.MunkyGame.start('
const validVersionLabel = (label: unknown) => typeof label === 'string' && !!label.trim() && label.length <= 80
const validVersionTime = (time: number) => Number.isSafeInteger(time) && time >= 0 && time <= 8640000000000000

type Snapshot = {
  data: Omit<Project, 'game'>
  // Only a playable built-in game needs a template entry point. Concepts and
  // custom source keep compatibility settings as metadata, never runnable JS.
  checksFile?: string
  experimentsFile?: string
  plansFile?: string
  systemFiles?: { owner: string; key: string; file: string }[]
  entry?: string
  template?: Project['game']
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

async function readObject(folder: string, path: string, max = limit) {
  const match = typeof path === 'string' && filePattern.exec(path)
  if (!match) throw damaged()
  await directory(join(folder, match[1]))
  const bytes = await readRegular(join(folder, path), max)
  if (hash(bytes) !== match[2]) throw damaged()
  return bytes
}

// Immutable objects allow versions to share large assets and unchanged source files.
// Publish project.json last so a failed save cannot expose a half-written project.
const objectName = (group: string, name: string, ext: string, bytes: Buffer) =>
  group + '/' + slug(name) + '-' + hash(bytes) + '.' + ext
async function put(folder: string, group: string, name: string, ext: string, content: Buffer | string) {
  const bytes = Buffer.from(content)
  const path = objectName(group, name, ext, bytes)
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
async function media(
  p: Snapshot['data'],
  map: (value: string, title: string, sprite?: boolean) => Promise<string>,
) {
  for (const screen of p.players || [])
    if (screen.poster) screen.poster = await map(screen.poster, 'Title artwork', true)
  if (p.cover) p.cover = await map(p.cover, 'Project cover')
  for (const item of [...p.cards, ...p.beats, ...(p.references ?? [])]) {
    if (item.image) item.image = await map(item.image, item.title || 'Reference')
  }
  for (const beat of p.beats) if (beat.raw) beat.raw = await map(beat.raw, beat.title + ' · Original')
  for (const msg of p.messages) if (msg.image) msg.image = await map(msg.image, 'Chat attachment')
  for (const build of p.cartridges ?? []) {
    if (build.assets === undefined) continue
    if (!Array.isArray(build.assets) || build.assets.length > 8) throw damaged()
    for (const art of build.assets) {
      art.image = await map(art.image, build.title + ' · ' + art.title + ' (' + art.key + ')', true)
    }
  }
}

async function pack(folder: string, p: Project, publicDir: string, store: typeof put = put): Promise<Snapshot> {
  const files = new Map<string, WorkspaceFile>()
  const names = new Map<string, Set<string>>()
  // A single immutable file can be the cover, an art reference and a sprite,
  // or belong to two different tools. Keep other names searchable on disk.
  function alias(path: string, title: string) {
    const entry = files.get(path)
    if (!entry || entry.title === title || !path.startsWith('assets/')) return
    let extra = names.get(path)
    if (!extra) {
      extra = new Set<string>()
      names.set(path, extra)
    }
    extra.add(title)
  }
  async function add(group: string, name: string, ext: string, title: string, content: string | Buffer) {
    const path = await store(folder, group, name, ext, content)
    if (!files.has(path)) files.set(path, { path, title, size: Buffer.byteLength(content) })
    else alias(path, title)
    return path
  }
  const images = new Map<string, string>()
  const bundled: Record<string, string> = {}
  // The standalone launcher needs inline sprites. Capture it before media()
  // replaces image data with shared file references for the manifest and docs.
  const active = currentGame(p)
  const look = playerLook(p)
  const settings = look && { ...look }
  const launcher =
    active && cartridgePage(active, await readFile(join(publicDir, 'cartridge.js'), 'utf8'), settings)
  const readings = documentReadings(p)
  await media(p, async (value, title) => {
    const prior = images.get(value)
    if (prior) {
      alias(prior, title)
      return prior
    }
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
  const { markdown } = await designMarkdown(p, true, readings)
  await add('docs', 'design', 'md', 'Game design document', markdown)
  const { game, ...data } = p
  const checksFile = data.playtests?.length
    ? await add('src', 'playtests', 'json', 'Playtest checks', json(data.playtests))
    : undefined
  if (checksFile) delete data.playtests
  const plansFile = data.editorPlans?.length
    ? await add('src', 'editor-plans', 'json', 'Editor plans', json(data.editorPlans))
    : undefined
  if (plansFile) delete data.editorPlans
  const experimentsFile = data.experiments?.length
    ? await add('src', 'experiments', 'json', 'Balance experiments', json(data.experiments))
    : undefined
  if (experimentsFile) delete data.experiments
  let entry: string | undefined
  if (launcher) {
    await add('src', 'play', 'html', 'Launch current game', launcher)
  } else if (!p.concept) {
    entry = await add('src', game.kind, 'js', 'Game setup', prefix + JSON.stringify(game, null, 2) + ')\n')
    const engine = await add(
      'src',
      'engine',
      'js',
      'Built-in player',
      await readFile(join(publicDir, 'engine.js')),
    )
    const scripts = [engine, entry].map((file) => '<script src="' + basename(file) + '"></script>').join('')
    await add('src', 'play', 'html', 'Launch prototype', playerPage(game.title, scripts, settings))
  }
  const systemFiles: NonNullable<Snapshot['systemFiles']> = []
  const library = data.mediaLibrary ? [{ ...data.mediaLibrary, title: 'Project library' }] : []
  for (const build of [...(data.cartridges ?? []), ...library]) {
    for (const model of build.models || []) {
      model.geometry = await add(
        'assets',
        'model',
        'obj',
        build.title + ' · ' + model.title + ' (' + model.key + ')',
        model.geometry,
      )
    }
    for (const sound of build.sounds || []) {
      sound.audio = await add(
        'assets',
        'sound',
        'wav',
        build.title + ' · ' + sound.title + ' (' + sound.key + ')',
        Buffer.from(sound.audio.slice(soundPrefix.length), 'base64'),
      )
    }
  }
  for (const build of data.cartridges ?? []) {
    for (const system of build.systems || []) {
      const file = await add('src', 'data-' + system.key, 'json', build.title + ' · ' + system.title, json(system))
      systemFiles.push({ owner: build.id, key: system.key, file })
    }
    delete build.systems
    const title =
      build.kind === 'tool'
        ? build.title
        : (build === active ? 'Current game · ' : 'Earlier game · ') + build.title
    build.code = await add('src', build.kind + '-' + build.title, 'js', title, build.code)
    for (const module of build.modules ?? []) {
      // Names are labels, not paths. Use the same immutable object store as
      // the main file so editing one module shares the rest across versions.
      module.code = await add(
        'src',
        'module-' + module.name.slice(0, -3),
        'js',
        title + ' · ' + module.name,
        module.code,
      )
    }
  }
  return {
    data,
    ...(checksFile ? { checksFile } : {}),
    ...(plansFile ? { plansFile } : {}),
    ...(experimentsFile ? { experimentsFile } : {}),
    ...(systemFiles.length ? { systemFiles } : {}),
    ...(entry ? { entry } : { template: game }),
    files: [...files.values()].map((f) => (names.has(f.path) ? { ...f, aliases: [...names.get(f.path)!] } : f)),
    bundled,
  }
}

async function unpack(folder: string, snapshot: Snapshot, publicDir: string) {
  const { data, entry } = structuredClone(snapshot)
  let game = snapshot.template
  if (entry !== undefined) {
    // Older custom projects also stored an inactive template entry. Read it
    // strictly as data and never evaluate project scripts on the server.
    const source = (await readObject(folder, entry)).toString()
    if (!source.startsWith(prefix) || !source.endsWith(')\n')) throw damaged()
    game = JSON.parse(source.slice(prefix.length, -2))
  } else if (!data.concept && !data.activeGameId) throw damaged()
  let size = 0
  const images = new Map<string, string>()
  await media(data, async (file, _, sprite) => {
    if (!file.startsWith('assets/') || !/\.(png|jpeg|webp)$/.test(file)) throw damaged()
    // A sprite can share bytes with a gallery cover but must stay portable.
    const sample = sprite ? undefined : snapshot.bundled?.[file]
    const key = sample ? 'gallery:' + file : file
    let value = images.get(key)
    if (!value) {
      const bytes = await readObject(folder, file, sprite ? 7_500_000 : limit)
      // Preserve the gallery identity of sample art when installed, but keep a complete disk copy.
      const original =
        sample && sampleArt.test(sample) ? await readFile(join(publicDir, sample)).catch(() => null) : null
      value =
        sample && original?.equals(bytes)
          ? sample
          : 'data:image/' + file.split('.').pop() + ';base64,' + bytes.toString('base64')
      images.set(key, value)
    }
    size += value.length
    if (size > limit) throw damaged()
    return value
  })
  async function sourceFile(file: string) {
    if (!file.startsWith('src/') || !file.endsWith('.js')) throw damaged()
    const source = (await readObject(folder, file, 128000)).toString()
    size += source.length
    if (size > limit) throw damaged()
    return source
  }
  for (const build of [...(data.cartridges ?? []), ...(data.mediaLibrary ? [data.mediaLibrary] : [])]) {
    if (build.models !== undefined && (!Array.isArray(build.models) || build.models.length > 4)) throw damaged()
    if (build.sounds !== undefined && (!Array.isArray(build.sounds) || build.sounds.length > 6)) throw damaged()
    for (const model of build.models || []) {
      if (!model.geometry.startsWith('assets/model-') || !model.geometry.endsWith('.obj')) throw damaged()
      model.geometry = (await readObject(folder, model.geometry, 1600000)).toString()
      size += model.geometry.length
      if (size > limit) throw damaged()
    }
    for (const sound of build.sounds || []) {
      if (!sound.audio.startsWith('assets/sound-') || !sound.audio.endsWith('.wav')) throw damaged()
      sound.audio = soundPrefix + (await readObject(folder, sound.audio, 1440044)).toString('base64')
      size += sound.audio.length
      if (size > limit) throw damaged()
    }
  }
  for (const build of data.cartridges ?? []) {
    build.code = await sourceFile(build.code)
    for (const module of build.modules ?? []) module.code = await sourceFile(module.code)
  }
  if (snapshot.checksFile !== undefined) {
    const file = snapshot.checksFile
    if (typeof file !== 'string' || !file.startsWith('src/playtests-') || !file.endsWith('.json')) throw damaged()
    const bytes = await readObject(folder, file, 512000)
    size += bytes.length
    if (size > limit) throw damaged()
    data.playtests = JSON.parse(bytes.toString())
  }
  if (snapshot.plansFile !== undefined) {
    const file = snapshot.plansFile
    if (typeof file !== 'string' || !file.startsWith('src/editor-plans-') || !file.endsWith('.json'))
      throw damaged()
    const bytes = await readObject(folder, file, 512000)
    size += bytes.length
    if (size > limit) throw damaged()
    data.editorPlans = JSON.parse(bytes.toString())
  }
  if (snapshot.experimentsFile !== undefined) {
    const file = snapshot.experimentsFile
    if (typeof file !== 'string' || !file.startsWith('src/experiments-') || !file.endsWith('.json'))
      throw damaged()
    const bytes = await readObject(folder, file, 512000)
    size += bytes.length
    if (size > limit) throw damaged()
    data.experiments = JSON.parse(bytes.toString())
  }
  if (snapshot.systemFiles) {
    if (!Array.isArray(snapshot.systemFiles) || snapshot.systemFiles.length > 6000) throw damaged()
    const builds = new Map(data.cartridges?.map((b) => [b.id, b]))
    for (const { owner, key, file } of snapshot.systemFiles) {
      const build = builds.get(owner)
      if (!build || build.kind !== 'game' || !file.startsWith('src/data-') || !file.endsWith('.json'))
        throw damaged()
      const bytes = await readObject(folder, file, 256000)
      size += bytes.length
      if (size > limit) throw damaged()
      const system = JSON.parse(bytes.toString())
      if (system?.key !== key) throw damaged()
      ;(build.systems ??= []).push(system)
    }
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
      (f) =>
        filePattern.test(f.path) &&
        typeof f.title === 'string' &&
        Number.isSafeInteger(f.size) &&
        (f.aliases === undefined ||
          (Array.isArray(f.aliases) && f.aliases.every((a: unknown) => typeof a === 'string'))),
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
    concept: current.data.concept,
    custom: !!current.data.activeGameId,
    style: {
      accent: current.data.accent,
      board: current.data.board,
      backdrop: current.data.backdrop,
      theme: current.data.theme,
      coverFocus: current.data.coverFocus,
    },
    kind,
    revision,
    updated,
    folder,
    archived,
    files: current.files,
    versions: versions.map(({ id, label, time }) => ({ id, label, time })),
  }
}

// Check only the current manifest. Historical objects may be shared with it,
// but the repair contract never rewrites a manifest or a checkpoint.
async function checkFiles(
  folder: string,
  record: Manifest,
  publicDir: string,
  input: FileRequest,
): Promise<FileReport> {
  const { current, revision } = record
  if (revision !== input.revision) throw conflict()
  const issues: FileIssue[] = []
  let player: Buffer | undefined
  for (const { path, title } of current.files) {
    const match = filePattern.exec(path)
    if (!match || match[1] === 'versions') throw damaged()
    try {
      await directory(join(folder, match[1]))
      const data = await readRegular(join(folder, path))
      if (hash(data) !== match[2]) issues.push({ path, title, problem: 'changed' })
      else if (path.startsWith('src/play-') && path.endsWith('.html')) player = data
    } catch (e) {
      issues.push({ path, title, problem: missing(e) ? 'missing' : 'unreadable' })
    }
  }
  const found = candidates(issues.filter((f) => f.problem === 'missing'))
  if (player && found.needed() && current.data.activeGameId) {
    try {
      playerFiles(player, current.data.activeGameId, (b) => found.offer('Saved player', b))
    } catch {
      /* Older players may not contain recoverable data. */
    }
  }
  const disk = await unpack(folder, current, publicDir).catch(() => undefined)
  const checkProject = async (project: Project, via: NonNullable<FileIssue['match']>) => {
    if (!found.needed()) return
    try {
      // Run the same serializers with a read-only sink. Regenerating an
      // exported player in a newer build might not reproduce its exact bytes.
      await pack(folder, project, publicDir, async (_, group, name, ext, content) => {
        const bytes = Buffer.from(content)
        found.offer(via, bytes)
        return objectName(group, name, ext, bytes)
      })
    } catch {
      /* Only exact matches already found remain available. */
    }
  }
  if (disk?.id === input.id) await checkProject(disk, 'Project files')
  if (input.source && found.needed()) {
    let p: Project
    try {
      p = parseProject(JSON.stringify(input.source))
    } catch {
      throw new Failure(400, 'Choose a valid studio project or backup.')
    }
    if (p.id !== input.id) throw new Failure(400, 'Choose a backup of this same project.')
    await checkProject(p, input.backup ? 'Backup' : 'Open project')
  }
  if (input.action === 'checkFiles')
    return { revision, issues, readable: disk?.id === input.id, checked: current.files.length, repaired: 0 }
  const paths = input.paths
  if (
    !Array.isArray(paths) ||
    !paths.length ||
    new Set(paths).size !== paths.length ||
    paths.some((p) => !found.bytes.has(p))
  )
    throw new Failure(409, 'The file list changed. Check the project files again.')
  for (const path of paths) {
    const match = filePattern.exec(path)!
    const bytes = found.bytes.get(path)!
    if (match[2] !== hash(bytes)) throw damaged()
    await directory(join(folder, match[1]), true)
    try {
      await installMissing(join(folder, path), bytes)
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST')
        throw new Failure(409, 'A file was restored elsewhere. Check the project files again.')
      throw new Failure(
        500,
        'Could not restore a missing file. Check folder permissions and free space, then check files again.',
      )
    }
  }
  const checked = await checkFiles(folder, record, publicDir, { ...input, action: 'checkFiles' })
  return { ...checked, repaired: paths.length }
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
    if ('previous' in input && input.previous !== undefined) {
      if (
        input.action !== 'save' ||
        !input.revision ||
        input.checkpoint !== undefined ||
        !input.previous ||
        !validVersionLabel(input.previous.label) ||
        !validVersionTime(input.previous.time)
      )
        throw new Failure(400, 'Choose a valid checkpoint for an existing workspace.')
    }
    const folder = join(this.root, 'game-' + input.id)
    const creating = input.action === 'save' && input.revision === null
    try {
      await directory(folder, creating)
    } catch (error) {
      if (missing(error)) throw new Failure(404, 'Workspace not found.')
      throw error
    }
    if (input.action === 'checkFiles') {
      const record = await manifest(folder, input.id)
      if (!record) throw damaged()
      return checkFiles(folder, record, this.publicDir, input)
    }
    if (input.action === 'load' || input.action === 'preview') {
      try {
        const record = await manifest(folder, input.id)
        if (!record) throw damaged()
        if (input.action === 'preview') {
          if (record.revision !== input.revision) throw conflict()
          if (!record.current.files.some((f) => f.path === input.file)) throw damaged()
          const bytes = await readObject(folder, input.file)
          const image = /\.(png|jpeg|webp)$/.test(input.file)
          if (input.file.endsWith('.wav'))
            return { text: soundPrefix + bytes.toString('base64'), truncated: false }
          // Full normalized OBJ geometry is needed for the rotatable preview.
          // Game data files can contain multibyte labels and pretty printing.
          const end = input.file.endsWith('.obj') ? 1_600_000 : input.file.endsWith('.json') ? 512_000 : 64000
          return {
            text: image
              ? 'data:image/' + input.file.split('.').pop() + ';base64,' + bytes.toString('base64')
              : bytes.toString('utf8', 0, end),
            truncated: !image && bytes.length > end,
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
    const release = await trySaveLock(folder)
    if (!release) throw new Failure(409, 'Workspace is busy. Retry when the other save finishes.')
    try {
      const old = await manifest(folder, input.id)
      if ((old?.revision ?? null) !== input.revision) throw conflict()
      if (input.action === 'repairFiles') {
        if (!old || old.archived) throw conflict()
        return await checkFiles(folder, old, this.publicDir, input)
      }
      const updated = Date.now()
      const revision = randomUUID()
      const versions = old?.versions ?? []
      let record: Manifest
      let restored: Project | undefined
      if (input.action === 'combine') {
        if (!old || old.archived) throw conflict()
        const disk = await unpack(folder, old.current, this.publicDir)
        let local: Project
        try {
          local = parseProject(JSON.stringify(input.project))
          if (local.id !== input.id || disk.id !== input.id) throw Error()
          restored = projectMerge(local, disk).assemble(input.choices, updated, input.separate)
        } catch {
          throw new Failure(
            400,
            'These changes do not make a valid project. Review both versions and any connected items.',
          )
        }
        // Stage both recoverable branches and the combined head behind one
        // revision check. Only the final manifest rename publishes any of them.
        const branch = await pack(folder, local, this.publicDir)
        // pack rewrites inline media, code and editor data as file paths. Keep
        // the live project returned to this tab ready to play and edit.
        const current = await pack(folder, structuredClone(restored), this.publicDir)
        await checkpoint(folder, versions, old.current, 'On disk before combining', updated)
        await checkpoint(folder, versions, branch, 'This tab before combining', updated)
        record = { ...old, revision, updated, versions, current, kind: restored.game.kind }
      } else if (input.action === 'restore') {
        if (!old || old.archived) throw conflict()
        const version = await versionAt(folder, old, input.version)
        const current = { ...version, data: keepReview(version.data, old.current.data) }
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
        if (label !== undefined && !validVersionLabel(label))
          throw new Failure(400, 'Choose a shorter version name.')
        if (input.action === 'saveVersion' && (!old || !label || !validVersionTime(input.time))) throw conflict()
        for (const dir of ['src', 'assets', 'docs', 'versions']) await directory(join(folder, dir), true)
        const current = await pack(folder, project, this.publicDir)
        if (input.action === 'save' && input.previous) {
          if (!old) throw conflict()
          // The checked revision pins the exact outgoing snapshot. Its history
          // entry and the new head become visible together at publish below.
          await checkpoint(folder, versions, old.current, input.previous.label.trim(), input.previous.time)
        }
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
      await release()
    }
  }
}
