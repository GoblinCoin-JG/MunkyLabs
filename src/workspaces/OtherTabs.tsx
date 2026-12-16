import { useState, useEffect } from 'react'
import { Download, History, RefreshCw } from 'lucide-react'
import { otherEdits, readEdit, type PendingEdit } from './browserEdits'
import { download } from '../model'

type Props = {
  id: string
  keep?: (entry: PendingEdit) => Promise<void>
}
export function BrowserEdits({ id, keep }: Props) {
  const [list, show] = useState<PendingEdit[]>([])
  const [busy, setBusy] = useState('')
  const [error, warn] = useState('')
  const [request, refresh] = useState(0)
  useEffect(() => {
    let live = true
    otherEdits(id).then(
      (entries) => {
        if (live) show(entries)
      },
      () => {
        if (live) warn('Unable to check for unsaved edits in this browser.')
      },
    )
    return () => {
      live = false
    }
  }, [id, request])
  async function transfer(item: PendingEdit, history: boolean) {
    if (busy) return
    warn('')
    try {
      if (history && keep) {
        setBusy('Saving and checking the recovered version…')
        await keep(item)
      } else {
        setBusy('Preparing a backup…')
        const { project, versions } = await readEdit(item)
        if (versions.length) {
          const { archiveProject } = await import('./archive')
          const data = await archiveProject(project, versions, async (v) => v.project)
          download(data, project.name + ' · Recovered.munky.history.json')
        } else download(JSON.stringify(project), project.name + ' · Recovered.munky.json')
      }
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  if (!list.length && !error) return null
  return (
    <section className="wf-pending">
      <div>
        <b>Unsaved edits from other tabs</b>
        <button
          className="ml-link"
          disabled={!!busy}
          onClick={() => {
            warn('')
            refresh((n) => n + 1)
          }}
        >
          <RefreshCw size={14} /> Refresh list
        </button>
      </div>
      {list.length > 0 && (
        <p>
          If the original tab is still open, combine edits there. Otherwise, keep its work in Project history or
          download a backup. Your current game stays in place.
        </p>
      )}
      {list.map((item) => (
        <article key={item.key}>
          <b>{item.name}</b>
          <small>
            {item.reason} · {new Date(item.time).toLocaleString()}
            {item.count ? ' · ' + item.count + ' pending ' + (item.count === 1 ? 'version' : 'versions') : ''}
          </small>
          <div>
            <button className="ml-btn" disabled={!!busy} onClick={() => transfer(item, false)}>
              <Download /> Download edits
            </button>
            {keep && (
              <button className="ml-btn" disabled={!!busy} onClick={() => transfer(item, true)}>
                <History /> Keep in history
              </button>
            )}
          </div>
        </article>
      ))}
      {busy && <p role="status">{busy}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  )
}
