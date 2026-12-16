import { preview } from 'vite'
const entry = process.argv[2]
if (entry && !['studio', 'custom'].includes(entry)) throw Error('Use studio or custom.')
// When invoked directly, use a disposable local preview unless the caller
// supplied a studio URL. Both suites mock model replies and the workspace API.
process.env.MUNKYLABS_AI = 'local'
process.env.MUNKYLABS_WORKSPACES = 'off'
const server = process.env.STUDIO_URL
  ? null
  : await preview({ preview: { port: 0, host: '127.0.0.1', open: false } })
if (server) process.env.STUDIO_URL = server.resolvedUrls.local[0]
try {
  if (entry !== 'custom') await import('./studio.mjs')
  if (entry !== 'studio') await import('../src/custom/smoke.mjs')
} finally {
  await server?.close()
}
