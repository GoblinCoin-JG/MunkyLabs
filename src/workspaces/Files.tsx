import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Clipboard, Code2, FileText, FolderOpen, History, Image, RefreshCw } from 'lucide-react'
import type { Workspace, WorkspaceFile } from './types'
import { previewFile } from './storage'
import { Modal } from '../ui'
import './files.css'

const groups = [
  ['src', 'Source', Code2],
  ['assets', 'Assets', Image],
  ['docs', 'Documentation', FileText],
] as const

function size(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return Math.ceil(bytes / 1024) + ' KB'
  return (bytes / 1048576).toFixed(1) + ' MB'
}

type Props = {
  workspace?: Workspace
  disk: boolean
  status: string
  error: string
  warning: string
  close: () => void
  history: () => void
  retry: () => void
  recover: () => void
}

export function ProjectFiles({ workspace, disk, status, error, warning, close, history, retry, recover }: Props) {
  const [file, select] = useState<WorkspaceFile>()
  const [preview, display] = useState<{ text: string; truncated: boolean }>()
  const [issue, fail] = useState('')
  const [copied, copy] = useState(false)
  useEffect(() => {
    if (!workspace || !file) return
    let live = true
    display(undefined)
    fail('')
    previewFile(workspace, file.path).then(
      (result) => live && display(result),
      (e) => live && fail(e.message),
    )
    return () => {
      live = false
    }
  }, [file, workspace])

  return (
    <Modal title="Project files" wide close={close}>
      <div className="ml-stack wf">
        {error && (
          <div className="wf-issue" role="alert">
            <strong>{status}</strong>
            <p>{error}</p>
            <div className="row">
              <button className="ml-btn" onClick={retry}>
                <RefreshCw /> Retry save
              </button>
              {workspace && (
                <button className="ml-btn" onClick={recover}>
                  Keep both copies
                </button>
              )}
            </div>
          </div>
        )}
        {warning && <p>{warning}</p>}
        {!disk && (
          <p>
            Projects are stored in this browser. Open the local MunkyLabs server to save project folders on this
            computer. Use Export to keep an editable backup.
          </p>
        )}
        {disk && !workspace && !error && <p>Creating a project folder…</p>}
        {workspace && !file && (
          <>
            <div className="wf-folder">
              <div className="row">
                <FolderOpen size={18} />
                <strong>Local workspace</strong>
                <button
                  className="ml-link"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(workspace.folder)
                      copy(true)
                    } catch {
                      fail('Select the path below to copy it.')
                    }
                  }}
                >
                  {copied ? <Check size={14} /> : <Clipboard size={14} />}
                  {copied ? 'Copied' : 'Copy path'}
                </button>
              </div>
              <code>{workspace.folder}</code>
              <small>Last saved on disk {new Date(workspace.updated).toLocaleString()}</small>
            </div>
            <div className="wf-groups">
              {groups.map(([key, label, Glyph]) => {
                const files = workspace.files.filter((item) => item.path.startsWith(key + '/'))
                return (
                  <section key={key}>
                    <h3>
                      <Glyph size={16} />
                      {label}
                      <small>{files.length}</small>
                    </h3>
                    {files.length === 0 && <small>Add art or capture a frame to save an image here.</small>}
                    {files.map((item) => (
                      <button key={item.path} className="wf-row" onClick={() => select(item)}>
                        <span>{item.title}</span>
                        <code>{item.path.split('.').pop()}</code>
                        <small>{size(item.size)}</small>
                      </button>
                    ))}
                  </section>
                )
              })}
            </div>
            <small>
              These files belong to the latest save. Make changes in the studio to keep earlier versions intact.
            </small>
          </>
        )}
        {file && (
          <>
            <button className="ml-link" onClick={() => select(undefined)}>
              <ArrowLeft size={15} /> All files
            </button>
            <div>
              <strong>{file.title}</strong>
              <code className="wf-path">{file.path}</code>
            </div>
            {!preview && !issue && <p>Loading preview…</p>}
            {preview &&
              (file.path.startsWith('assets/') ? (
                <img alt={file.title} src={preview.text} />
              ) : (
                <pre>
                  {preview.text}
                  {preview.truncated && '\n… Preview limited to 64 KB'}
                </pre>
              ))}
          </>
        )}
        {issue && (
          <p className="danger" role="alert">
            {issue}
          </p>
        )}
        {!file && (
          <button className="ml-btn" onClick={history}>
            <History /> View version history {workspace ? ' · ' + workspace.versions.length : ''}
          </button>
        )}
      </div>
    </Modal>
  )
}
