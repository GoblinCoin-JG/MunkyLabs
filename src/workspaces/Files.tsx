import { lazy, Suspense, useEffect, useState } from 'react'
import { ArrowLeft, Check, Clipboard, Code2, FileText, FolderOpen, History, Image, RefreshCw } from 'lucide-react'
import type { Workspace, WorkspaceFile } from './types'
import { PanelBoundary } from './PanelBoundary'
import { BrowserEdits } from './OtherTabs'
import type { PendingEdit } from './browserEdits'
import { previewFile, type HistoryWrite } from './storage'
import { Modal } from '../ui'
import './files.css'

import type { PanelProps } from '../types'
const FilePreview = lazy(() => import('./FilePreview'))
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

export function SavingHistory({ write }: { write: HistoryWrite }) {
  return (
    <div className="history-write">
      <span role="status" title={write.name}>
        Saving history · {write.name}
      </span>
      <strong>
        {write.done} of {write.total} on disk
      </strong>
      <progress aria-label="Saved versions on disk" max={write.total} value={write.done} />
    </div>
  )
}

type Props = Pick<PanelProps, 'project' | 'navigate'> & {
  workspace?: Workspace
  disk: boolean
  status: string
  historyWrite?: HistoryWrite
  error: string
  warning: string
  close: () => void
  history: () => void
  retry: () => void
  combine?: () => void
  restoreBrowser?: () => void
  inspect: () => void
  keepEdit?: (entry: PendingEdit) => Promise<void>
  blocked: boolean
  recover: () => void
}

export function ProjectFiles({
  project,
  navigate,
  workspace,
  disk,
  status,
  historyWrite,
  error,
  warning,
  close,
  history,
  retry,
  recover,
  combine,
  restoreBrowser,
  inspect,
  blocked,
  keepEdit,
}: Props) {
  const [recovering, hold] = useState(false)
  const [query, search] = useState('')
  const terms = query.toLowerCase().trim().split(/\s+/).filter(Boolean)
  const names = (f: WorkspaceFile) => [f.title, ...(f.aliases ?? [])]
  const visible =
    workspace?.files.filter((f) => {
      const text = [f.path, ...names(f)].join(' ').toLowerCase()
      return terms.every((t) => text.includes(t))
    }) ?? []
  function match(f: WorkspaceFile) {
    if (!terms.length) return f.title
    return names(f).find((n) => terms.every((t) => (n + ' ' + f.path).toLowerCase().includes(t))) ?? f.title
  }
  const [file, select] = useState<WorkspaceFile>()
  const [preview, display] = useState<{ text: string; truncated: boolean }>()
  const [issue, fail] = useState('')
  const [copied, copy] = useState(false)
  useEffect(() => {
    if (!workspace || !file) return
    let live = true
    fail('')
    display(undefined)
    previewFile(workspace, file.path).then(
      (result) => live && display(result),
      (e) => live && fail(e.message),
    )
    return () => {
      live = false
    }
  }, [file, workspace])

  function chooseFile(next?: WorkspaceFile) {
    // Never render the last preview as the next file's content.
    display(undefined)
    fail('')
    select(next)
  }

  return (
    <Modal title="Project files" wide close={recovering ? undefined : close}>
      <div className="ml-stack wf">
        {historyWrite && <SavingHistory write={historyWrite} />}
        {error && (
          <div className="wf-issue" role="alert">
            <strong>{status}</strong>
            <p>{error}</p>
            <div className="row">
              {restoreBrowser ? (
                <button className="ml-btn primary" onClick={restoreBrowser}>
                  Save in browser again
                </button>
              ) : blocked ? (
                <button className="ml-btn primary" onClick={inspect}>
                  Check project files
                </button>
              ) : combine ? (
                <button className="ml-btn primary" onClick={combine}>
                  Combine edits
                </button>
              ) : (
                <button className="ml-btn" onClick={retry}>
                  <RefreshCw /> Retry save
                </button>
              )}
              {workspace && !blocked && (
                <button className="ml-btn" onClick={recover}>
                  Keep both copies
                </button>
              )}
            </div>
          </div>
        )}
        {(workspace || !disk) && !file && (
          <BrowserEdits
            id={project.id}
            keep={
              keepEdit
                ? async (entry) => {
                    hold(true)
                    try {
                      await keepEdit(entry)
                    } finally {
                      hold(false)
                    }
                  }
                : undefined
            }
          />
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
                {!blocked && (
                  <button className="ml-link" onClick={inspect}>
                    Check project files
                  </button>
                )}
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
            <input
              type="search"
              aria-label="Find project files"
              placeholder="Find files by name, type or path…"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            {terms.length > 0 && !visible.length && <small role="status">No files match this search.</small>}
            <div className="wf-groups">
              {groups.map(([key, label, Glyph]) => {
                const files = visible.filter((item) => item.path.startsWith(key + '/'))
                if (!files.length && (terms.length || key !== 'assets')) return null
                return (
                  <section key={key}>
                    <h3>
                      <Glyph size={16} />
                      {label}
                      <small>{files.length}</small>
                    </h3>
                    {files.length === 0 && (
                      <small>Add art, sound, a model or a captured frame to see assets here.</small>
                    )}
                    {files.map((item) => (
                      <button key={item.path} className="wf-row" onClick={() => chooseFile(item)}>
                        <span title={match(item)}>{match(item)}</span>
                        {!!item.aliases?.length && (
                          <b className="wf-more" title="Also saved under other names">
                            +{item.aliases.length}
                          </b>
                        )}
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
            <button className="ml-link" onClick={() => chooseFile()}>
              <ArrowLeft size={15} /> All files
            </button>
            <div>
              <strong>{file.title}</strong>
              <code className="wf-path">{file.path}</code>
            </div>
            {!!file.aliases?.length && (
              <details className="wf-aliases">
                <summary>Also saved as · {file.aliases.length}</summary>
                <ul>
                  {file.aliases.map((title, i) => (
                    <li key={i}>{title}</li>
                  ))}
                </ul>
              </details>
            )}
            {!preview && !issue && <p>Loading preview…</p>}
            {preview && (
              <PanelBoundary
                title="File preview"
                current={() => project}
                exit={{ label: 'All project files', go: () => chooseFile() }}
              >
                <Suspense fallback={<p>Opening file…</p>}>
                  <FilePreview project={project} navigate={navigate} file={file} {...preview} />
                </Suspense>
              </PanelBoundary>
            )}
          </>
        )}
        {issue && (
          <p className="danger" role="alert">
            {issue}
          </p>
        )}
        {!file && (
          <button className="ml-btn" onClick={() => navigate('art', undefined, 'media/library')}>
            <Image />
            Model and sound library
          </button>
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
