import { createHash, randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { copyFile, link, unlink, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { readCartridge } from '../src/ai/cartridge.ts'
import { soundPrefix } from '../src/engine/cartridge/media.ts'
import type { FileIssue } from '../src/workspaces/types.ts'

export function fingerprint(bytes: Buffer) {
  return createHash('sha256').update(bytes).digest('hex')
}

// This is a parser for the literal value emitted by cartridgePage. Never
// evaluate a launcher, its worker or a program found in a project folder.
export function playerFiles(html: Buffer, id: string, offer: (bytes: Buffer) => void) {
  const marker = '<script>MunkyCartridge.start('
  const end = ')</script></html>'
  const text = html.toString('utf8').trimEnd()
  const at = text.lastIndexOf(marker)
  if (at < 0 || !text.endsWith(end)) return
  let raw: unknown
  try {
    raw = JSON.parse(text.slice(at + marker.length, -end.length))
  } catch {
    return
  }
  const game = readCartridge(raw)
  if (!game || game.id !== id) return
  offer(Buffer.from(game.code))
  for (const m of game.modules || []) offer(Buffer.from(m.code))
  for (const system of game.systems || []) offer(Buffer.from(JSON.stringify(system, null, 2) + '\n'))
  for (const model of game.models || []) offer(Buffer.from(model.geometry))
  for (const sound of game.sounds || []) offer(Buffer.from(sound.audio.slice(soundPrefix.length), 'base64'))
  for (const art of game.assets || []) offer(Buffer.from(art.image.slice(art.image.indexOf(',') + 1), 'base64'))
}

type Source = NonNullable<FileIssue['match']>
export function candidates(missing: FileIssue[]) {
  const byHash = new Map<string, FileIssue[]>()
  for (const f of missing) {
    const id = /-([a-f0-9]{64})\./.exec(f.path)?.[1]
    if (id) byHash.set(id, [...(byHash.get(id) || []), f])
  }
  const bytes = new Map<string, Buffer>()
  function offer(source: Source, content: Buffer) {
    if (!byHash.size) return
    const id = fingerprint(content)
    const matches = byHash.get(id)
    if (!matches) return
    for (const item of matches) {
      item.match = source
      bytes.set(item.path, content)
    }
    byHash.delete(id)
  }
  return { offer, bytes, needed: () => byHash.size > 0 }
}

// Publish complete bytes only if the target still does not exist. A file
// someone put back while the review was open always wins.
export async function installMissing(target: string, bytes: Buffer) {
  const temp = join(dirname(target), '.' + randomUUID() + '.tmp')
  await writeFile(temp, bytes, { flag: 'wx', mode: 0o600, flush: true })
  try {
    try {
      await link(temp, target)
    } catch (error) {
      // Some local file systems and app sandboxes disallow hard links.
      // Retain create-only semantics even there. The next scan verifies bytes.
      if (
        !['EPERM', 'EACCES', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV', 'UNKNOWN'].includes(
          (error as NodeJS.ErrnoException).code || '',
        )
      )
        throw error
      await copyFile(temp, target, constants.COPYFILE_EXCL)
    }
  } finally {
    await unlink(temp).catch(() => {})
  }
}
