import { completeBuild } from '../scripts/buildFiles.mjs'
import { cp, mkdtemp, readFile, rm, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import assert from 'node:assert/strict'
import { once } from 'node:events'
const sandbox = await mkdtemp(join(tmpdir(), 'ml-build-check-'))
try {
  await cp('dist', sandbox, { recursive: true })
  assert.equal(completeBuild(sandbox), true)
  const { files } = JSON.parse(await readFile(join(sandbox, 'studio-build.json'), 'utf8'))
  const art = files.find((f) => f.file.startsWith('assets/Art-') && f.file.endsWith('.js'))
  assert.ok(art, 'index must include the on-demand art editor')
  const path = join(sandbox, art.file)
  const bytes = await readFile(path)
  bytes[1] ^= 1
  await writeFile(path, bytes)
  assert.equal(completeBuild(sandbox), false)
  await unlink(path)
  assert.equal(completeBuild(sandbox), false)
  console.log('The launcher detects a missing lazy editor and a change of one byte in a private build copy.')
} finally {
  await rm(sandbox, { recursive: true, force: true, maxRetries: 3 })
}
const probe = createServer()
probe.listen(0, '127.0.0.1')
await once(probe, 'listening')
const port = probe.address().port
await new Promise((resolve) => probe.close(resolve))
const child = spawn(process.execPath, ['scripts/studio.mjs', '--no-open', '--port', port], {
  stdio: ['ignore', 'pipe', 'pipe'],
  windowsHide: true,
  env: { ...process.env, MUNKYLABS_WORKSPACES: 'off' },
})
let output = ''
const close = once(child, 'close')
let timeout
try {
  await new Promise((resolve, reject) => {
    timeout = setTimeout(() => reject(Error('Failed to start launcher within two minutes')), 120000)
    child.on('close', () => reject(Error('Launcher did not start')))
    child.stderr.on('data', (data) => {
      output += data
    })
    child.stdout.on('data', (data) => {
      output += data
      if (output.includes('MunkyLabs is running at ')) resolve()
    })
  })
  const r = await fetch('http://127.0.0.1:' + port + '/')
  assert.ok(r.ok)
  assert.match(await r.text(), /MunkyLabs/)
  console.log(
    output
      .split('\n')
      .filter((x) => x.includes('Building locally') || x.includes('MunkyLabs is running'))
      .join('\n'),
  )
  console.log('Served studio HTML with the project library disabled.')
} catch (e) {
  console.error(output.slice(-900))
  throw e
} finally {
  clearTimeout(timeout)
  if (child.exitCode === null) child.kill()
  await close
}
