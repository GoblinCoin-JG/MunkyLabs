import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The entry page alone cannot tell us whether a split editor, stylesheet
// or font survived a partial build. Check local bytes before starting.
export function completeBuild(folder) {
  try {
    const index = JSON.parse(readFileSync(join(folder, 'studio-build.json'), 'utf8'))
    if (
      index.format !== 1 ||
      !Array.isArray(index.files) ||
      !index.files.some((item) => item.file === 'index.html') ||
      !index.files.some((item) => item.file.endsWith('.js'))
    )
      return false
    return index.files.every(({ file, hash }) => {
      if (
        typeof file !== 'string' ||
        (file !== 'index.html' && !/^assets\/[\w.-]+\.(?:js|css|woff2?)$/.test(file))
      )
        return false
      const bytes = readFileSync(join(folder, file))
      return !!bytes.length && createHash('sha256').update(bytes).digest('hex') === hash
    })
  } catch {
    return false
  }
}
