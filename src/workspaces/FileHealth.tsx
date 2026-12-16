import { useState, useRef, useEffect } from 'react'
import { CheckCircle2, Download, FileWarning, FolderCheck, History, RefreshCw, Upload } from 'lucide-react'
import { Modal } from '../ui'
import { download } from '../model'
import type { Project } from '../types'
import type { Workspace, FileReport } from './types'
import type { Backup } from './archive'
import type { StudioStorage } from './storage'
import './fileHealth.css'

type Props = {
  workspace: Workspace
  storage: StudioStorage
  local?: Project
  close: () => void
  ready: () => void
  restored: (p: Project) => void
}
const date = (time: number) => new Date(time).toLocaleString()
const count = (n: number) => n + ' file' + (n === 1 ? '' : 's')

export function FileHealth({ workspace, storage, local, close, ready, restored }: Props) {
  const input = useRef<HTMLInputElement>(null)
  const [backup, remember] = useState<Backup>()
  const [index, choose] = useState(-2)
  const [report, show] = useState<FileReport>()
  const [busy, setBusy] = useState('Checking project files…')
  const [error, warn] = useState('')
  const [version, pick] = useState(workspace.versions[0]?.id)
  const [earlier, loaded] = useState<Project>()
  const matches = report?.issues.filter((i) => i.match).map((i) => i.path) || []
  const changed = report?.issues.some((i) => i.problem !== 'missing')
  const healthy = report?.readable && !report.issues.length
  const blocked = storage.isBlocked(workspace.id)
  async function run(message: string, action: () => Promise<void>) {
    setBusy(message)
    warn('')
    try {
      await action()
    } catch (e) {
      warn((e as Error).message)
    } finally {
      setBusy('')
    }
  }
  async function check(at = index, source = backup, repair = false) {
    const project = at === -2 ? local : at === -1 ? source?.project : source?.versions[at]?.project
    const result = await storage.checkFiles(workspace, project, at !== -2, repair ? matches : undefined)
    remember(source)
    choose(at)
    show(result)
  }
  useEffect(() => {
    void run('Checking project files…', () => check())
  }, [])
  function file(file?: File) {
    if (!file) return
    void run('Checking this backup…', async () => {
      const { readBackup, backupLimit } = await import('./archive')
      if (file.size > backupLimit) throw Error('Choose a backup under 128 MB.')
      const backup = await readBackup(await file.text())
      if (backup.project.id !== workspace.id)
        throw Error('Choose a backup from this project. The file belongs to another project.')
      await check(-1, backup)
    })
  }
  const acceptRestore = () => {
    if (!version || !earlier || local || workspace.archived) return
    if (
      !confirm(
        'Restore this version in the same folder? The studio keeps a checkpoint of the current project, but any files already missing will still be missing from that checkpoint.',
      )
    )
      return
    void run('Restoring an earlier version…', async () => restored(await storage.restore(workspace.id, version)))
  }
  return (
    <Modal title="Check project files" wide close={busy ? undefined : close}>
      <div className="fh-main">
        <div className="fh-header">
          <FolderCheck />
          <div>
            <strong>{workspace.name}</strong>
            <details>
              <summary>Project folder</summary>
              <small>{workspace.folder}</small>
            </details>
          </div>
        </div>
        {busy && <p role="status">{busy}</p>}
        {error && (
          <p className="fh-error" role="alert">
            {error}
          </p>
        )}
        <fieldset disabled={!!busy}>
          {report && (
            <>
              <div className={'fh-status' + (healthy ? ' good' : '')}>
                {healthy ? <CheckCircle2 /> : <FileWarning />}
                <div>
                  <b>
                    {healthy
                      ? 'All current files match'
                      : report.issues.length
                        ? count(report.issues.length) +
                          ' need' +
                          (report.issues.length === 1 ? 's' : '') +
                          ' attention'
                        : 'Project data needs attention'}
                  </b>
                  <p>
                    {count(report.checked)} checked.{' '}
                    {report.readable
                      ? 'The current project can open.'
                      : 'The current project could not be read from disk.'}
                  </p>
                  {!!report.repaired && (
                    <p role="status">
                      Restored {count(report.repaired)}. The project and its history are unchanged.
                    </p>
                  )}
                </div>
              </div>
              {!healthy && (
                <>
                  <p>
                    Only missing files with an exact match can be restored. Existing files stay untouched.{' '}
                    {changed && 'Keep a copy of any manual edits before putting the original file back.'}
                  </p>
                  <div className="fh-files">
                    {report.issues.map((item) => (
                      <div key={item.path}>
                        <div>
                          <b>{item.title}</b>
                          <details>
                            <summary>File path</summary>
                            <small>{item.path}</small>
                          </details>
                        </div>
                        <span>
                          {item.problem === 'changed'
                            ? 'Changed on disk'
                            : item.problem === 'missing'
                              ? 'Missing'
                              : 'Unreadable'}
                          <small>
                            {item.match
                              ? 'Match · ' + item.match
                              : item.problem === 'missing'
                                ? 'No match yet'
                                : 'Left untouched'}
                          </small>
                        </span>
                      </div>
                    ))}
                  </div>
                  {matches.length > 0 && !workspace.archived && (
                    <div className="fh-actions">
                      <button
                        className="ml-btn primary"
                        disabled={!!error}
                        onClick={() => run('Restoring matching files…', () => check(index, backup, true))}
                      >
                        Restore {count(matches.length)} from exact matches
                      </button>
                    </div>
                  )}
                  {workspace.archived && (
                    <p>This project is archived. You can still download an earlier version below.</p>
                  )}
                  {report.issues.some((i) => i.problem === 'missing') && !workspace.archived && (
                    <section>
                      <b>Look for matching files in a backup</b>
                      <p>
                        Choose a studio project or full backup of this game. The studio checks the selected version
                        on this computer without importing a project.
                      </p>
                      <div className="fh-actions">
                        <input
                          type="file"
                          hidden
                          ref={input}
                          accept=".json"
                          onChange={(e) => {
                            file(e.target.files?.[0])
                            e.target.value = ''
                          }}
                        />
                        <button className="ml-btn" onClick={() => input.current?.click()}>
                          <Upload />
                          Choose backup
                        </button>
                        {backup && (
                          <select
                            aria-label="Check backup version"
                            value={index}
                            onChange={(e) => {
                              const at = Number(e.target.value)
                              void run('Checking files…', () => check(at))
                            }}
                          >
                            <option value="-2">{local ? 'Open project' : 'Project files only'}</option>
                            <option value="-1">Backup · Current project</option>
                            {backup.versions.map((v, i) => (
                              <option key={i} value={i}>
                                {v.label} · {date(v.time)}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    </section>
                  )}

                  {!!workspace.versions.length && (
                    <section>
                      <b>
                        <History />
                        Earlier versions
                      </b>
                      <p>
                        Check a saved version to download an editable copy. An older version may share a missing
                        file with the current one.
                      </p>
                      <div className="fh-actions">
                        <select
                          aria-label="Earlier version"
                          value={version}
                          onChange={(e) => {
                            loaded(undefined)
                            pick(e.target.value)
                          }}
                        >
                          {workspace.versions.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.label} · {date(v.time)}
                            </option>
                          ))}
                        </select>
                        <button
                          className="ml-btn"
                          onClick={() =>
                            run('Checking the saved version…', async () => {
                              loaded(undefined)
                              loaded(await storage.load(workspace.id, version))
                            })
                          }
                        >
                          Check version
                        </button>
                      </div>
                      {earlier && (
                        <div className="fh-actions">
                          <button
                            className="ml-btn"
                            onClick={() => download(JSON.stringify(earlier), earlier.name + '.munky.json')}
                          >
                            <Download />
                            Download earlier project
                          </button>
                          {!local && !workspace.archived && (
                            <button className="ml-btn" onClick={acceptRestore}>
                              Restore in this folder
                            </button>
                          )}
                        </div>
                      )}
                    </section>
                  )}
                  {local && (
                    <div className="fh-actions">
                      <button
                        className="ml-link"
                        onClick={() => download(JSON.stringify(local), local.name + '.munky.json')}
                      >
                        Download open project
                      </button>
                    </div>
                  )}
                </>
              )}
              {report.readable && blocked && (
                <p role="alert" className="fh-error">
                  The disk project opens now. Export your browser edits before reloading to compare the two
                  versions.
                </p>
              )}
            </>
          )}
          <div className="fh-actions end">
            <button className="ml-btn" onClick={() => run('Checking project files…', () => check())}>
              <RefreshCw />
              Check again
            </button>
            {report?.readable && !blocked && !error ? (
              <button className="ml-btn primary" onClick={ready}>
                {local ? 'Return to project' : 'Open project'}
              </button>
            ) : (
              <button className="ml-btn" onClick={close}>
                Close
              </button>
            )}
          </div>
        </fieldset>
      </div>
    </Modal>
  )
}
