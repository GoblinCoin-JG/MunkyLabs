import { Component, type ReactNode } from 'react'
import { ArrowLeft, Download, RefreshCw, TriangleAlert } from 'lucide-react'
import type { Project } from '../types'
import { download } from '../model'
import { Modal } from '../ui'
import './panelFailure.css'

type Exit = { label: string; go: () => void }
type Props = {
  children: ReactNode
  location?: string
  title?: string
  current: () => Project | undefined
  exit?: Exit
  dialog?: boolean
}
type State = { location?: string; problem?: 'files' | 'render' }

// A failed lazy import stays rejected in this tab. Keep navigation, save
// status and project data outside the failing panel so a reload is optional.
export class PanelBoundary extends Component<Props, State> {
  state: State = { location: this.props.location }
  static getDerivedStateFromProps(props: Props, state: State) {
    if (props.location !== state.location) return { location: props.location, problem: undefined }
    return null
  }
  static getDerivedStateFromError(error: unknown): Partial<State> {
    const message = error instanceof Error ? error.message : ''
    return {
      problem: /dynamically imported module|loading (?:chunk|module)|importing a module|preload css/i.test(message)
        ? 'files'
        : 'render',
    }
  }
  render() {
    const { children, title, current, exit, dialog } = this.props
    if (!this.state.problem) return children
    const project = current()
    const label = (title || 'The studio') + ' could not open'
    const panel = (
      <div role="alert" className="pf-message">
        <TriangleAlert />
        {!dialog && <h2>{label}</h2>}
        <p>
          {this.state.problem === 'files'
            ? 'A studio file did not load. Check your connection to the local studio. If the launcher updated, reload to use the new files.'
            : 'Something went wrong while drawing this view. Try again or reload the studio.'}
        </p>
        {project && (
          <p>
            Download {project.name} before reloading if you have unsaved work. This backup includes the current
            project, excluding version history and unapplied drafts.
          </p>
        )}
        <div>
          {exit && (
            <button className="ml-btn primary" onClick={exit.go}>
              <ArrowLeft />
              {exit.label}
            </button>
          )}
          {project && (
            <button
              className="ml-btn"
              onClick={() => download(JSON.stringify(project), project.name + '.munky.json')}
            >
              <Download />
              Download project
            </button>
          )}
          {this.state.problem === 'render' && (
            <button className="ml-btn" onClick={() => this.setState({ problem: undefined })}>
              Try again
            </button>
          )}
          <button className="ml-btn" onClick={() => window.location.reload()}>
            <RefreshCw />
            Reload studio
          </button>
        </div>
      </div>
    )
    return dialog ? (
      <Modal title={label} close={exit?.go}>
        {panel}
      </Modal>
    ) : (
      <div className="pf-wrap">{panel}</div>
    )
  }
}
