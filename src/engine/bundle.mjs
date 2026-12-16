import { build } from 'esbuild'
await build({
  entryPoints: ['src/engine/standalone.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'MunkyGame',
  minify: true,
  target: 'es2022',
  outfile: 'public/engine.js',
  legalComments: 'inline',
})
