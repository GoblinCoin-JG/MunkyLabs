// Start a compiled, single-user studio on the same origin as dev:codex.
// Keep all setup checks independent of Vite so a fresh checkout gets useful help.
import { completeBuild } from './buildFiles.mjs'
import { execSync } from 'node:child_process'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const usage = 'npm run studio -- [--no-open] [--port 3000] [--check]'

function options(args) {
  let open = true,
    check = false,
    port = 3000
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--no-open') open = false
    else if (arg === '--check') check = true
    else if (arg === '--port' || arg.startsWith('--port=')) {
      const value = arg === '--port' ? args[++i] : arg.slice(7)
      if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535)
        throw Error('Choose a port between 1 and 65535. ' + usage)
      port = Number(value)
    } else throw Error('Unknown option. Use ' + usage)
  }
  return { open, check, port }
}

function checkPackages() {
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
  const packages = { ...lock[''].dependencies, ...lock[''].devDependencies }
  for (const name of Object.keys(packages)) {
    if (name === 'playwright-core' || name === 'prettier') continue
    const folder = 'node_modules/' + name
    let installed
    try {
      installed = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')).version
    } catch {
      /* Missing or incomplete local installation. */
    }
    if (!installed || installed !== lock[folder]?.version)
      throw Error(
        'Setup is needed for ' +
          name +
          '. Open a terminal in ' +
          root +
          '\nRun npm ci once, then start MunkyLabs again. No packages were installed automatically.',
      )
  }
}

function needsBuild() {
  const stat = (path) => statSync(path, { throwIfNoEntry: false })
  const index = stat('dist/index.html')
  if (!index?.size) return 'The studio has not been built yet.'
  if (!completeBuild('dist')) return 'The studio build is incomplete or changed.'
  for (const file of ['index.html', 'package.json', 'package-lock.json', 'vite.config.ts', 'tsconfig.json']) {
    if (statSync(file).mtimeMs > index.mtimeMs) return 'The studio configuration changed.'
  }
  for (const file of readdirSync('src', { recursive: true })) {
    if (file.endsWith('.test.ts') || file.endsWith('smoke.mjs')) continue
    if (statSync(join('src', file)).mtimeMs > index.mtimeMs) return 'The studio source changed.'
  }
  for (const name of ['engine.js', 'cartridge.js']) {
    if (!stat(join('public', name))?.size) return 'A game player is missing.'
  }
  for (const file of readdirSync('public', { recursive: true })) {
    const source = statSync(join('public', file))
    if (source.isDirectory()) continue
    const built = stat(join('dist', file))
    if (
      source.size !== built?.size ||
      source.mtimeMs > index.mtimeMs ||
      !readFileSync(join('public', file)).equals(readFileSync(join('dist', file)))
    )
      return 'Game players or artwork changed.'
  }
}

// Browsers may choose either localhost address. Refuse a conflicting server on
// either one before rebuilding, then let Vite enforce the final bind atomically.
function checkPort(host, port) {
  return new Promise((resolve, reject) => {
    const probe = createServer()
    probe.once('error', (error) => {
      if (host === '::1' && ['EAFNOSUPPORT', 'EADDRNOTAVAIL'].includes(error.code)) resolve()
      else reject(error)
    })
    probe.listen({ host, port, exclusive: true }, () => probe.close(resolve))
  })
}

async function main() {
  const [major, minor] = process.versions.node.split('.').map(Number)
  if (major < 22 || (major === 22 && minor < 18))
    throw Error(
      'Node.js ' + process.versions.node + ' is too old. Install Node.js 22.18 or newer, then reopen the studio.',
    )
  const { check, open, port } = options(process.argv.slice(2))
  process.chdir(root)
  checkPackages()
  const stale = needsBuild()
  if (check) {
    if (stale) throw Error(stale + ' Start MunkyLabs to build it locally.')
    console.log('MunkyLabs is ready. Local dependencies and the studio build are up to date.')
    return
  }

  // Use the familiar hostname in the browser while binding only a literal
  // loopback address. The browser profile is indexed by origin.
  const url = 'http://localhost:' + port + '/'
  try {
    await checkPort('127.0.0.1', port)
    await checkPort('::1', port)
    if (stale) {
      console.log(stale + ' Building locally. Please keep this window open.')
      try {
        execSync('npm run build', {
          stdio: 'inherit',
          env: { ...process.env, npm_config_offline: 'true', npm_config_update_notifier: 'false' },
        })
      } catch {
        throw Error('The build failed. Check the message above, then run npm run build in ' + root)
      }
    }
    const { preview } = await import('vite')
    // The studio plugin forces the ChatGPT provider for codex mode. If the CLI
    // is signed out the app offers local tools, never an API billing fallback.
    await preview({
      root,
      mode: 'codex',
      clearScreen: false,
      preview: { host: '127.0.0.1', strictPort: true, port, open: open ? url : false },
    })
    console.log('\nMunkyLabs is running at ' + url)
    console.log('Keep this window open. Press Ctrl+C to stop the studio.')
    console.log('Using your Codex login. Local tools remain available when signed out.')
  } catch (error) {
    if (error.code === 'EADDRINUSE' || /port .*already in use/i.test(error.message))
      throw Error(
        'Port ' +
          port +
          ' is already in use. If MunkyLabs is running, open ' +
          url +
          '\nOtherwise, close the app using that port or choose another port with --port. A different port has separate browser storage.',
      )
    throw error
  }
}

main().catch((error) => {
  console.error('\nMunkyLabs could not start.\n' + error.message)
  process.exitCode = 1
})
