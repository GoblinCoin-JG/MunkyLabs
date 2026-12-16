import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { Play } from 'lucide-react'
import { Modal } from '../ui'
import { uid } from '../model'
import type { Project } from '../types'
import type { Layout } from '../engine/cartridge/motion'
import { ActionEditor } from './ActionEditor'
import { startInteraction, makeInteraction, interactionData, validateInteractions } from './interactions'
import { offerInteraction } from '../custom/previews'
import { TestPlayer } from './SystemReview'
import type { Build } from './systems'

type Props = { project: Project; layout: Layout; previous?: Build; close: () => void; published: () => void }
export function PlayableLayout({ project, layout, close, published, previous }: Props) {
  const [id] = useState(() => previous?.id || uid())
  const [original] = useState(() => (previous && interactionData(previous)) || startInteraction(layout))
  const [setup, set] = useState(original)
  const [discard, ask] = useState(false)
  const modified = JSON.stringify(setup.rules.value) !== JSON.stringify(original.rules.value)
  function dismiss() {
    if (modified) ask(true)
    else close()
  }
  const [error, fail] = useState('')
  const [tested, show] = useState<{ game: Build; version: number }>()
  const [ready, mark] = useState(false)
  const candidate = useMemo(() => {
    try {
      if (previous) {
        const next = {
          ...previous,
          systems: previous.systems?.map((s) => (s.key === setup.rules.key ? setup.rules : s)),
        }
        validateInteractions(next)
        return { game: next }
      }
      return { game: makeInteraction(project.name, id, setup) }
    } catch (e) {
      return { issue: (e as Error).message }
    }
  }, [project.name, id, setup, previous])
  useEffect(() => {
    if (!candidate.game) return
    const game = candidate.game
    const timer = setTimeout(
      () => {
        mark(false)
        fail('')
        show((old) => ({ game, version: (old?.version || 0) + 1 }))
      },
      tested ? 260 : 0,
    )
    return () => clearTimeout(timer)
  }, [candidate])
  const changed = !!candidate.game && tested?.game !== candidate.game
  const valid = !!candidate.game && ready && !changed && !error
  function use() {
    if (!valid || !candidate.game) return
    try {
      offerInteraction(project, candidate.game, layout, previous)
      published()
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return createPortal(
    <Modal title={'Play a layout · ' + layout.title} wide close={dismiss}>
      <div className="ia-setup">
        <div className="ia-grid">
          <div className="ia-preview">
            <div className="ia-caption">
              <b>{layout.kind === 'stage' ? '2D' : '3D'} playtest</b>
              <span role="status">
                {candidate.issue ? 'Last valid version' : changed ? 'Updating…' : 'Local preview'}
              </span>
            </div>
            {tested && (
              <TestPlayer key={tested.version} game={tested.game} fail={fail} onReady={() => mark(true)} />
            )}
            <p>
              Collect or visit every scoring object to win. Choose an action for each role. Set <b>Requires</b> to
              control the order.
            </p>
          </div>
          <ActionEditor
            layout={setup.layout}
            rules={setup.rules}
            change={(value) => set({ ...setup, rules: { ...setup.rules, value } })}
          />
        </div>
        {(candidate.issue || error) && <p role="alert">{candidate.issue || error}</p>}
        <div className="ia-bottom">
          <small>Review the game before applying. Its layout, actions and scene style become project tools.</small>
          <button className="ml-btn" type="button" onClick={dismiss}>
            Cancel
          </button>
          <button
            className="ml-btn primary"
            type="button"
            disabled={!valid || (!!previous && !modified)}
            onClick={use}
          >
            <Play size={16} />
            Review game
          </button>
        </div>
      </div>
      {discard && (
        <Modal title="Discard action changes?" close={() => ask(false)}>
          <p>Changes made in this editor will be lost. Your saved layout stays in the project.</p>
          <div className="ml-actions">
            <button type="button" className="ml-btn" onClick={close}>
              Discard edits
            </button>
            <button type="button" className="ml-btn primary" onClick={() => ask(false)}>
              Keep editing
            </button>
          </div>
        </Modal>
      )}
    </Modal>,
    document.body,
  )
}
