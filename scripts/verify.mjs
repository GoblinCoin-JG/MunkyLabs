// Offline release checks. Individual browser suites own their disposable
// workspaces. The launcher test only fetches the app HTML on a free port.
import { spawnSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { browserPath } from './browser.mjs'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const env = {
  ...process.env,
  CHROMIUM_PATH: browserPath,
  MUNKYLABS_AI: 'local',
  MUNKYLABS_WORKSPACES: 'off',
  npm_config_offline: 'true',
  OPENAI_API_KEY: '',
  CODEX_API_KEY: '',
}
delete env.STUDIO_URL
const start = Date.now()
const failed = []
let count = 0
function run(title, args, required = false, extra = {}) {
  const then = Date.now()
  console.log('\n[verify] ' + title)
  const result = spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: { ...env, ...extra },
    windowsHide: true,
  })
  count++
  if (result.error) console.error(result.error)
  if (result.status !== 0) {
    if (required) throw Error(title + ' failed. Stopped before running tests on an incomplete build.')
    failed.push(title)
  } else console.log('[pass] ' + title + ' (' + ((Date.now() - then) / 1000).toFixed(1) + 's)')
}
const typed = ['--experimental-strip-types']
run('Built-in player', ['src/engine/bundle.mjs'], true)
run('Custom player', ['src/engine/cartridge/bundle.mjs'], true)
run('TypeScript', ['node_modules/typescript/bin/tsc', '--noEmit'], true)
run('Studio build', ['node_modules/vite/bin/vite.js', 'build'], true)
run('Portable build', ['scripts/offline.mjs'], true)
run('Dependencies and build freshness', ['scripts/studio.mjs', '--check'], true)
run('Desktop launcher', ['tests/launcher.mjs'])
run('Unit and service tests', [
  ...typed,
  '--test',
  ...readdirSync('server')
    .filter((f) => f.endsWith('.test.ts'))
    .map((f) => 'server/' + f),
  'src/workshop/tools.test.ts',
])
for (const folder of ['engine', 'engine/cartridge', 'director'])
  run('Runtime · ' + folder, [...typed, 'src/' + folder + '/smoke.mjs'])
run('Runtime · 3D director', [...typed, 'src/director/smoke.mjs'], false, { TEST_KIND: 'flight3d' })
const scripts = JSON.parse(readFileSync('package.json', 'utf8')).scripts
for (const [script, command] of Object.entries(scripts)) {
  if (!script.startsWith('test:') || script === 'test:runtime') continue
  if (!/^node (?:--experimental-strip-types )?tests\/[\w-]+\.mjs(?: (?:studio|custom))?$/.test(command))
    throw Error('Register a local test entry point for ' + script)
  run(script, command.split(' ').slice(1))
}
console.log(
  '\n' +
    (count - failed.length) +
    '/' +
    count +
    ' verification steps passed in ' +
    Math.round((Date.now() - start) / 1000) +
    's.',
)
if (failed.length) {
  console.error('Failed steps · ' + failed.join(', '))
  process.exitCode = 1
}
