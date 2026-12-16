import { createHash, randomUUID } from 'node:crypto'
import { hostname } from 'node:os'
import { lstat, mkdir, readdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const host = createHash('sha256').update(hostname().toLowerCase()).digest('hex').slice(0, 20)
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'

// A writer publishes an already populated directory. An owner marker is
// unique to that attempt, so competing recoveries can only unlink the exact
// marker they examined. rmdir never removes an occupied lock or user files.
async function clearEmpty(path: string) {
  try {
    await rmdir(path)
  } catch (error) {
    if (
      !missing(error) &&
      !['EEXIST', 'ENOTEMPTY', 'ENOTDIR', 'EPERM'].includes((error as NodeJS.ErrnoException).code || '')
    )
      throw error
  }
}
function gone(owner: string) {
  const match = /^([a-f0-9]{20})-([1-9]\d{0,9})-([a-f0-9]{32})$/.exec(owner)
  if (!match || match[1] !== host) return false
  const pid = Number(match[2])
  if (pid > 0x7fffffff || pid === process.pid) return false
  try {
    // A signal of zero only checks for a running process. Lack of permission
    // is inconclusive, so only a confirmed missing local process can be reclaimed.
    process.kill(pid, 0)
    return false
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ESRCH'
  }
}

async function recover(path: string) {
  try {
    const info = await lstat(path)
    if (!info.isDirectory() || info.isSymbolicLink()) return false
    const entries = await readdir(path, { withFileTypes: true })
    if (entries.length) {
      if (entries.length !== 1 || !entries[0].isFile() || !gone(entries[0].name)) return false
      await unlink(join(path, entries[0].name))
    }
    await clearEmpty(path)
    return true
  } catch (error) {
    if (missing(error)) return true
    throw error
  }
}

export async function trySaveLock(folder: string) {
  const nonce = randomUUID().replaceAll('-', '')
  const owner = host + '-' + process.pid + '-' + nonce
  const guard = join(folder, '.saving')
  const path = join(guard, 'writer')
  const stage = join(folder, '.saving-' + nonce)
  await mkdir(stage, { mode: 0o700 })
  let held = false
  try {
    await writeFile(join(stage, owner), '', { mode: 0o600, flag: 'wx' })
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        // mkdir never replaces a legacy writer's .saving file, including on
        // Windows where rename can replace a regular file with a directory.
        await mkdir(guard, { mode: 0o700 }).catch((e) => {
          if (e.code !== 'EEXIST') throw e
        })
        const info = await lstat(guard)
        if (!info.isDirectory() || info.isSymbolicLink()) return
        const entries = await readdir(guard)
        if (entries.some((name) => name !== 'writer')) return
        if (entries.length && !(await recover(path))) return
        await rename(stage, path)
        held = true
        return async () => {
          await unlink(join(path, owner))
          await clearEmpty(path)
          await clearEmpty(guard)
        }
      } catch (error) {
        // A just-released guard can disappear before our rename. Windows
        // also reports sharing violations during a concurrent recovery.
        if (
          !missing(error) &&
          !['ENOTEMPTY', 'EEXIST', 'EPERM', 'EACCES', 'ENOTDIR', 'EISDIR'].includes(
            (error as NodeJS.ErrnoException).code || '',
          )
        )
          throw error
        if (attempt === 3) return
      }
    }
  } finally {
    if (!held) {
      await unlink(join(stage, owner)).catch((e) => {
        if (!missing(e)) throw e
      })
      await clearEmpty(stage)
    }
  }
}
