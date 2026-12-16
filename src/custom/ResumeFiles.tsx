import type { Selection } from './staging'
import type { useStaging } from './useStaging'
import { FolderOpen } from 'lucide-react'

type Props = {
  storage: ReturnType<typeof useStaging>
  selected: boolean
  resume: (values: Selection) => void
  clear: () => void
}
export function ResumeFiles({ storage, selected, resume, clear }: Props) {
  const { state, stale, saved, discard, current } = storage
  if (!state) return null
  if (state === 'failed')
    return (
      <small role="alert">
        The browser couldn’t keep the staged files. Save them or request a preview before leaving.
      </small>
    )
  if (state === 'saving') return <small role="status">Keeping the selected files in this tab…</small>
  if (selected)
    return (
      <div className="ct-selection">
        <small role="status">Files staged in this tab</small>
        <button className="ml-link" type="button" onClick={clear}>
          Reset staged files
        </button>
      </div>
    )
  if (!saved || current) return null
  const names = [
    ...(saved.assets !== undefined && !saved.assets.length ? ['Remove artwork'] : []),
    ...(saved.media && !saved.media.models && !saved.media.sounds ? ['Remove models and sound'] : []),
    ...(saved.assets ?? []),
    ...(saved.media?.models ?? []),
    ...(saved.media?.sounds ?? []),
  ].map((a) => (typeof a === 'string' ? a : a.key + ' · ' + a.title))
  return (
    <div className="ct-resume ct-restore-files">
      <div>
        <strong>Earlier file selection</strong>
        <small>{names.join(' • ')}</small>
        <small>
          {stale
            ? 'The assigned files have changed. Return to the matching version to resume.'
            : 'Resume to use these files in your next preview. A new selection replaces this one.'}
        </small>
      </div>
      <div className="row">
        <button className="ml-btn" type="button" onClick={discard}>
          Discard selection
        </button>
        {!stale && (
          <button type="button" className="ml-btn" onClick={() => resume(saved)}>
            <FolderOpen />
            Resume files
          </button>
        )}
      </div>
    </div>
  )
}
