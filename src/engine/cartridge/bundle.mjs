import { build } from 'esbuild'
import { readFile } from 'node:fs/promises'
const notices = await Promise.all(
  ['quickjs-emscripten', '@jitl/quickjs-singlefile-cjs-release-sync'].map((name) =>
    readFile('node_modules/' + name + '/LICENSE', 'utf8'),
  ),
)
await build({
  entryPoints: ['src/engine/cartridge/standalone.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'MunkyCartridge',
  minify: true,
  target: 'es2022',
  platform: 'browser',
  external: ['fs', 'path', 'node:fs', 'node:path', 'crypto'],
  outfile: 'public/cartridge.js',
  legalComments: 'inline',
  banner: { js: '/*!\n' + notices.join('\n') + '\n*/' },
})
