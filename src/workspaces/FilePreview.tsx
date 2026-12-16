import { useMemo } from 'react'
import { ArrowUpRight, Download } from 'lucide-react'
import { currentGame, download } from '../model'
import { ModelPreview, SoundPreview } from '../custom/MediaPreview'
import { systemSummary, readSystems } from '../engine/cartridge/systems'
import { stable } from './recovery'
import type { WorkspaceFile } from './types'
import type { PanelProps } from '../types'
import '../custom/media.css'

function gameData(source: string) {
  try {
    return readSystems([JSON.parse(source)])?.[0]
  } catch {
    return
  }
}

export default function FilePreview({
  project,
  navigate,
  file,
  text,
  truncated,
}: Pick<PanelProps, 'project' | 'navigate'> & {
  file: WorkspaceFile
  text: string
  truncated: boolean
}) {
  const ext = file.path.split('.').pop()
  const game = currentGame(project)
  const builds = [...(project.cartridges ?? []), project.mediaLibrary ?? {}]
  const model = ext === 'obj' && builds.flatMap((c) => c.models || []).find((model) => model.geometry === text)
  const sound = ext === 'wav' && builds.flatMap((c) => c.sounds || []).find((sound) => sound.audio === text)
  const data = useMemo(
    () => (ext === 'json' && !truncated && file.path.startsWith('src/data-') ? gameData(text) : undefined),
    [file, text, truncated, ext],
  )
  const editor = data && game?.systems?.find((s) => s.key === data.key && stable(s) === stable(data))
  const check =
    file.path.startsWith('src/playtests-') && game && project.playtests?.find((c) => c.gameId === game.id)
  const image = ext === 'webp' || ext === 'png' || ext === 'jpeg'
  const asset = file.path.startsWith('assets/')
  function getAsset() {
    const name =
      (model ? model.title : sound ? sound.title : file.title).replace(/[^\p{L}\p{N}. _-]+/gu, '-').slice(0, 96) +
      '.' +
      ext
    if (ext === 'obj') download(text, name, 'text/plain')
    else if (image || ext === 'wav') {
      const link = document.createElement('a')
      link.download = name
      link.href = text
      link.click()
    }
  }
  return (
    <>
      {data && (
        <div className="wf-live">
          <div>
            <strong>{data.title}</strong>
            <small>{systemSummary(data)}</small>
          </div>
          {editor && (
            <button className="ml-btn" onClick={() => navigate('tools', 'system/' + editor.key)}>
              Open editor
              <ArrowUpRight />
            </button>
          )}
        </div>
      )}
      {check && (
        <button className="ml-btn" onClick={() => navigate('play', undefined, check.id)}>
          Open playtest checks
          <ArrowUpRight />
        </button>
      )}
      {ext === 'md' && (
        <button className="ml-btn" onClick={() => navigate('doc')}>
          Open design doc
          <ArrowUpRight />
        </button>
      )}
      {ext === 'html' && !project.concept && (
        <button className="ml-btn" onClick={() => navigate('play')}>
          Open current game
          <ArrowUpRight />
        </button>
      )}
      {model ? (
        <>
          <ModelPreview item={model} />
          <details>
            <summary>View geometry</summary>
            <pre>
              {text.slice(0, 64000)}
              {text.length > 64000 && '\n… Download the model for all triangles.'}
            </pre>
          </details>
        </>
      ) : sound ? (
        <SoundPreview item={sound} />
      ) : ext === 'wav' ? (
        <audio controls preload="metadata" src={text} aria-label={file.title} />
      ) : image ? (
        <img alt={file.title} src={text} />
      ) : (
        <pre>
          {text}
          {truncated && '\n… Open the file in your workspace for the rest.'}
        </pre>
      )}
      {asset && !truncated && (
        <button className="ml-btn" onClick={getAsset}>
          <Download />
          Download {ext?.toUpperCase()}
        </button>
      )}
    </>
  )
}
