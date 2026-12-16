import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { studioAI } from './server'
// Include lazy imports as well as the entry points. No absolute paths or
// server environment values need to be stored in this public index.
const studioFiles: Plugin = {
  name: 'studio-file-index',
  apply: 'build',
  enforce: 'post',
  async writeBundle(options, bundle) {
    const dir = options.dir
    if (!dir) return
    const files = await Promise.all(
      Object.keys(bundle)
        .sort()
        .map(async (file) => ({
          file,
          hash: createHash('sha256')
            .update(await readFile(join(dir, file)))
            .digest('hex'),
        })),
    )
    await writeFile(join(dir, 'studio-build.json'), JSON.stringify({ format: 1, files }) + '\n')
  },
}
export default defineConfig({ plugins: [react(), studioAI(), studioFiles], build: { chunkSizeWarningLimit: 750 } })
