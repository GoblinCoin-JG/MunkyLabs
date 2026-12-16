import { ArrowRight, CheckCheck, Gamepad2, MessageCircle, Table2, Wrench } from 'lucide-react'
import { useMemo } from 'react'
import type { Project } from '../types'
import { actionLabel, currentGame } from '../model'
import type { Preview } from '../custom/previews'
import { withGameValues } from '../custom/bindings'
import { adjustmentKey, readAdjustments } from '../custom/adjustments'
import { buildTarget, briefKey } from '../custom/useBrief'
import { validPointer, stagingTarget } from '../custom/staging'
import { checkPlan, planKey } from '../custom/toolPlans'
import { portableStudio } from '../ai'
import { readDraft as readLevelDraft, levelDescription } from '../workshop/levelDesign'
import { levelNames } from '../engine/levels'
import { editorBriefTarget } from '../workshop/editorDraft'
import { systemLimit } from '../engine/cartridge/systems'
import { designKey, restorePlan } from '../workshop/plannerModel'
import { storedDraft, storageKeyFor } from '../workshop/drafts'
import type { Build } from '../workshop/systems'
import { resolveEditor } from '../workshop/systems'
import { Modal } from '../ui'
import './progress.css'

export type Destination =
  | { kind: 'game' | 'tool'; tool?: string; brief?: boolean }
  | { kind: 'level' }
  | { kind: 'editorPlan'; describe?: boolean }
  | { kind: 'data'; key: string }
  | { kind: 'chat'; message?: string }
type Work = { target: Destination; label: string; detail?: string; status: string; priority: number }
function local(key: string) {
  try {
    return sessionStorage.getItem(key) || ''
  } catch {
    return ''
  }
}
function excerpt(text?: string) {
  const line = text?.replace(/\s+/g, ' ').trim()
  return line && line.length > 112 ? line.slice(0, 111) + '…' : line
}

// Only inspect the current project's known targets while this dialog is open.
// Never open a player or load the contents of an attachment to build this list.
export function collect(project: Project, previews: Preview[]) {
  const game = currentGame(project)
  const list: Work[] = []
  const jobs = previews.filter((p) => p.projectId === project.id)
  function include(tool?: string, saved?: Build) {
    const job = jobs.find((p) => p.toolId === tool)
    const source = job?.draft || saved
    const statuses: string[] = []
    if (job)
      statuses.push(
        job.abort
          ? 'Generating'
          : job.failed
            ? 'Request interrupted'
            : job.broken
              ? 'Preview needs attention'
              : job.repair
                ? 'Fix to review'
                : 'Preview to review',
      )
    if (job?.saving) statuses.push('Saving recovery copy')
    if (job?.volatile) statuses.push('Apply before reloading')
    if (source) {
      const changes = readAdjustments(source, local(adjustmentKey(project.id, source, !!job?.draft)), !!job?.draft)
      if (changes?.proposal) statuses.push('Proposed values')
      if (changes && Object.keys(changes.controls).length) statuses.push('Tuned settings')
    }
    const brief = local(briefKey(project.id, buildTarget(tool, saved?.id)))
    if (brief.trim()) statuses.push('Unsent brief')
    if (validPointer(local(stagingTarget(project.id, tool, saved?.id)))) statuses.push('Staged files')
    if (
      tool &&
      game &&
      !job &&
      checkPlan(game, local(planKey(project.id, tool)), resolveEditor(project, saved?.editor)?.key)
    )
      statuses.push('Tool connections')
    if (!statuses.length) return
    list.push({
      target: {
        kind: tool ? 'tool' : 'game',
        tool,
        brief: !job && !statuses.includes('Tuned settings') && !statuses.includes('Proposed values'),
      },
      label: source?.title || (tool ? 'New custom tool' : project.concept ? 'Build game' : 'Current game'),
      detail: excerpt(brief || job?.prompt),
      status: statuses.join(' · '),
      priority: job ? 0 : 1,
    })
  }
  include(undefined, game)
  include('new-tool')
  for (const tool of project.cartridges || [])
    if (tool.kind === 'tool') include(tool.id, withGameValues(project, tool))
  if (game)
    for (const s of game.systems || []) {
      const draft = storedDraft(storageKeyFor(project.id, game.id, s.key), s)
      if (!draft.review && !draft.value) continue
      list.push({
        target: { kind: 'data', key: s.key },
        label: s.title,
        status: draft.review ? 'Review overlapping edits' : 'Unapplied data',
        priority: 1,
      })
    }
  if (!game && !project.concept) {
    const draft = readLevelDraft(project)
    if (draft)
      list.push({
        target: { kind: 'level' },
        label: levelNames[project.game.kind],
        status: 'Unapplied level',
        detail: draft.value ? levelDescription(draft.value) : 'Use generated level',
        priority: 1,
      })
  }
  const sketch = restorePlan(designKey(project.id))
  if (sketch)
    list.push({
      target: { kind: 'editorPlan' },
      label: sketch.title || sketch.plan.title,
      status: 'Unfinished editor plan',
      detail: excerpt(sketch.description),
      priority: 1,
    })
  else if (!portableStudio && (project.editorPlans?.length || 0) < systemLimit) {
    const editor = local(briefKey(project.id, editorBriefTarget))
    if (editor.trim())
      list.push({
        target: { kind: 'editorPlan', describe: true },
        label: 'Describe an editor',
        status: 'Unsent editor brief',
        detail: excerpt(editor),
        priority: 1,
      })
  }
  const chat = local(briefKey(project.id, 'chat'))
  const last = project.messages.at(-1)
  if (chat.trim() || last?.role === 'user')
    list.push({
      target: { kind: 'chat' },
      label: 'Studio chat',
      status: [chat.trim() ? 'Unsent message' : '', last?.role === 'user' ? 'Awaiting a reply' : '']
        .filter(Boolean)
        .join(' · '),
      detail: excerpt(chat || last?.text),
      priority: 1,
    })
  for (const m of [...project.messages].reverse()) {
    if (m.applied || m.dismissed || !m.actions?.length || jobs.some((j) => j.proposal === m.id)) continue
    list.push({
      target: { kind: 'chat', message: m.id },
      label: actionLabel(m.actions[0]) + (m.actions.length > 1 ? ' + ' + (m.actions.length - 1) : ''),
      detail: excerpt(m.text),
      status: 'Chat proposal',
      priority: 2,
    })
  }
  return list.sort((a, b) => a.priority - b.priority)
}
const icons = {
  level: Gamepad2,
  editorPlan: Wrench,
  chat: MessageCircle,
  data: Table2,
  tool: Wrench,
  game: Gamepad2,
}
type Props = {
  project: Project
  previews: Preview[]
  go: (item: Destination) => void
  close: () => void
  history: () => void
}
export function WorkInProgress({ project, previews, go, close, history }: Props) {
  const items = useMemo(() => collect(project, previews), [project, previews])
  return (
    <Modal title="Work in progress" close={close}>
      <div className="wp-list">
        {items.length ? (
          <>
            <p>
              Pick up where you left off in <strong>{project.name}</strong>. Opening an item leaves the saved game
              unchanged.
            </p>
            {items.map(({ target, label, detail, status }, i) => {
              const Icon = icons[target.kind]
              return (
                <button type="button" key={i} onClick={() => go(target)}>
                  <Icon aria-hidden />
                  <span>
                    <small>{status}</small>
                    <strong>{label}</strong>
                    {detail && <span>{detail}</span>}
                  </span>
                  <ArrowRight size={16} aria-hidden />
                </button>
              )
            })}
            <p>Local drafts depend on this tab. Apply changes you want in project versions and backups.</p>
          </>
        ) : (
          <div className="wp-empty">
            <CheckCheck />
            <strong>Nothing waiting for review</strong>
            <p>
              Game and tool previews, edits, staged files, unsent messages and chat proposals for this project
              appear here.
            </p>
          </div>
        )}
        <button type="button" className="ml-link" onClick={history}>
          View saved versions
        </button>
      </div>
    </Modal>
  )
}
