// Bundle the playable studio into one portable browser file, without an API server.
import { build } from 'esbuild'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
const files = {}
for (const name of ['isles', 'courier', 'glider', 'sky']) {
  const path = '/art/' + name + '.webp'
  files[path] = 'data:image/webp;base64,' + (await readFile('public' + path)).toString('base64')
}
files['/munky.svg'] = 'data:image/svg+xml;base64,' + (await readFile('public/munky.svg')).toString('base64')
const players = await Promise.all(
  ['engine', 'cartridge'].map(async (name) => {
    const path = '/' + name + '.js'
    return (
      'MUNKY_BUNDLE["' +
      path +
      '"]=URL.createObjectURL(new Blob([' +
      JSON.stringify(await readFile('public' + path, 'utf8')) +
      '],{type:"application/javascript"}));'
    )
  }),
)
const result = await build({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  format: 'iife',
  write: false,
  outdir: 'offline',
  minify: true,
  target: 'es2022',
  jsx: 'automatic',
  loader: { '.woff2': 'dataurl' },
  legalComments: 'inline',
  define: { MUNKY_PORTABLE: 'true', 'process.env.NODE_ENV': '"production"' },
})
const get = (suffix) => result.outputFiles.find((f) => f.path.endsWith(suffix)).text
const data = 'const MUNKY_BUNDLE=' + JSON.stringify(files) + ';' + players.join('\n') + '\n' + get('.js')
const source = (await readFile('index.html', 'utf8'))
  .replace('/munky.svg', files['/munky.svg'])
  .replace('</head>', () => '<style>' + get('.css') + '</style></head>')
  .replace(
    '<script type="module" src="/src/main.tsx"></script>',
    () => '<script>' + data.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
await mkdir('offline', { recursive: true })
await writeFile('offline/MunkyLabs.html', source)
console.log('Built offline/MunkyLabs.html')
